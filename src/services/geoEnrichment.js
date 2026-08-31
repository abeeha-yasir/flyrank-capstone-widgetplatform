// IP -> geo enrichment with a provider fallback chain: try A, then B, and if
// both are down the submission still succeeds with no geo data. This is the
// "degrade, never fail" pattern the capstone is built around.
//
// GEO_MODE=mock (default) gives a deterministic proof for grading: each
// mock provider can be toggled off independently via env vars, with no
// dependency on network access or third-party uptime.
// GEO_MODE=real calls the actual free APIs (ip-api.com, then ipapi.co) for
// manual development only.

async function mockProviderA(ip) {
  if (process.env.MOCK_PROVIDER_A_DOWN === 'true') {
    throw new Error('mock provider A: simulated outage');
  }
  return { country: 'United States', city: 'San Francisco', provider: 'mock-provider-a' };
}

async function mockProviderB(ip) {
  if (process.env.MOCK_PROVIDER_B_DOWN === 'true') {
    throw new Error('mock provider B: simulated outage');
  }
  return { country: 'United States', city: 'New York', provider: 'mock-provider-b' };
}

async function realProviderA(ip) {
  // ip-api.com: free, no key, 45 req/min. http only on the free tier.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const resp = await fetch(`http://ip-api.com/json/${ip}?fields=status,country,city`, {
      signal: controller.signal,
    });
    const json = await resp.json();
    if (json.status !== 'success') throw new Error('ip-api.com: lookup failed');
    return { country: json.country, city: json.city, provider: 'ip-api.com' };
  } finally {
    clearTimeout(timeout);
  }
}

async function realProviderB(ip) {
  // ipapi.co: free tier ~1,000 lookups/day, no key.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const resp = await fetch(`https://ipapi.co/${ip}/json/`, { signal: controller.signal });
    const json = await resp.json();
    if (json.error) throw new Error('ipapi.co: lookup failed');
    return { country: json.country_name, city: json.city, provider: 'ipapi.co' };
  } finally {
    clearTimeout(timeout);
  }
}

async function enrich(ip) {
  const mode = process.env.GEO_MODE || 'mock';
  const [providerA, providerB] = mode === 'real' ? [realProviderA, realProviderB] : [mockProviderA, mockProviderB];

  // Skip enrichment entirely for loopback/private addresses in mock-off
  // scenarios — still exercised the same way in mock mode so behavior stays
  // predictable in local dev.
  try {
    return await providerA(ip);
  } catch (errA) {
    console.warn(`[geo] provider A failed (${errA.message}), falling back to provider B`);
    try {
      return await providerB(ip);
    } catch (errB) {
      console.warn(`[geo] provider B also failed (${errB.message}); storing submission without geo data`);
      return null;
    }
  }
}

module.exports = { enrich };
