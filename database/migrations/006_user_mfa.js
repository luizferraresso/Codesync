'use strict';
module.exports=async tx=>{
  await tx.query(`CREATE TABLE IF NOT EXISTS tb_usuario_mfa (
    id_usuario BIGINT UNSIGNED PRIMARY KEY,
    secret_cipher VARBINARY(128) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    last_step BIGINT UNSIGNED NULL,
    challenge_hash BINARY(32) NULL UNIQUE,
    challenge_expires BIGINT UNSIGNED NULL,
    challenge_version INT UNSIGNED NULL,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    attempt_until BIGINT UNSIGNED NOT NULL DEFAULT 0,
    recovery_hashes JSON NULL,
    CONSTRAINT fk_usuario_mfa_usuario FOREIGN KEY(id_usuario) REFERENCES tb_usuario(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
};
