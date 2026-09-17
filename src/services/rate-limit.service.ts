import { StorageService } from './storage.service';
import type { RateLimitEntry } from '../types/storage.types';

const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_MS = 30_000; // 30 seconds

export interface RateLimitStatus {
  isBlocked: boolean;
  remainingSeconds: number;
  attempts: number;
}

export class RateLimitService {
  private static instance: RateLimitService;
  private storage: StorageService;

  private constructor() {
    this.storage = StorageService.getInstance();
  }

  public static getInstance(): RateLimitService {
    if (!RateLimitService.instance) {
      RateLimitService.instance = new RateLimitService();
    }
    return RateLimitService.instance;
  }

  /**
   * Evaluates the current rate limit status for a domain
   */
  public async checkLimit(domain: string): Promise<RateLimitStatus> {
    const key = domain.toLowerCase();
    const limits = await this.storage.getRateLimits();
    const entry: RateLimitEntry = limits[key] || { failedAttempts: 0, lockedUntil: 0 };

    const now = Date.now();

    if (entry.lockedUntil > now) {
      const remainingSeconds = Math.ceil((entry.lockedUntil - now) / 1000);
      return {
        isBlocked: true,
        remainingSeconds,
        attempts: entry.failedAttempts,
      };
    }

    // Cooldown expired, if it was locked, reset failed attempts
    if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
      await this.resetAttempts(key);
      return {
        isBlocked: false,
        remainingSeconds: 0,
        attempts: 0,
      };
    }

    return {
      isBlocked: false,
      remainingSeconds: 0,
      attempts: entry.failedAttempts,
    };
  }

  /**
   * Records a failed credential verification attempt
   */
  public async recordFailure(domain: string): Promise<RateLimitStatus> {
    const key = domain.toLowerCase();
    const limits = await this.storage.getRateLimits();
    const entry: RateLimitEntry = limits[key] || { failedAttempts: 0, lockedUntil: 0 };

    const now = Date.now();
    entry.failedAttempts += 1;

    if (entry.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      entry.lockedUntil = now + COOLDOWN_MS;
      await this.storage.setRateLimit(key, entry);

      return {
        isBlocked: true,
        remainingSeconds: Math.ceil(COOLDOWN_MS / 1000),
        attempts: entry.failedAttempts,
      };
    }

    await this.storage.setRateLimit(key, entry);
    return {
      isBlocked: false,
      remainingSeconds: 0,
      attempts: entry.failedAttempts,
    };
  }

  /**
   * Resets rate-limiting counter upon successful login
   */
  public async resetAttempts(domain: string): Promise<void> {
    const key = domain.toLowerCase();
    await this.storage.setRateLimit(key, {
      failedAttempts: 0,
      lockedUntil: 0,
    });
  }
}
