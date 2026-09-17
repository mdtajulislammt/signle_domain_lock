import { hashCredential, verifyCredential } from '../crypto/crypto';
import { RateLimitService } from '../services/rate-limit.service';
import { SessionService } from '../services/session.service';
import { StorageService } from '../services/storage.service';
import type { RuntimeMessage, RuntimeResponse } from '../types/messages.types';
import type { LockedSiteConfig } from '../types/storage.types';
import { isDomainMatch, isExtensionUrl, normalizeDomain } from '../utils/url';

const storage = StorageService.getInstance();
const sessionService = SessionService.getInstance();
const rateLimitService = RateLimitService.getInstance();

console.log('[SiteLocker Pro] Background Service Worker initializing...');

/**
 * Finds if a domain is in the locked sites registry and enabled
 */
async function findLockedSiteConfig(domain: string): Promise<LockedSiteConfig | null> {
  const sites = await storage.getLockedSites();
  // Exact or parent domain match (e.g. sub.example.com matches example.com)
  for (const [lockedDomain, config] of Object.entries(sites)) {
    if (config.enabled && isDomainMatch(domain, lockedDomain)) {
      return config;
    }
  }
  return null;
}

/**
 * Hard interception of top-level frame navigation
 */
chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  // Only intercept main/top-level frame (frameId 0)
  if (details.frameId !== 0) {
    return;
  }

  const url = details.url;
  // Never intercept extension pages, about:blank, or browser internals
  if (isExtensionUrl(url)) {
    return;
  }

  const domain = normalizeDomain(url);
  if (!domain) {
    return;
  }

  const siteConfig = await findLockedSiteConfig(domain);
  if (!siteConfig || !siteConfig.enabled) {
    return;
  }

  // Check if domain is already unlocked in current session
  const isUnlocked = await sessionService.isDomainUnlocked(domain);
  if (isUnlocked) {
    return;
  }

  // Domain is locked and not unlocked in session: Hard redirect to lock.html
  const lockUrl = chrome.runtime.getURL(
    `lock.html?domain=${encodeURIComponent(siteConfig.domain)}&target=${encodeURIComponent(url)}`
  );

  try {
    await chrome.tabs.update(details.tabId, { url: lockUrl });
  } catch (err) {
    console.error('[SiteLocker Pro] Failed to redirect tab to lock screen:', err);
  }
});

/**
 * Auto-relock alarm handler
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith('relock_')) {
    return;
  }

  const domain = alarm.name.replace('relock_', '');
  console.log(`[SiteLocker Pro] Auto-relocking domain: ${domain}`);

  await sessionService.relockDomain(domain);

  // Redirect any currently open tabs on this newly relocked domain back to lock.html
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id && tab.url && !isExtensionUrl(tab.url)) {
      const tabDomain = normalizeDomain(tab.url);
      if (tabDomain && isDomainMatch(tabDomain, domain)) {
        const lockUrl = chrome.runtime.getURL(
          `lock.html?domain=${encodeURIComponent(domain)}&target=${encodeURIComponent(tab.url)}`
        );
        chrome.tabs.update(tab.id, { url: lockUrl }).catch(() => {});
      }
    }
  }
});

/**
 * Global Panic Lock: Immediately flushes all sessions and redirects all active locked tabs
 */
async function triggerPanicLock(): Promise<number> {
  console.warn('[SiteLocker Pro] PANIC LOCK TRIGGERED. Revoking all active sessions...');
  await sessionService.panicLockAll();

  const sites = await storage.getLockedSites();
  const tabs = await chrome.tabs.query({});
  let affectedTabs = 0;

  for (const tab of tabs) {
    if (tab.id && tab.url && !isExtensionUrl(tab.url)) {
      const tabDomain = normalizeDomain(tab.url);
      if (!tabDomain) continue;

      const isLocked = Object.entries(sites).some(
        ([lockedDomain, config]) => config.enabled && isDomainMatch(tabDomain, lockedDomain)
      );

      if (isLocked) {
        affectedTabs++;
        const lockUrl = chrome.runtime.getURL(
          `lock.html?domain=${encodeURIComponent(tabDomain)}&target=${encodeURIComponent(tab.url)}`
        );
        chrome.tabs.update(tab.id, { url: lockUrl }).catch(() => {});
      }
    }
  }

  return affectedTabs;
}

/**
 * Handle Global Panic Keyboard Shortcut (e.g. Ctrl+Shift+L)
 */
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'panic-lock') {
    const settings = await storage.getSettings();
    if (settings.panicShortcutEnabled) {
      await triggerPanicLock();
    }
  }
});

/**
 * Central Secure Runtime Messaging Router
 */
chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case 'GET_LOCK_STATUS': {
          const domain = message.domain.toLowerCase();
          const siteConfig = await findLockedSiteConfig(domain);
          const isUnlocked = await sessionService.isDomainUnlocked(domain);
          const rateLimit = await rateLimitService.checkLimit(domain);

          const response: RuntimeResponse = {
            success: true,
            data: {
              isLocked: !!siteConfig && !isUnlocked,
              isConfigured: !!siteConfig,
              protectionType: siteConfig?.protectionType,
              credentialType: siteConfig?.credentialType,
              rateLimit,
            },
          };
          sendResponse(response);
          break;
        }

        case 'VERIFY_AND_UNLOCK': {
          const domain = message.domain.toLowerCase();
          const input = message.input;

          // 1. Rate-limiting check
          const rateLimit = await rateLimitService.checkLimit(domain);
          if (rateLimit.isBlocked) {
            sendResponse({
              success: false,
              error: `Too many failed attempts. Entry locked for ${rateLimit.remainingSeconds}s.`,
              data: { rateLimit },
            });
            return;
          }

          // 2. Identify site configuration
          const siteConfig = await findLockedSiteConfig(domain);
          if (!siteConfig) {
            sendResponse({ success: false, error: 'Site is not registered in SiteLocker.' });
            return;
          }

          let isValid = false;

          if (siteConfig.protectionType === 'MASTER_PASSWORD') {
            const masterAuth = await storage.getMasterAuth();
            if (masterAuth.credential) {
              isValid = await verifyCredential(input, masterAuth.credential);
            }
          } else if (siteConfig.protectionType === 'CUSTOM_CREDENTIAL' && siteConfig.credential) {
            isValid = await verifyCredential(input, siteConfig.credential);
          }

          if (isValid) {
            await rateLimitService.resetAttempts(domain);
            const session = await sessionService.unlockDomain(domain);
            sendResponse({ success: true, data: { session } });
          } else {
            const failureStatus = await rateLimitService.recordFailure(domain);
            sendResponse({
              success: false,
              error: failureStatus.isBlocked
                ? `Limit exceeded: Locked out for ${failureStatus.remainingSeconds} seconds.`
                : 'Incorrect password or PIN. Please try again.',
              data: { rateLimit: failureStatus },
            });
          }
          break;
        }

        case 'SETUP_MASTER_PASSWORD': {
          if (!message.password || message.password.length < 4) {
            sendResponse({
              success: false,
              error: 'Master password must be at least 4 characters long.',
            });
            return;
          }

          const hashed = await hashCredential(message.password);
          await storage.setMasterAuth({
            isInitialized: true,
            credential: hashed,
          });
          await sessionService.unlockMasterSession();
          sendResponse({ success: true });
          break;
        }

        case 'VERIFY_MASTER_PASSWORD': {
          const masterAuth = await storage.getMasterAuth();
          if (!masterAuth.isInitialized || !masterAuth.credential) {
            sendResponse({ success: false, error: 'Master password is not set.' });
            return;
          }

          const isValid = await verifyCredential(message.password, masterAuth.credential);
          if (isValid) {
            await sessionService.unlockMasterSession();
            sendResponse({ success: true });
          } else {
            sendResponse({ success: false, error: 'Invalid Master Password.' });
          }
          break;
        }

        case 'GET_POPUP_STATE': {
          const masterAuth = await storage.getMasterAuth();
          const isMasterUnlocked = await sessionService.isMasterUnlocked();
          const allSitesMap = await storage.getLockedSites();
          const settings = await storage.getSettings();

          const activeDomain = normalizeDomain(message.activeDomain);
          let activeSiteConfig: LockedSiteConfig | null = null;
          if (activeDomain) {
            activeSiteConfig = (await findLockedSiteConfig(activeDomain)) || null;
          }

          sendResponse({
            success: true,
            data: {
              isMasterConfigured: masterAuth.isInitialized,
              isMasterUnlocked,
              activeSiteConfig,
              allSites: Object.values(allSitesMap),
              settings,
            },
          });
          break;
        }

        case 'SAVE_SITE_LOCK': {
          const { domain, enabled, protectionType, credentialType, password } = message.config;
          const normalized = normalizeDomain(domain);

          if (!normalized) {
            sendResponse({ success: false, error: 'Invalid domain name.' });
            return;
          }

          let hashedCredential = undefined;
          if (protectionType === 'CUSTOM_CREDENTIAL') {
            if (!password || password.length === 0) {
              sendResponse({
                success: false,
                error: 'Please specify a password or PIN for custom protection.',
              });
              return;
            }
            hashedCredential = await hashCredential(password);
          }

          const existing = await storage.getLockedSite(normalized);
          const now = Date.now();

          const newConfig: LockedSiteConfig = {
            domain: normalized,
            enabled,
            protectionType,
            credentialType,
            credential: hashedCredential || existing?.credential,
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now,
          };

          await storage.saveLockedSite(newConfig);

          // If disabled or changed, clear active session so rules take effect
          await sessionService.relockDomain(normalized);

          sendResponse({ success: true, data: newConfig });
          break;
        }

        case 'REMOVE_SITE_LOCK': {
          const normalized = normalizeDomain(message.domain);
          if (normalized) {
            await storage.removeLockedSite(normalized);
            await sessionService.relockDomain(normalized);
          }
          sendResponse({ success: true });
          break;
        }

        case 'UPDATE_SETTINGS': {
          const updated = await storage.updateSettings(message.settings);
          sendResponse({ success: true, data: updated });
          break;
        }

        case 'PANIC_LOCK_ALL': {
          const affectedTabsCount = await triggerPanicLock();
          sendResponse({ success: true, data: { affectedTabsCount } });
          break;
        }

        default:
          sendResponse({ success: false, error: 'Unknown message action' });
      }
    } catch (err: unknown) {
      console.error('[SiteLocker Pro Background] Error processing message:', err);
      const errorMessage = err instanceof Error ? err.message : 'Internal background service worker error';
      sendResponse({ success: false, error: errorMessage });
    }
  })();

  // Return true to keep message channel open for async response
  return true;
});
