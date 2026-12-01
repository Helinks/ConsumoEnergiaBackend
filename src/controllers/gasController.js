const registrarCambio = require('../utils/registrarCambio');
const pool = require('../config/database');
const { responderError } = require('../utils/dbError');

function rechazar(status, message) {
    throw Object.assign(new Error(message), { statusGas: status });
}

function enteroPositivo(valor) {
    return Number.isInteger(valor) && valor >= 1 && valor <= 2147483647;
}

function leerCentavos(precio) {
    const importe = typeof precio === 'number' || typeof precio === 'string' ? String(precio) : '';
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(importe)) {
        rechazar(400, 'El precio debe tener hasta ocho dígitos enteros y dos decimales.');
    }
    const [unidades, decimales = ''] = importe.split('.');
    const centavos = BigInt(unidades) * 100n + BigInt(decimales.padEnd(2, '0'));
    if (centavos === 0n) rechazar(400, 'El precio debe ser mayor que cero.');
    return centavos;
}

function leerSolicitud(body) {
    const { precio, apartamentos } = body || {};
    const centavos = leerCentavos(precio);

    if (!Array.isArray(apartamentos) || apartamentos.length === 0) {
        rechazar(400, 'Incluya al menos un apartamento ocupado.');
    }
    const habitantes = new Map();
    for (const apartamento of apartamentos) {
        const { idApartamento, cantidadHabitantes } = apartamento || {};
        if (!enteroPositivo(idApartamento) || !enteroPositivo(cantidadHabitantes)) {
            rechazar(400, 'Cada apartamento requiere un identificador y al menos un habitante, ambos enteros.');
        }
        if (habitantes.has(idApartamento)) rechazar(400, 'Los apartamentos deben ser únicos.');
        habitantes.set(idApartamento, cantidadHabitantes);
    }
    return { centavos, habitantes };
}

function importeDecimal(centavos) {
    return (centavos / 100n).toString() + '.' + (centavos % 100n).toString().padStart(2, '0');
}

function repartir(centavos, habitantes) {
    const totalHabitantes = [...habitantes.values()].reduce((total, cantidad) => total + BigInt(cantidad), 0n);
    let pendientes = centavos;
    const cargos = [...habitantes].map(([idApartamento, cantidadHabitantes]) => {
        const numerador = centavos * BigInt(cantidadHabitantes);
        const cuota = numerador / totalHabitantes;
        pendientes -= cuota;
        return { idApartamento, cantidadHabitantes, cuota, residuo: numerador % totalHabitantes };
    });
    cargos.sort((a, b) => {
        if (a.residuo === b.residuo) return a.idApartamento - b.idApartamento;
        return a.residuo > b.residuo ? -1 : 1;
    });
    for (let i = 0; i < Number(pendientes); i++) cargos[i].cuota += 1n;
    return cargos.map(({ idApartamento, cantidadHabitantes, cuota }) => ({
        idApartamento, cantidadHabitantes, precioConsumo: importeDecimal(cuota)
    }));
}

function manejar(operacion) {
    return async (req, res) => {
        try {
            await operacion(req, res);
        } catch (error) {
            if (error.statusGas) return res.status(error.statusGas).json({ error: error.message });
            return responderError(res, error, 'Error al procesar el recibo de gas.');
        }
    };
}

async function escritura(operacion) {
    const conexion = await pool.getConnection();
    let bloqueo;
    try {
        const [[fila]] = await conexion.query(
            "SELECT SHA2(CONCAT(DATABASE(), ':recibogas'), 256) AS nombre"
        );
        const [[resultado]] = await conexion.query('SELECT GET_LOCK(?, 5) AS obtenido', [fila.nombre]);
        if (resultado.obtenido !== 1) rechazar(503, 'Hay otra operación de gas en curso. Intente de nuevo.');
        bloqueo = fila.nombre;

        await conexion.beginTransaction();
        try {
            const resultado = await operacion(conexion);
            await conexion.commit();
            return resultado;
        } catch (error) {
            try {
                await conexion.rollback();
            } catch (errorReversion) {
                conexion.destroy();
                bloqueo = undefined;
                throw errorReversion;
            }
            throw error;
        }
    } finally {
        try {
            if (bloqueo) await conexion.query('SELECT RELEASE_LOCK(?)', [bloqueo]);
        } catch (error) {
            conexion.destroy();
            console.error('Error al liberar el bloqueo de gas.', error);
        } finally {
            conexion.release();
        }
    }
}

function validarIdReciboGas(req, res, next, valor) {
    if (!/^\d+$/.test(valor) || !enteroPositivo(Number(valor))) {
        return res.status(400).json({ error: 'El identificador del recibo es inválido.' });
    }
    req.idReciboGas = Number(valor);
    next();
}

const listarRecibosGas = manejar(async (_req, res) => {
    const [recibos] = await pool.query(
        'SELECT * FROM recibogas WHERE (borrado = 0 OR borrado IS NULL) ORDER BY idReciboGas DESC'
    );
    res.json(recibos);
});

const consultarReciboGas = manejar(async (req, res) => {
    const [filas] = await pool.execute(
        `SELECT r.*, c.idConsumoGas, c.Apartamento_idApartamento AS idApartamento,
                c.idResponsable, c.cantidadHabitantes, c.precioConsumo,
                c.fechaCreacion AS fechaCreacionConsumo, c.fechaActualizacion AS fechaActualizacionConsumo,
                a.descripcion AS apartamento, p.nombres AS responsable
         FROM recibogas r
         LEFT JOIN consumogas c ON c.ReciboGas_idReciboGas = r.idReciboGas
         LEFT JOIN apartamento a ON a.idApartamento = c.Apartamento_idApartamento
         LEFT JOIN responsable p ON p.idResponsable = c.idResponsable
         WHERE r.idReciboGas = ? AND (r.borrado = 0 OR r.borrado IS NULL)
         ORDER BY c.Apartamento_idApartamento`,
        [req.idReciboGas]
    );
    if (!filas.length) rechazar(404, 'Recibo de gas no encontrado.');
    const { idReciboGas, precio, fechaCreacion, fechaActualizacion } = filas[0];
    const consumos = filas.filter(fila => fila.idConsumoGas !== null).map(fila => ({
        idConsumoGas: fila.idConsumoGas,
        idApartamento: fila.idApartamento,
        apartamento: fila.apartamento,
        idResponsable: fila.idResponsable,
        responsable: fila.responsable,
        cantidadHabitantes: fila.cantidadHabitantes,
        precioConsumo: fila.precioConsumo,
        fechaCreacion: fila.fechaCreacionConsumo,
        fechaActualizacion: fila.fechaActualizacionConsumo
    }));
    res.json({ idReciboGas, precio, fechaCreacion, fechaActualizacion, consumos });
});

const crearReciboGas = manejar(async (req, res) => {
    const { centavos, habitantes } = leerSolicitud(req.body);
    const precio = importeDecimal(centavos);
    const cargos = repartir(centavos, habitantes);
    const recibo = await escritura(async (conexion) => {
        const [apartamentos] = await conexion.query(
            `SELECT idApartamento, Responsable_idResponsable AS idResponsable
             FROM apartamento
             WHERE idApartamento IN (?) AND Responsable_idResponsable > 0
               AND (borrado = 0 OR borrado IS NULL)
             FOR UPDATE`,
            [[...habitantes.keys()]]
        );
        if (apartamentos.length !== habitantes.size) {
            rechazar(400, 'Cada apartamento incluido debe estar vigente y tener un responsable asignado.');
        }
        const responsables = new Map(apartamentos.map(fila => [fila.idApartamento, fila.idResponsable]));
        const [recibo] = await conexion.execute(
            `INSERT INTO recibogas (precio, borrado, fechaCreacion, fechaActualizacion)
             VALUES (?, 0, CURRENT_TIMESTAMP(2), CURRENT_TIMESTAMP(2))`,
            [precio]
        );
        const idReciboGas = recibo.insertId;
        const consumos = cargos.map(cargo => ({ ...cargo, idResponsable: responsables.get(cargo.idApartamento) }));
        const valores = consumos.map(() => '(?, ?, ?, ?, ?, CURRENT_TIMESTAMP(2), CURRENT_TIMESTAMP(2))').join(', ');
        await conexion.execute(
            `INSERT INTO consumogas
             (ReciboGas_idReciboGas, Apartamento_idApartamento, idResponsable,
              cantidadHabitantes, precioConsumo, fechaCreacion, fechaActualizacion)
             VALUES ${valores}`,
            consumos.flatMap(cargo => [idReciboGas, cargo.idApartamento, cargo.idResponsable,
                cargo.cantidadHabitantes, cargo.precioConsumo])
        );
        await registrarCambio(conexion, 'gas', idReciboGas);
        return prepararRespuestaGuardado(conexion, idReciboGas, precio, consumos);
    });
    res.location(req.baseUrl + '/' + recibo.idReciboGas).status(201).json(recibo);
});

async function prepararRespuestaGuardado(conexion, idReciboGas, precio, consumos) {
    const [[fechas]] = await conexion.execute(
        'SELECT fechaCreacion, fechaActualizacion FROM recibogas WHERE idReciboGas = ?',
        [idReciboGas]
    );
    return {
        idReciboGas,
        precio: Number(precio),
        ...fechas,
        consumos: consumos.map(consumo => ({ ...consumo, precioConsumo: Number(consumo.precioConsumo) }))
    };
}

async function validarUltimoReciboActivo(conexion, idReciboGas, accion) {
    const [[recibo]] = await conexion.execute(
        'SELECT idReciboGas FROM recibogas WHERE idReciboGas = ? AND (borrado = 0 OR borrado IS NULL)',
        [idReciboGas]
    );
    if (!recibo) rechazar(404, 'Recibo de gas no encontrado.');
    const [[ultimo]] = await conexion.query(
        'SELECT MAX(idReciboGas) AS id FROM recibogas WHERE (borrado = 0 OR borrado IS NULL)'
    );
    if (ultimo.id !== idReciboGas) rechazar(409, `Solo se puede ${accion} el último recibo de gas registrado.`);
}

async function obtenerConsumos(conexion, idReciboGas) {
    const [consumos] = await conexion.execute(
        `SELECT idConsumoGas, Apartamento_idApartamento AS idApartamento, idResponsable
         FROM consumogas WHERE ReciboGas_idReciboGas = ?`,
        [idReciboGas]
    );
    return consumos;
}

async function guardarReparto(conexion, idReciboGas, centavos, habitantes, guardados) {
    const precio = importeDecimal(centavos);
    const porApartamento = new Map(guardados.map(fila => [fila.idApartamento, fila]));
    await conexion.execute(
        'UPDATE recibogas SET precio = ?, fechaActualizacion = CURRENT_TIMESTAMP(2) WHERE idReciboGas = ?',
        [precio, idReciboGas]
    );
    const consumos = [];
    for (const cargo of repartir(centavos, habitantes)) {
        const { idConsumoGas, idResponsable } = porApartamento.get(cargo.idApartamento);
        await conexion.execute(
            `UPDATE consumogas SET cantidadHabitantes = ?, precioConsumo = ?,
             fechaActualizacion = CURRENT_TIMESTAMP(2) WHERE idConsumoGas = ?`,
            [cargo.cantidadHabitantes, cargo.precioConsumo, idConsumoGas]
        );
        consumos.push({ ...cargo, idConsumoGas, idResponsable });
    }
    return prepararRespuestaGuardado(conexion, idReciboGas, precio, consumos);
}

const actualizarReciboGas = manejar(async (req, res) => {
    const id = req.idReciboGas ?? req.body?.id;
    const idReciboGas = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
    if (!enteroPositivo(idReciboGas)) rechazar(400, 'El identificador del recibo es inválido.');
    const { centavos, habitantes } = leerSolicitud(req.body);
    const recibo = await escritura(async (conexion) => {
        await validarUltimoReciboActivo(conexion, idReciboGas, 'editar');
        const guardados = await obtenerConsumos(conexion, idReciboGas);
        if (guardados.length !== habitantes.size || guardados.some(fila => !habitantes.has(fila.idApartamento))) {
            rechazar(400, 'La edición debe conservar exactamente los apartamentos registrados.');
        }
        const actualizado = await guardarReparto(conexion, idReciboGas, centavos, habitantes, guardados);
        await registrarCambio(conexion, 'gas', idReciboGas);
        return actualizado;
    });
    res.json(recibo);
});

const eliminarReciboGas = manejar(async (req, res) => {
    await escritura(async (conexion) => {
        await validarUltimoReciboActivo(conexion, req.idReciboGas, 'eliminar');
        const [resultado] = await conexion.execute(
            `UPDATE recibogas SET borrado = 1, fechaActualizacion = CURRENT_TIMESTAMP(2)
             WHERE idReciboGas = ? AND (borrado = 0 OR borrado IS NULL)`,
            [req.idReciboGas]
        );
        if (resultado.affectedRows === 0) rechazar(404, 'Recibo de gas no encontrado.');
        await registrarCambio(conexion, 'gas', req.idReciboGas, true);
    });
    res.status(204).end();
});

module.exports = {
    validarIdReciboGas,
    listarRecibosGas,
    consultarReciboGas,
    crearReciboGas,
    actualizarReciboGas,
    eliminarReciboGas,
};
