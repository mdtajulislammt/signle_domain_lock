import type { HashedCredential } from '../types/crypto.types';

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const KEY_BIT_LENGTH = 256;

/**
 * Safe reference to Web Crypto API in both ServiceWorker (self) and Window (window) contexts
 */
function getSubtleCrypto(): SubtleCrypto {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    return crypto.subtle;
  }
  if (typeof self !== 'undefined' && self.crypto && self.crypto.subtle) {
    return self.crypto.subtle;
  }
  throw new Error('Web Crypto API (crypto.subtle) is not supported in this environment');
}

/**
 * Converts an ArrayBuffer to a lowercase hexadecimal string
 */
export function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Converts a hexadecimal string back to a Uint8Array
 */
export function hexToBuffer(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new Error('Invalid hexadecimal string');
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Generates a cryptographically secure random salt
 */
export function generateSalt(length = SALT_BYTE_LENGTH): Uint8Array {
  const salt = new Uint8Array(length);
  crypto.getRandomValues(salt);
  return salt;
}

/**
 * Derives a PBKDF2-SHA256 key from a raw password or PIN using the specified salt and iteration count.
 * Strictly outputs zero plaintext.
 */
export async function hashCredential(
  secret: string,
  existingSalt?: string
): Promise<HashedCredential> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const secretBuffer = encoder.encode(secret);

  const saltBytes = existingSalt ? hexToBuffer(existingSalt) : generateSalt(SALT_BYTE_LENGTH);

  // Import raw secret as key material
  const baseKey = await subtle.importKey(
    'raw',
    secretBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  // Derive 256 bits using PBKDF2-SHA256
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    KEY_BIT_LENGTH
  );

  return {
    salt: bufferToHex(saltBytes),
    hash: bufferToHex(derivedBits),
    iterations: PBKDF2_ITERATIONS,
    algorithm: 'PBKDF2-SHA256',
    createdAt: Date.now(),
  };
}

/**
 * Timing-safe constant-time string comparison to prevent timing side-channel attacks
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }

  // XOR length to maintain time variation independent of early exit
  let mismatch = a.length ^ b.length;

  // Compare characters up to the length of shorter string
  const minLength = Math.min(a.length, b.length);
  for (let i = 0; i < minLength; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return mismatch === 0;
}

/**
 * Verifies an entered password or PIN against stored HashedCredential
 */
export async function verifyCredential(
  secret: string,
  stored: HashedCredential
): Promise<boolean> {
  try {
    if (!secret || !stored || !stored.salt || !stored.hash) {
      return false;
    }

    const subtle = getSubtleCrypto();
    const encoder = new TextEncoder();
    const secretBuffer = encoder.encode(secret);
    const saltBytes = hexToBuffer(stored.salt);

    const baseKey = await subtle.importKey(
      'raw',
      secretBuffer,
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const derivedBits = await subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes as unknown as BufferSource,
        iterations: stored.iterations || PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      KEY_BIT_LENGTH
    );

    const derivedHex = bufferToHex(derivedBits);
    return timingSafeEqual(derivedHex, stored.hash);
  } catch (err) {
    console.error('[SiteLocker Crypto] Verification failed with error:', err);
    return false;
  }
}
