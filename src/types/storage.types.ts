import type { HashedCredential } from './crypto.types';

export type SiteProtectionType = 'MASTER_PASSWORD' | 'CUSTOM_CREDENTIAL';
export type CredentialType = 'PASSWORD' | 'PIN';

export interface LockedSiteConfig {
  domain: string;
  enabled: boolean;
  protectionType: SiteProtectionType;
  credentialType: CredentialType;
  credential?: HashedCredential;
  createdAt: number;
  updatedAt: number;
}

export interface ExtensionSettings {
  /** Timeout in minutes before auto-relock. 0 means keep unlocked until browser closes */
  defaultTimeoutMinutes: number;
  /** Relock when active tab closes */
  relockOnTabClose: boolean;
  /** Enable global panic shortcut */
  panicShortcutEnabled: boolean;
}

export interface MasterAuth {
  isInitialized: boolean;
  credential?: HashedCredential;
}

export interface LocalStorageSchema {
  masterAuth: MasterAuth;
  lockedSites: Record<string, LockedSiteConfig>;
  settings: ExtensionSettings;
}

export interface ActiveSessionEntry {
  domain: string;
  unlockedAt: number;
  expiresAt: number;
  sessionToken: string;
}

export interface RateLimitEntry {
  failedAttempts: number;
  lockedUntil: number;
}

export interface SessionStorageSchema {
  unlockedDomains: Record<string, ActiveSessionEntry>;
  masterSession: {
    isUnlocked: boolean;
    unlockedAt: number;
    expiresAt: number;
  } | null;
  rateLimits: Record<string, RateLimitEntry>;
}
