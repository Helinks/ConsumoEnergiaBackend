CREATE TABLE IF NOT EXISTS recibogas (
    idReciboGas INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    precio DECIMAL(10,2) NOT NULL,
    borrado TINYINT(1) NOT NULL DEFAULT 0,
    fechaCreacion DATETIME(2) NOT NULL DEFAULT CURRENT_TIMESTAMP(2),
    fechaActualizacion DATETIME(2) NOT NULL DEFAULT CURRENT_TIMESTAMP(2)
        ON UPDATE CURRENT_TIMESTAMP(2)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS consumogas (
    idConsumoGas INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ReciboGas_idReciboGas INT NOT NULL,
    Apartamento_idApartamento INT NOT NULL,
    cantidadHabitantes INT NOT NULL,
    idResponsable INT NOT NULL,
    precioConsumo DECIMAL(10,2) NOT NULL,
    fechaCreacion DATETIME(2) NOT NULL DEFAULT CURRENT_TIMESTAMP(2),
    fechaActualizacion DATETIME(2) NOT NULL DEFAULT CURRENT_TIMESTAMP(2)
        ON UPDATE CURRENT_TIMESTAMP(2),
    UNIQUE (ReciboGas_idReciboGas, Apartamento_idApartamento),
    FOREIGN KEY (ReciboGas_idReciboGas) REFERENCES recibogas(idReciboGas),
    FOREIGN KEY (Apartamento_idApartamento) REFERENCES apartamento(idApartamento),
    FOREIGN KEY (idResponsable) REFERENCES responsable(idResponsable)
) ENGINE = InnoDB;
