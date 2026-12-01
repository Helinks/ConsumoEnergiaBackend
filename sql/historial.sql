-- Aplicar una vez con las escrituras pausadas y una copia de seguridad.
CREATE TABLE IF NOT EXISTS historial_secuencia (id TINYINT PRIMARY KEY, revision BIGINT UNSIGNED NOT NULL) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS historial_cambio (
 tipo VARCHAR(8) NOT NULL, recibo INT NOT NULL, revision BIGINT UNSIGNED NOT NULL,
 eliminado BOOLEAN NOT NULL, PRIMARY KEY(tipo, recibo), UNIQUE KEY(revision)
) ENGINE=InnoDB;

START TRANSACTION;
INSERT INTO historial_secuencia VALUES (1, 0) ON DUPLICATE KEY UPDATE id = 1;
UPDATE historial_secuencia SET revision = GREATEST(revision, (SELECT COALESCE(MAX(revision),0) FROM historial_cambio)) WHERE id = 1;
INSERT INTO historial_cambio (tipo, recibo, revision, eliminado)
-- Los ID autoincrementales positivos dan revisiones únicas aunque haya saltos.
SELECT 'gas', r.idReciboGas, sec.revision + r.idReciboGas, COALESCE(r.borrado,0) <> 0
FROM recibogas r JOIN historial_secuencia sec ON sec.id=1
LEFT JOIN historial_cambio h ON h.tipo='gas' AND h.recibo=r.idReciboGas
WHERE h.recibo IS NULL;
UPDATE historial_secuencia SET revision = GREATEST(revision, (SELECT COALESCE(MAX(revision),0) FROM historial_cambio)) WHERE id=1;
INSERT INTO historial_cambio (tipo, recibo, revision, eliminado)
SELECT 'energia', r.idRecibo, sec.revision + r.idRecibo, COALESCE(r.borrado,0) <> 0
FROM recibo r JOIN historial_secuencia sec ON sec.id=1
LEFT JOIN historial_cambio h ON h.tipo='energia' AND h.recibo=r.idRecibo
WHERE h.recibo IS NULL;
UPDATE historial_secuencia SET revision = GREATEST(revision, (SELECT COALESCE(MAX(revision),0) FROM historial_cambio)) WHERE id=1;
COMMIT;
