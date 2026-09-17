/**
 * Cryptographic Data Types
 */

export interface HashedCredential {
  /** Hex-encoded 16-byte cryptographically secure salt */
  salt: string;
  /** Hex-encoded PBKDF2 derived key digest */
  hash: string;
  /** Number of iterations used for PBKDF2 (e.g. 100,000) */
  iterations: number;
  /** Hash algorithm specification */
  algorithm: 'PBKDF2-SHA256';
  /** Timestamp when the credential was created or updated */
  createdAt: number;
}

export interface PasswordVerificationResult {
  isValid: boolean;
  error?: string;
}

export interface CryptoConfig {
  iterations: number;
  saltByteLength: number;
  derivedKeyBitLength: number;
  hashAlgorithm: string;
}
