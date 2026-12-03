-- Apenas o banco novo do Compose hospedja-professional-hml.
-- Não migra banco remoto e não cria identidades ou dados de apresentação.
USE hospedja;
UPDATE tb_audit_control
SET write_mode='DOMAIN_ONLY', legacy_readonly=1
WHERE id=1;
