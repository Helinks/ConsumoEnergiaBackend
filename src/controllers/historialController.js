const pool = require('../config/database');

const consultarCambios = async (req, res) => {
    const cursor = req.query.cursor ?? '0';
    if (typeof cursor !== 'string' || !/^\d{1,20}$/.test(cursor)) return res.sendStatus(400);
    try {
        const [rows] = await pool.execute(
            'SELECT tipo, recibo, eliminado, CAST(revision AS CHAR) AS `cursor` FROM historial_cambio WHERE revision > CAST(? AS UNSIGNED) ORDER BY revision LIMIT 51',
            [cursor]
        );
        res.json({ cambios: rows.slice(0, 50), mas: rows.length > 50 });
    } catch {
        res.status(503).json({error: 'Sincronización temporalmente no disponible.'});
    }
};

module.exports = { consultarCambios };
