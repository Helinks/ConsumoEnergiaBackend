const router = require('express').Router();
const { mostrarInicio } = require('../controllers/inicioController');

router.get('/', mostrarInicio);

module.exports = router;
