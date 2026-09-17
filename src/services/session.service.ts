import { StorageService } from './storage.service';
import type { ActiveSessionEntry } from '../types/storage.types';

export class SessionService {
  private static instance: SessionService;
  private storage: StorageService;

  private constructor() {
    this.storage = StorageService.getInstance();
  }

  public static getInstance(): SessionService {
    if (!SessionService.instance) {
      SessionService.instance = new SessionService();
    }
    return SessionService.instance;
  }

  /**
   * Generates a cryptographically secure random session token
   */
  private generateToken(): string {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Checks if a domain currently has a valid, non-expired unlocked session
   */
  public async isDomainUnlocked(domain: string): Promise<boolean> {
    const key = domain.toLowerCase();
    const unlockedMap = await this.storage.getUnlockedDomains();
    const session = unlockedMap[key];

    if (!session) {
      return false;
    }

    const now = Date.now();
    // 0 expiresAt means unlocked until browser session ends
    if (session.expiresAt > 0 && session.expiresAt <= now) {
      await this.storage.removeUnlockedDomain(key);
      return false;
    }

    return true;
  }

  /**
   * Grants an unlocked session to a domain based on user timeout settings
   */
  public async unlockDomain(domain: string): Promise<ActiveSessionEntry> {
    const key = domain.toLowerCase();
    const settings = await this.storage.getSettings();
    const now = Date.now();

    const timeoutMinutes = settings.defaultTimeoutMinutes;
    // 0 means session-only (until browser closes)
    const expiresAt = timeoutMinutes > 0 ? now + timeoutMinutes * 60 * 1000 : 0;

    const entry: ActiveSessionEntry = {
      domain: key,
      unlockedAt: now,
      expiresAt,
      sessionToken: this.generateToken(),
    };

    await this.storage.setUnlockedDomain(key, entry);

    // Schedule an alarm if expiry is set
    if (expiresAt > 0) {
      const alarmName = `relock_${key}`;
      chrome.alarms.create(alarmName, {
        when: expiresAt,
      });
    }

    return entry;
  }

  /**
   * Relocks a specific domain and clears its alarm
   */
  public async relockDomain(domain: string): Promise<void> {
    const key = domain.toLowerCase();
    await this.storage.removeUnlockedDomain(key);
    await chrome.alarms.clear(`relock_${key}`);
  }

  /**
   * Relocks all active sessions immediately (Panic Lock)
   */
  public async panicLockAll(): Promise<void> {
    await this.storage.clearAllUnlockedDomains();
    await this.storage.setMasterSession(null);

    // Clear all relock alarms
    const allAlarms = await chrome.alarms.getAll();
    for (const alarm of allAlarms) {
      if (alarm.name.startsWith('relock_')) {
        await chrome.alarms.clear(alarm.name);
      }
    }
  }

  /**
   * Checks if Master Password session is active
   */
  public async isMasterUnlocked(): Promise<boolean> {
    const masterSession = await this.storage.getMasterSession();
    if (!masterSession || !masterSession.isUnlocked) {
      return false;
    }

    const now = Date.now();
    if (masterSession.expiresAt > 0 && masterSession.expiresAt <= now) {
      await this.storage.setMasterSession(null);
      return false;
    }

    return true;
  }

  /**
   * Unlocks master session
   */
  public async unlockMasterSession(timeoutMinutes = 15): Promise<void> {
    const now = Date.now();
    const expiresAt = timeoutMinutes > 0 ? now + timeoutMinutes * 60 * 1000 : 0;
    await this.storage.setMasterSession({
      isUnlocked: true,
      unlockedAt: now,
      expiresAt,
    });
  }

  /**
   * Locks master session
   */
  public async lockMasterSession(): Promise<void> {
    await this.storage.setMasterSession(null);
  }
}
