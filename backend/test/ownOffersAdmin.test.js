const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { signToken } = require('../src/utils/jwt');
const id = require.resolve('../src/models/userRepository');
require.cache[id] = { id, filename: id, loaded: true, exports: {
  findById: async sub => ({ id: sub, role: sub, sessionVersion: 0 }), toPublic: u => u,
} };
const db = require.resolve('../src/data/ownOffersDatabase');
require.cache[db] = { id: db, filename: db, loaded: true, exports: {
  observationReport: async () => ({ mode: 'observation_only', dailyCounts: [] }),
} };
const history = require.resolve('../src/data/ownHistoryBackfill');
require.cache[history] = { id: history, filename: history, loaded: true, exports: {
  historyCoverage: async () => ({ summary: [], skus: [] }),
} };
test('observations require existing admin session and MFA', async () => {
  const app = express();
  app.use('/api/scrapers', require('../src/routes/scraperRoutes'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/scrapers/own-offers/observations`;
  try {
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url.replace('/observations','/history'))).status, 401);
    for (const [sub, mfa, status] of [['customer',false,403],['admin',false,401],['admin',true,200]]) {
      const response = await fetch(url, { headers: { Authorization: `Bearer ${signToken({ sub, mfa, sv: 0 })}` } });
      assert.equal(response.status, status);
      if (status === 200) assert.equal((await response.json()).mode, 'observation_only');
      const coverage = await fetch(url.replace('/observations','/history'), { headers: { Authorization: `Bearer ${signToken({ sub, mfa, sv: 0 })}` } });
      assert.equal(coverage.status, status);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
