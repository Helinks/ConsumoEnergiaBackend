function esIdEntero(valor, minimo = 1) {
    if (typeof valor === 'string' && /^\d+$/.test(valor.trim())) {
        valor = Number(valor);
    }
    return Number.isSafeInteger(valor) && valor >= minimo;
}

module.exports = { esIdEntero };
