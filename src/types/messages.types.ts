import type { CredentialType, ExtensionSettings, LockedSiteConfig, RateLimitEntry, SiteProtectionType } from './storage.types';
import type { RateLimitStatus } from '../services/rate-limit.service';

export type { CredentialType, ExtensionSettings, LockedSiteConfig, RateLimitEntry, SiteProtectionType };

export type RuntimeMessage =
  | { type: 'GET_LOCK_STATUS'; domain: string }
  | { type: 'VERIFY_AND_UNLOCK'; domain: string; input: string }
  | { type: 'SETUP_MASTER_PASSWORD'; password: string }
  | { type: 'VERIFY_MASTER_PASSWORD'; password: string }
  | { type: 'GET_POPUP_STATE'; activeDomain: string }
  | {
      type: 'SAVE_SITE_LOCK';
      config: {
        domain: string;
        enabled: boolean;
        protectionType: SiteProtectionType;
        credentialType: CredentialType;
        password?: string;
      };
    }
  | { type: 'REMOVE_SITE_LOCK'; domain: string }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<ExtensionSettings> }
  | { type: 'PANIC_LOCK_ALL' };

export type RuntimeResponse<T = unknown> = {
  success: boolean;
  data?: T;
  error?: string;
};

export interface LockStatusData {
  isLocked: boolean;
  isConfigured: boolean;
  protectionType?: SiteProtectionType;
  credentialType?: CredentialType;
  rateLimit?: RateLimitStatus;
}

export interface PopupStateData {
  isMasterConfigured: boolean;
  isMasterUnlocked: boolean;
  activeSiteConfig: LockedSiteConfig | null;
  allSites: LockedSiteConfig[];
  settings: ExtensionSettings;
}
