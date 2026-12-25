// Use the deployment environment; never point local tests at production.
const { backfillHistory, historyCoverage } = require('../src/data/ownHistoryBackfill');
const { getPool } = require('../src/data/pgDatabase');

(async () => {
  const inserted = await backfillHistory(process.argv[2] || null);
  const coverage = await historyCoverage({ source: process.argv[2] || null });
  console.info(JSON.stringify({ inserted, ...coverage }, null, 2));
})().catch(() => { console.error('No se pudo completar el backfill del historial'); process.exitCode = 1; })
  .finally(() => getPool().end());
