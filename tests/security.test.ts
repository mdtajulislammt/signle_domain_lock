import test from 'node:test';
import assert from 'node:assert';
import { hashCredential, verifyCredential, timingSafeEqual } from '../src/crypto/crypto.ts';
import { normalizeDomain, isDomainMatch } from '../src/utils/url.ts';

test('Web Crypto PBKDF2: hashes and verifies password correctly', async () => {
  const secret = 'MySuperSecurePass123!';
  const hashed = await hashCredential(secret);

  assert.strictEqual(hashed.algorithm, 'PBKDF2-SHA256');
  assert.strictEqual(hashed.iterations, 100_000);
  assert.ok(hashed.salt.length === 32, '16 bytes = 32 hex chars');
  assert.ok(hashed.hash.length === 64, '32 bytes = 64 hex chars');

  // Verify with correct password
  const isValid = await verifyCredential(secret, hashed);
  assert.strictEqual(isValid, true, 'Valid secret must verify as true');

  // Verify with wrong password
  const isInvalid = await verifyCredential('WrongPassword', hashed);
  assert.strictEqual(isInvalid, false, 'Wrong secret must verify as false');
});

test('Constant-time comparison timingSafeEqual', () => {
  assert.strictEqual(timingSafeEqual('abcdef', 'abcdef'), true);
  assert.strictEqual(timingSafeEqual('abcdef', 'abcdeg'), false);
  assert.strictEqual(timingSafeEqual('short', 'longerstring'), false);
});

test('Domain normalization and matching', () => {
  assert.strictEqual(normalizeDomain('https://www.google.com/search?q=test'), 'google.com');
  assert.strictEqual(normalizeDomain('http://facebook.com:8080/home'), 'facebook.com');
  assert.strictEqual(normalizeDomain('sub.example.co.uk'), 'sub.example.co.uk');
  assert.strictEqual(normalizeDomain('chrome://extensions'), null);
  assert.strictEqual(normalizeDomain('chrome-extension://abcdef/popup.html'), null);

  assert.strictEqual(isDomainMatch('facebook.com', 'facebook.com'), true);
  assert.strictEqual(isDomainMatch('m.facebook.com', 'facebook.com'), true);
  assert.strictEqual(isDomainMatch('google.com', 'facebook.com'), false);
});
