# Planos técnicos das próximas etapas

Data de referência do planejamento: 30/11/2026. **Atualização em 01/12/2026:** Mercado Pago continua futuro; logs por domínio foram implementados e publicados. Ver [resultado L0–L6](auditoria/L6_RESULTADO.md).

1. [Integração Mercado Pago](planos/PLANO_MERCADO_PAGO.md): pré-requisitos de reserva/cotação, credenciais, SDK, preferência/checkout, webhook, retorno, estados, testes e publicação.
2. [Logs por domínio](planos/PLANO_LOGS_POR_DOMINIO.md): inventário real, destino de cada evento, lacunas do schema, contratos, transações, migração histórica, leitura e desativação gradual de `tb_log`.

As propostas usam a estrutura atual do projeto e indicam arquivos e tabelas a criar ou modificar. Nomes de novas tabelas, rotas e variáveis são propostas; confirmar nas primeiras tarefas de cada plano. As migrações devem receber números sequenciais coordenados entre as duas frentes para evitar disputa pelo número seguinte à migração 003.
