// Usar la misma conexión y transacción que la escritura del recibo.
// El bloqueo de la secuencia mantiene el orden de las revisiones hasta el commit.
module.exports = async function registrarCambio(conexion, tipo, recibo, eliminado = false) {
    const [resultado] = await conexion.execute(
        'UPDATE historial_secuencia SET revision = revision + 1 WHERE id = 1'
    );
    if (resultado.affectedRows !== 1) throw new Error('Falta la secuencia del historial');
    await conexion.execute(
        `INSERT INTO historial_cambio (tipo, recibo, revision, eliminado)
         SELECT ?, ?, revision, ? FROM historial_secuencia WHERE id = 1
         ON DUPLICATE KEY UPDATE revision = VALUES(revision), eliminado = VALUES(eliminado)`,
        [tipo, recibo, eliminado]
    );
};
