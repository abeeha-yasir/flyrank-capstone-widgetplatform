const test = require('node:test');
const assert = require('node:assert/strict');

function withEnv(vars, fn) {
  const prev = {};
  for (const k of Object.keys(vars)) {
    prev[k] = process.env[k];
    process.env[k] = vars[k];
  }
  return Promise.resolve(fn()).finally(() => {
    for (const k of Object.keys(vars)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  });
}

test('geo: provider A answers when both are up', async () => {
  await withEnv({ GEO_MODE: 'mock', MOCK_PROVIDER_A_DOWN: 'false', MOCK_PROVIDER_B_DOWN: 'false' }, async () => {
    delete require.cache[require.resolve('../src/services/geoEnrichment')];
    const { enrich } = require('../src/services/geoEnrichment');
    const geo = await enrich('1.2.3.4');
    assert.equal(geo.provider, 'mock-provider-a');
  });
});

test('geo: falls back to provider B when A is down (Probe 4, step 1)', async () => {
  await withEnv({ GEO_MODE: 'mock', MOCK_PROVIDER_A_DOWN: 'true', MOCK_PROVIDER_B_DOWN: 'false' }, async () => {
    delete require.cache[require.resolve('../src/services/geoEnrichment')];
    const { enrich } = require('../src/services/geoEnrichment');
    const geo = await enrich('1.2.3.4');
    assert.equal(geo.provider, 'mock-provider-b');
  });
});

test('geo: degrades to null (no geo) when both providers are down (Probe 4, step 2)', async () => {
  await withEnv({ GEO_MODE: 'mock', MOCK_PROVIDER_A_DOWN: 'true', MOCK_PROVIDER_B_DOWN: 'true' }, async () => {
    delete require.cache[require.resolve('../src/services/geoEnrichment')];
    const { enrich } = require('../src/services/geoEnrichment');
    const geo = await enrich('1.2.3.4');
    assert.equal(geo, null);
  });
});
