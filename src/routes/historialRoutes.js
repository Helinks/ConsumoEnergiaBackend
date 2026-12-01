const router = require('express').Router();
const { consultarCambios } = require('../controllers/historialController');

router.get('/cambios', consultarCambios);

module.exports = router;
