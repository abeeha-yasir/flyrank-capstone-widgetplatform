const test = require('node:test');
const assert = require('node:assert/strict');
const { sendConfirmationEmail } = require('../src/services/emailNotify');

test('email: succeeds in default console mode', async () => {
  delete process.env.FAIL_EMAIL;
  const result = await sendConfirmationEmail({ to: 'a@example.com', widgetTitle: 'Test Widget' });
  assert.equal(result.delivered, true);
});

test('email: throws when FAIL_EMAIL=true (caller must catch this, Probe 5)', async () => {
  process.env.FAIL_EMAIL = 'true';
  await assert.rejects(() => sendConfirmationEmail({ to: 'a@example.com', widgetTitle: 'Test Widget' }));
  delete process.env.FAIL_EMAIL;
});
