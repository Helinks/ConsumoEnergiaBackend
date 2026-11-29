const express = require('express');
const gasController = require('../controllers/gasController');

const router = express.Router();
router.param('id', gasController.validarIdReciboGas);

router.get('/', gasController.listarRecibosGas);
router.get('/:id', gasController.consultarReciboGas);
router.post('/crear', gasController.crearReciboGas);
router.put('/editar/:id', gasController.actualizarReciboGas);
router.put(['/editar-consumo/:id', '/editar-consumo'], gasController.actualizarReciboGas);
router.delete('/borrar/:id', gasController.eliminarReciboGas);

module.exports = router;
