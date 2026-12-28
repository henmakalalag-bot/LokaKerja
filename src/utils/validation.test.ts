import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidEmailAddress, normalizeEmail } from './validation';

test('normalizeEmail trims whitespace and lowercases email addresses', () => {
  assert.equal(normalizeEmail('  Budi.Santoso@Gmail.COM  '), 'budi.santoso@gmail.com');
});

test('isValidEmailAddress validates canonical emails and rejects malformed inputs', () => {
  assert.equal(isValidEmailAddress('henmakalalag@gmail.com'), true);
  assert.equal(isValidEmailAddress('  Staff.01@Perusahaan.co.id '), true);
  assert.equal(isValidEmailAddress(''), false);
  assert.equal(isValidEmailAddress('not-an-email'), false);
  assert.equal(isValidEmailAddress('bad/slash@example.com'), false);
  assert.equal(isValidEmailAddress('two@@example.com'), false);
  assert.equal(isValidEmailAddress('missing-domain@localhost'), false);
});
