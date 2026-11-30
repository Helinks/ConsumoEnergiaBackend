require('dotenv').config();
const express = require('express');
const app = express();
const port = process.env.PORT || 3000;

// Middleware de CORS
// Por defecto se permite CUALQUIER origen ("*") para que casi cualquier
// frontend (local, Vercel, Netlify, etc.) pueda conectarse al backend.
// Si más adelante querés restringirlo, definí la variable de entorno
// CORS_ORIGIN en Render con una lista separada por comas, por ejemplo:
//   CORS_ORIGIN=https://mi-front.vercel.app,http://localhost:4200
const allowedOrigins = (process.env.CORS_ORIGIN || '*')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const resolverOrigen = (origin) => {
    // "*" => permitir todos
    if (allowedOrigins.includes('*')) return '*';
    // Peticiones sin Origin (curl, Postman, health checks) no necesitan el header
    if (!origin) return null;
    return allowedOrigins.includes(origin) ? origin : null;
};

app.use((req, res, next) => {
    const allowOrigin = resolverOrigen(req.headers.origin);

    if (allowOrigin) {
        res.header('Access-Control-Allow-Origin', allowOrigin);
    }

    // Necesario para que los caches/CDN no mezclen respuestas de distintos orígenes
    res.header('Vary', 'Origin');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-api-key');
    res.header('Access-Control-Max-Age', '86400');

    // Responder el preflight (OPTIONS) directamente
    if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
    }

    next();
});

const limitePeticionesApi = 10;
let peticionesApiActivas = 0;

app.use('/api', (req, res, next) => {
    if (peticionesApiActivas >= limitePeticionesApi) {
        return res.status(503).json({ error: 'La API está ocupada. Intente de nuevo en unos segundos.' });
    }

    peticionesApiActivas++;
    const liberarCupo = () => {
        res.removeListener('finish', liberarCupo);
        res.removeListener('close', liberarCupo);
        peticionesApiActivas--;
    };
    res.once('finish', liberarCupo);
    res.once('close', liberarCupo);
    next();
});

app.use(express.json());

app.get('/', (req, res) => {
    res.send("hola mundo, este es mi backend en express!")
})

const apiKeyMiddleware = require('./src/middlewares/auth');
const reciboRoutes = require('./src/routes/reciboRoutes');
const gasRoutes = require('./src/routes/gasRoutes');
const responsableRoutes = require ('./src/routes/responsableRoutes');
const apartamentoRoutes = require ('./src/routes/apartamentoRoutes');

// Proteger todas las rutas bajo /api con API Key
app.use('/api', apiKeyMiddleware);

app.get('/api/historial/cambios', async (req, res) => {
    const cursor = req.query.cursor ?? '0';
    if (typeof cursor !== 'string' || !/^\d{1,20}$/.test(cursor)) return res.sendStatus(400);
    try {
        const [rows] = await require('./src/config/database').execute(
            'SELECT tipo, recibo, eliminado, CAST(revision AS CHAR) AS `cursor` FROM historial_cambio WHERE revision > CAST(? AS UNSIGNED) ORDER BY revision LIMIT 51',
            [cursor]
        );
        res.json({ cambios: rows.slice(0, 50), mas: rows.length > 50 });
    } catch {
        res.status(503).json({error: 'Sincronización temporalmente no disponible.'});
    }
});

app.use('/api/recibos', reciboRoutes);
app.use('/api/recibos-gas', gasRoutes);
app.use('/api/responsables', responsableRoutes);
app.use('/api/apartamentos', apartamentoRoutes);

app.listen(port, () => {
    console.log(`Servidor escuchando en http://localhost:${port}`)
})
