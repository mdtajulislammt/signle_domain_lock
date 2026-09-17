import type {
  CredentialType,
  ExtensionSettings,
  LockedSiteConfig,
  PopupStateData,
  RuntimeResponse,
  SiteProtectionType,
} from '../types/messages.types';
import { $, queryOptional, setVisible, triggerShake } from '../utils/dom';
import { normalizeDomain } from '../utils/url';

let activeDomain: string | null = null;
let currentPopupState: PopupStateData | null = null;

// Views
const viewSetup = $<HTMLElement>('#view-setup');
const viewAuth = $<HTMLElement>('#view-auth');
const viewDashboard = $<HTMLElement>('#view-dashboard');

// Setup View Elements
const setupForm = $<HTMLFormElement>('#setup-form');
const setupPassword = $<HTMLInputElement>('#setup-password');
const setupConfirm = $<HTMLInputElement>('#setup-confirm');
const setupError = $<HTMLElement>('#setup-error');

// Auth View Elements
const authForm = $<HTMLFormElement>('#auth-form');
const authPassword = $<HTMLInputElement>('#auth-password');
const authError = $<HTMLElement>('#auth-error');

// Dashboard Elements
const panicLockBtn = $<HTMLButtonElement>('#panic-lock-btn');
const settingsToggleBtn = $<HTMLButtonElement>('#settings-toggle-btn');
const settingsPanel = $<HTMLElement>('#settings-panel');
const closeSettingsBtn = $<HTMLButtonElement>('#close-settings-btn');
const lockExtensionBtn = $<HTMLButtonElement>('#lock-extension-btn');
const timeoutSelect = $<HTMLSelectElement>('#timeout-select');
const toastMessage = $<HTMLElement>('#toast-message');
const toastText = $<HTMLElement>('#toast-text');

// Active Site Card Elements
const activeDomainName = $<HTMLElement>('#active-domain-name');
const siteLockToggle = $<HTMLInputElement>('#site-lock-toggle');
const siteConfigDrawer = $<HTMLElement>('#site-config-drawer');
const customSecretSection = $<HTMLElement>('#custom-secret-section');
const customSecretInput = $<HTMLInputElement>('#custom-secret-input');
const saveSiteConfigBtn = $<HTMLButtonElement>('#save-site-config-btn');

// Protected Sites List Elements
const protectedCountBadge = $<HTMLElement>('#protected-count-badge');
const protectedSitesList = $<HTMLElement>('#protected-sites-list');
const emptySitesState = $<HTMLElement>('#empty-sites-state');

/**
 * Switch top-level view
 */
function switchView(view: 'setup' | 'auth' | 'dashboard'): void {
  setVisible(viewSetup, view === 'setup');
  setVisible(viewAuth, view === 'auth');
  setVisible(viewDashboard, view === 'dashboard');
}

/**
 * Display toast notification
 */
function showToast(message: string): void {
  toastText.textContent = message;
  setVisible(toastMessage, true);
  setTimeout(() => {
    setVisible(toastMessage, false);
  }, 2500);
}

/**
 * Initializes the popup
 */
async function init(): Promise<void> {
  // 1. Detect active tab domain
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url) {
      activeDomain = normalizeDomain(tab.url);
    }
  } catch (err) {
    console.error('[SiteLocker Popup] Tab query error:', err);
  }

  await refreshState();
}

/**
 * Fetches state from background worker and updates UI
 */
async function refreshState(): Promise<void> {
  try {
    const res: RuntimeResponse<PopupStateData> = await chrome.runtime.sendMessage({
      type: 'GET_POPUP_STATE',
      activeDomain: activeDomain || '',
    });

    if (res.success && res.data) {
      currentPopupState = res.data;

      if (!currentPopupState.isMasterConfigured) {
        switchView('setup');
      } else if (!currentPopupState.isMasterUnlocked) {
        switchView('auth');
        authPassword.focus();
      } else {
        switchView('dashboard');
        renderDashboard(currentPopupState);
      }
    }
  } catch (err) {
    console.error('[SiteLocker Popup] State refresh failed:', err);
  }
}

/**
 * Renders the dashboard with the fetched state
 */
function renderDashboard(state: PopupStateData): void {
  // Update Active Website Card
  if (activeDomain) {
    activeDomainName.textContent = activeDomain;
    siteLockToggle.disabled = false;

    const isLocked = !!state.activeSiteConfig?.enabled;
    siteLockToggle.checked = isLocked;
    setVisible(siteConfigDrawer, isLocked);

    if (state.activeSiteConfig) {
      const pRadio = queryOptional<HTMLInputElement>(
        `input[name="protection-type"][value="${state.activeSiteConfig.protectionType}"]`
      );
      if (pRadio) pRadio.checked = true;

      const cRadio = queryOptional<HTMLInputElement>(
        `input[name="credential-type"][value="${state.activeSiteConfig.credentialType}"]`
      );
      if (cRadio) cRadio.checked = true;

      setVisible(customSecretSection, state.activeSiteConfig.protectionType === 'CUSTOM_CREDENTIAL');
    }
  } else {
    activeDomainName.textContent = 'Special or Browser Page (Cannot Lock)';
    siteLockToggle.disabled = true;
    siteLockToggle.checked = false;
    setVisible(siteConfigDrawer, false);
  }

  // Render settings
  if (state.settings) {
    timeoutSelect.value = String(state.settings.defaultTimeoutMinutes);
  }

  // Render Protected Sites List
  renderSitesList(state.allSites);
}

/**
 * Renders the list of locked domains
 */
function renderSitesList(sites: LockedSiteConfig[]): void {
  const activeSites = sites.filter((s) => s.enabled);
  protectedCountBadge.textContent = String(activeSites.length);

  if (activeSites.length === 0) {
    setVisible(emptySitesState, true);
    protectedSitesList.innerHTML = '';
    return;
  }

  setVisible(emptySitesState, false);
  protectedSitesList.innerHTML = '';

  activeSites.forEach((site) => {
    const item = document.createElement('div');
    item.className =
      'p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 flex items-center justify-between hover:border-slate-700 transition-colors text-xs';

    const left = document.createElement('div');
    left.className = 'flex items-center space-x-2 min-w-0';

    const icon = document.createElement('div');
    icon.className = 'p-1 rounded bg-emerald-500/10 text-emerald-400';
    icon.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>`;

    const domainInfo = document.createElement('div');
    domainInfo.className = 'min-w-0';

    const nameSpan = document.createElement('div');
    nameSpan.className = 'font-mono font-medium text-slate-200 truncate max-w-[170px]';
    nameSpan.textContent = site.domain;

    const badge = document.createElement('span');
    badge.className = 'text-[9px] px-1.5 py-0.2 rounded font-sans ';
    if (site.protectionType === 'MASTER_PASSWORD') {
      badge.className += 'bg-amber-950/60 text-amber-300 border border-amber-800/40';
      badge.textContent = 'Master Password';
    } else {
      badge.className += 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40';
      badge.textContent = site.credentialType === 'PIN' ? 'PIN' : 'Custom Pass';
    }

    domainInfo.appendChild(nameSpan);
    domainInfo.appendChild(badge);
    left.appendChild(icon);
    left.appendChild(domainInfo);

    // Delete / Unlock Action Button
    const deleteBtn = document.createElement('button');
    deleteBtn.className =
      'p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer';
    deleteBtn.title = 'Remove protection';
    deleteBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>`;

    deleteBtn.addEventListener('click', async () => {
      await chrome.runtime.sendMessage({
        type: 'REMOVE_SITE_LOCK',
        domain: site.domain,
      });
      showToast(`Removed protection from ${site.domain}`);
      await refreshState();
    });

    item.appendChild(left);
    item.appendChild(deleteBtn);
    protectedSitesList.appendChild(item);
  });
}

/* ------------------- Event Handlers ------------------- */

// Setup Form Submission
setupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  setVisible(setupError, false);

  const pass = setupPassword.value;
  const conf = setupConfirm.value;

  if (pass !== conf) {
    setupError.textContent = 'Passwords do not match.';
    setVisible(setupError, true);
    triggerShake(setupForm);
    return;
  }

  if (pass.length < 4) {
    setupError.textContent = 'Password must be at least 4 characters.';
    setVisible(setupError, true);
    triggerShake(setupForm);
    return;
  }

  const res: RuntimeResponse = await chrome.runtime.sendMessage({
    type: 'SETUP_MASTER_PASSWORD',
    password: pass,
  });

  if (res.success) {
    await refreshState();
  } else {
    setupError.textContent = res.error || 'Failed to initialize master password.';
    setVisible(setupError, true);
  }
});

// Master Password Unlock Form Submission
authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  setVisible(authError, false);

  const pass = authPassword.value;
  const res: RuntimeResponse = await chrome.runtime.sendMessage({
    type: 'VERIFY_MASTER_PASSWORD',
    password: pass,
  });

  if (res.success) {
    authPassword.value = '';
    await refreshState();
  } else {
    authError.textContent = res.error || 'Incorrect master password.';
    setVisible(authError, true);
    triggerShake(authForm);
    authPassword.select();
  }
});

// Site Lock Toggle Switch Change
siteLockToggle.addEventListener('change', async () => {
  if (!activeDomain) return;

  if (siteLockToggle.checked) {
    setVisible(siteConfigDrawer, true);
  } else {
    setVisible(siteConfigDrawer, false);
    await chrome.runtime.sendMessage({
      type: 'REMOVE_SITE_LOCK',
      domain: activeDomain,
    });
    showToast(`Removed protection from ${activeDomain}`);
    await refreshState();
  }
});

// Protection Type Radio Change
document.querySelectorAll('input[name="protection-type"]').forEach((el) => {
  el.addEventListener('change', (e) => {
    const val = (e.target as HTMLInputElement).value;
    setVisible(customSecretSection, val === 'CUSTOM_CREDENTIAL');
  });
});

// Save Site Protection Button Click
saveSiteConfigBtn.addEventListener('click', async () => {
  if (!activeDomain) return;

  const protRadio = queryOptional<HTMLInputElement>('input[name="protection-type"]:checked');
  const credRadio = queryOptional<HTMLInputElement>('input[name="credential-type"]:checked');

  const protectionType = (protRadio?.value || 'MASTER_PASSWORD') as SiteProtectionType;
  const credentialType = (credRadio?.value || 'PASSWORD') as CredentialType;
  const password = customSecretInput.value.trim();

  if (protectionType === 'CUSTOM_CREDENTIAL' && !password) {
    showToast('Please enter a custom password or PIN.');
    customSecretInput.focus();
    return;
  }

  const res: RuntimeResponse = await chrome.runtime.sendMessage({
    type: 'SAVE_SITE_LOCK',
    config: {
      domain: activeDomain,
      enabled: true,
      protectionType,
      credentialType,
      password: protectionType === 'CUSTOM_CREDENTIAL' ? password : undefined,
    },
  });

  if (res.success) {
    customSecretInput.value = '';
    showToast(`${activeDomain} is now locked!`);
    await refreshState();
  } else {
    showToast(res.error || 'Failed to save site lock.');
  }
});

// Panic Lock Button
panicLockBtn.addEventListener('click', async () => {
  const res: RuntimeResponse<{ affectedTabsCount: number }> = await chrome.runtime.sendMessage({
    type: 'PANIC_LOCK_ALL',
  });

  if (res.success) {
    showToast(`Panic Lock: All active sessions revoked!`);
    await refreshState();
  }
});

// Settings Toggle
settingsToggleBtn.addEventListener('click', () => {
  setVisible(settingsPanel, !settingsPanel.classList.contains('hidden') ? false : true);
});

closeSettingsBtn.addEventListener('click', () => {
  setVisible(settingsPanel, false);
});

// Timeout Select Change
timeoutSelect.addEventListener('change', async () => {
  const val = parseInt(timeoutSelect.value, 10);
  await chrome.runtime.sendMessage({
    type: 'UPDATE_SETTINGS',
    settings: { defaultTimeoutMinutes: val } as Partial<ExtensionSettings>,
  });
  showToast('Inactivity timeout updated');
});

// Lock Extension Button
lockExtensionBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({
    type: 'PANIC_LOCK_ALL',
  });
  switchView('auth');
  authPassword.focus();
});

// Start initialization
init();
