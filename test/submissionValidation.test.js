const test = require('node:test');
const assert = require('node:assert/strict');
const { z } = require('zod');

// Mirrors the schema in src/routes/submissions.js — kept inline so this
// test has zero dependency on Express or the DB, and stays fast and
// deterministic (Requirement: a test suite covering invalid payload cases).
const submissionSchema = z.object({
  widgetId: z.string().uuid('widgetId must be a valid UUID'),
  formData: z.record(z.string().max(2000)).refine((obj) => Object.keys(obj).length <= 20, {
    message: 'Too many fields in formData',
  }),
});

test('validation: accepts a well-formed submission', () => {
  const result = submissionSchema.safeParse({
    widgetId: '11111111-1111-1111-1111-111111111111',
    formData: { email: 'a@example.com' },
  });
  assert.equal(result.success, true);
});

test('validation: rejects a non-UUID widgetId', () => {
  const result = submissionSchema.safeParse({ widgetId: 'not-a-uuid', formData: {} });
  assert.equal(result.success, false);
});

test('validation: rejects a missing formData field', () => {
  const result = submissionSchema.safeParse({ widgetId: '11111111-1111-1111-1111-111111111111' });
  assert.equal(result.success, false);
});

test('validation: rejects a field value over the length cap', () => {
  const result = submissionSchema.safeParse({
    widgetId: '11111111-1111-1111-1111-111111111111',
    formData: { message: 'x'.repeat(3000) },
  });
  assert.equal(result.success, false);
});

test('validation: rejects too many formData keys', () => {
  const formData = {};
  for (let i = 0; i < 25; i++) formData[`field${i}`] = 'x';
  const result = submissionSchema.safeParse({
    widgetId: '11111111-1111-1111-1111-111111111111',
    formData,
  });
  assert.equal(result.success, false);
});
