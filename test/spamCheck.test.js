const test = require('node:test');
const assert = require('node:assert/strict');
const { isHoneypotTripped } = require('../src/services/spamCheck');

test('honeypot: empty field passes as human', () => {
  assert.equal(isHoneypotTripped({ name: 'Ada', website: '' }), false);
});

test('honeypot: missing field passes as human', () => {
  assert.equal(isHoneypotTripped({ name: 'Ada' }), false);
});

test('honeypot: filled field flags as bot', () => {
  assert.equal(isHoneypotTripped({ name: 'Bot', website: 'http://spam.example' }), true);
});

test('honeypot: whitespace-only field passes as human', () => {
  assert.equal(isHoneypotTripped({ name: 'Ada', website: '   ' }), false);
});
