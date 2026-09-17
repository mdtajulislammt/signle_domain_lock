import type {
  ActiveSessionEntry,
  ExtensionSettings,
  LocalStorageSchema,
  LockedSiteConfig,
  MasterAuth,
  RateLimitEntry,
  SessionStorageSchema,
} from '../types/storage.types';

const DEFAULT_SETTINGS: ExtensionSettings = {
  defaultTimeoutMinutes: 15,
  relockOnTabClose: false,
  panicShortcutEnabled: true,
};

const DEFAULT_LOCAL_STORAGE: LocalStorageSchema = {
  masterAuth: {
    isInitialized: false,
  },
  lockedSites: {},
  settings: DEFAULT_SETTINGS,
};

export class StorageService {
  private static instance: StorageService;

  private constructor() {
    this.initSessionSecurity();
  }

  public static getInstance(): StorageService {
    if (!StorageService.instance) {
      StorageService.instance = new StorageService();
    }
    return StorageService.instance;
  }

  /**
   * Ensure session storage is only accessible to extension background/popups (trusted contexts),
   * strictly protecting session tokens from being accessible to injected content scripts.
   */
  private async initSessionSecurity(): Promise<void> {
    try {
      if (chrome.storage?.session?.setAccessLevel) {
        await chrome.storage.session.setAccessLevel({
          accessLevel: 'TRUSTED_CONTEXTS',
        });
      }
    } catch {
      // Ignore if not supported in the current environment
    }
  }

  /* ------------------- Local Storage (Persisted) ------------------- */

  public async getMasterAuth(): Promise<MasterAuth> {
    const res = await chrome.storage.local.get('masterAuth');
    return res.masterAuth || DEFAULT_LOCAL_STORAGE.masterAuth;
  }

  public async setMasterAuth(auth: MasterAuth): Promise<void> {
    await chrome.storage.local.set({ masterAuth: auth });
  }

  public async getLockedSites(): Promise<Record<string, LockedSiteConfig>> {
    const res = await chrome.storage.local.get('lockedSites');
    return res.lockedSites || {};
  }

  public async getLockedSite(domain: string): Promise<LockedSiteConfig | null> {
    const sites = await this.getLockedSites();
    return sites[domain.toLowerCase()] || null;
  }

  public async saveLockedSite(site: LockedSiteConfig): Promise<void> {
    const sites = await this.getLockedSites();
    sites[site.domain.toLowerCase()] = site;
    await chrome.storage.local.set({ lockedSites: sites });
  }

  public async removeLockedSite(domain: string): Promise<void> {
    const sites = await this.getLockedSites();
    delete sites[domain.toLowerCase()];
    await chrome.storage.local.set({ lockedSites: sites });
  }

  public async getSettings(): Promise<ExtensionSettings> {
    const res = await chrome.storage.local.get('settings');
    return { ...DEFAULT_SETTINGS, ...(res.settings || {}) };
  }

  public async updateSettings(settings: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
    const current = await this.getSettings();
    const updated: ExtensionSettings = { ...current, ...settings };
    await chrome.storage.local.set({ settings: updated });
    return updated;
  }

  /* ----------------- Session Storage (In-Memory MV3) ----------------- */

  public async getUnlockedDomains(): Promise<Record<string, ActiveSessionEntry>> {
    const res = await chrome.storage.session.get('unlockedDomains');
    return res.unlockedDomains || {};
  }

  public async setUnlockedDomain(domain: string, entry: ActiveSessionEntry): Promise<void> {
    const domains = await this.getUnlockedDomains();
    domains[domain.toLowerCase()] = entry;
    await chrome.storage.session.set({ unlockedDomains: domains });
  }

  public async removeUnlockedDomain(domain: string): Promise<void> {
    const domains = await this.getUnlockedDomains();
    delete domains[domain.toLowerCase()];
    await chrome.storage.session.set({ unlockedDomains: domains });
  }

  public async clearAllUnlockedDomains(): Promise<void> {
    await chrome.storage.session.set({ unlockedDomains: {} });
  }

  public async getMasterSession(): Promise<SessionStorageSchema['masterSession']> {
    const res = await chrome.storage.session.get('masterSession');
    return res.masterSession || null;
  }

  public async setMasterSession(session: SessionStorageSchema['masterSession']): Promise<void> {
    await chrome.storage.session.set({ masterSession: session });
  }

  public async getRateLimits(): Promise<Record<string, RateLimitEntry>> {
    const res = await chrome.storage.session.get('rateLimits');
    return res.rateLimits || {};
  }

  public async setRateLimit(domain: string, entry: RateLimitEntry): Promise<void> {
    const limits = await this.getRateLimits();
    limits[domain.toLowerCase()] = entry;
    await chrome.storage.session.set({ rateLimits: limits });
  }
}
