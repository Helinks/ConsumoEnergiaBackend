-- Aplicar una vez con las escrituras pausadas y una copia de seguridad.
CREATE TABLE historial_secuencia (id TINYINT PRIMARY KEY, revision BIGINT UNSIGNED NOT NULL) ENGINE=InnoDB;
INSERT INTO historial_secuencia VALUES (1, 0);
CREATE TABLE historial_cambio (
 tipo VARCHAR(8) NOT NULL, recibo INT NOT NULL, revision BIGINT UNSIGNED NOT NULL,
 eliminado BOOLEAN NOT NULL, PRIMARY KEY(tipo, recibo), UNIQUE KEY(revision)
) ENGINE=InnoDB;
DELIMITER //
CREATE PROCEDURE marcar_historial(IN servicio VARCHAR(8), IN numero INT, IN baja BOOLEAN)
BEGIN
 UPDATE historial_secuencia SET revision = revision + 1 WHERE id = 1;
 INSERT INTO historial_cambio SELECT servicio, numero, revision, baja FROM historial_secuencia WHERE id = 1
 ON DUPLICATE KEY UPDATE revision = (SELECT revision FROM historial_secuencia WHERE id = 1), eliminado = baja;
END//
CREATE TRIGGER historial_recibogas_insert AFTER INSERT ON recibogas FOR EACH ROW CALL marcar_historial('gas',NEW.idReciboGas,COALESCE(NEW.borrado,0) <> 0)//
CREATE TRIGGER historial_consumogas_insert AFTER INSERT ON consumogas FOR EACH ROW BEGIN
 DECLARE baja BOOLEAN DEFAULT TRUE;
 SELECT COALESCE(borrado,0) <> 0 INTO baja FROM recibogas WHERE idReciboGas = NEW.ReciboGas_idReciboGas;
 CALL marcar_historial('gas',NEW.ReciboGas_idReciboGas,baja);
END//
CREATE TRIGGER historial_recibogas_update AFTER UPDATE ON recibogas FOR EACH ROW CALL marcar_historial('gas',NEW.idReciboGas,COALESCE(NEW.borrado,0) <> 0)//
CREATE TRIGGER historial_consumogas_update AFTER UPDATE ON consumogas FOR EACH ROW BEGIN
 DECLARE baja BOOLEAN DEFAULT TRUE;
 SELECT COALESCE(borrado,0) <> 0 INTO baja FROM recibogas WHERE idReciboGas = NEW.ReciboGas_idReciboGas;
 CALL marcar_historial('gas',NEW.ReciboGas_idReciboGas,baja);
END//
CREATE TRIGGER historial_recibogas_delete AFTER DELETE ON recibogas FOR EACH ROW CALL marcar_historial('gas',OLD.idReciboGas,TRUE)//
CREATE TRIGGER historial_consumogas_delete AFTER DELETE ON consumogas FOR EACH ROW BEGIN
 DECLARE baja BOOLEAN DEFAULT TRUE;
 SELECT COALESCE(borrado,0) <> 0 INTO baja FROM recibogas WHERE idReciboGas = OLD.ReciboGas_idReciboGas;
 CALL marcar_historial('gas',OLD.ReciboGas_idReciboGas,baja);
END//
CREATE TRIGGER historial_recibo_insert AFTER INSERT ON recibo FOR EACH ROW CALL marcar_historial('energia',NEW.idRecibo,COALESCE(NEW.borrado,0) <> 0)//
CREATE TRIGGER historial_consumo_insert AFTER INSERT ON consumo FOR EACH ROW BEGIN
 DECLARE baja BOOLEAN DEFAULT TRUE;
 SELECT COALESCE(borrado,0) <> 0 INTO baja FROM recibo WHERE idRecibo = NEW.Recibo_idRecibo;
 CALL marcar_historial('energia',NEW.Recibo_idRecibo,baja);
END//
CREATE TRIGGER historial_recibo_update AFTER UPDATE ON recibo FOR EACH ROW CALL marcar_historial('energia',NEW.idRecibo,COALESCE(NEW.borrado,0) <> 0)//
CREATE TRIGGER historial_consumo_update AFTER UPDATE ON consumo FOR EACH ROW BEGIN
 DECLARE baja BOOLEAN DEFAULT TRUE;
 SELECT COALESCE(borrado,0) <> 0 INTO baja FROM recibo WHERE idRecibo = NEW.Recibo_idRecibo;
 CALL marcar_historial('energia',NEW.Recibo_idRecibo,baja);
END//
CREATE TRIGGER historial_recibo_delete AFTER DELETE ON recibo FOR EACH ROW CALL marcar_historial('energia',OLD.idRecibo,TRUE)//
CREATE TRIGGER historial_consumo_delete AFTER DELETE ON consumo FOR EACH ROW BEGIN
 DECLARE baja BOOLEAN DEFAULT TRUE;
 SELECT COALESCE(borrado,0) <> 0 INTO baja FROM recibo WHERE idRecibo = OLD.Recibo_idRecibo;
 CALL marcar_historial('energia',OLD.Recibo_idRecibo,baja);
END//
DELIMITER ;
INSERT INTO historial_cambio SELECT 'gas', idReciboGas, (SELECT revision FROM historial_secuencia WHERE id=1) + ROW_NUMBER() OVER (ORDER BY idReciboGas), FALSE FROM recibogas WHERE COALESCE(borrado,0)=0;
UPDATE historial_secuencia SET revision=COALESCE((SELECT MAX(revision) FROM historial_cambio),0) WHERE id=1;
INSERT INTO historial_cambio SELECT 'energia', idRecibo, (SELECT revision FROM historial_secuencia WHERE id=1) + ROW_NUMBER() OVER (ORDER BY idRecibo), FALSE FROM recibo WHERE COALESCE(borrado,0)=0;
UPDATE historial_secuencia SET revision=COALESCE((SELECT MAX(revision) FROM historial_cambio),0) WHERE id=1;
