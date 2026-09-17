import type { LockStatusData, RuntimeResponse } from '../types/messages.types';
import { $, setVisible, triggerShake } from '../utils/dom';

let cooldownInterval: number | null = null;
let currentRemainingSeconds = 0;

// Parse target URL and Domain from query string
const params = new URLSearchParams(window.location.search);
const targetUrl = params.get('target') || '';
const domain = params.get('domain') || '';

// DOM Elements
const cardElement = $<HTMLElement>('main');
const domainText = $<HTMLElement>('#locked-domain-text');
const credentialInput = $<HTMLInputElement>('#credential-input');
const credentialLabel = $<HTMLElement>('#credential-label');
const protectionBadge = $<HTMLElement>('#protection-type-badge');
const unlockForm = $<HTMLFormElement>('#unlock-form');
const unlockSubmitBtn = $<HTMLButtonElement>('#unlock-submit-btn');
const togglePasswordBtn = $<HTMLButtonElement>('#toggle-password-btn');
const rateLimitBanner = $<HTMLElement>('#rate-limit-banner');
const cooldownTimerSpan = $<HTMLElement>('#cooldown-timer');
const errorMessage = $<HTMLElement>('#error-message');
const errorText = $<HTMLElement>('#error-text');
const btnText = $<HTMLElement>('#btn-text');
const btnIcon = $<HTMLElement>('#btn-icon');
const spinnerIcon = $<HTMLElement>('#spinner-icon');
const shieldSvg = $<SVGElement>('#shield-svg');
const shieldContainer = $<HTMLElement>('#shield-icon-container');

/**
 * Initializes the Lock Screen page
 */
async function init(): Promise<void> {
  if (!domain) {
    domainText.textContent = 'Unknown Domain';
    showError('Missing domain context. Cannot verify security.');
    return;
  }

  domainText.textContent = domain;
  document.title = `SiteLocker Pro - Lock for ${domain}`;

  // Request status from background worker
  try {
    const res: RuntimeResponse<LockStatusData> = await chrome.runtime.sendMessage({
      type: 'GET_LOCK_STATUS',
      domain,
    });

    if (res.success && res.data) {
      const data = res.data;

      // Adjust input field based on credential type
      if (data.credentialType === 'PIN') {
        credentialLabel.textContent = 'Enter PIN';
        credentialInput.placeholder = '••••';
        credentialInput.setAttribute('inputmode', 'numeric');
        credentialInput.setAttribute('pattern', '[0-9]*');
      } else {
        credentialLabel.textContent = 'Enter Password';
        credentialInput.placeholder = '••••••••••••';
      }

      if (data.protectionType === 'MASTER_PASSWORD') {
        protectionBadge.textContent = 'Master Password';
        protectionBadge.className = 'text-[10px] text-amber-300 bg-amber-950/60 border border-amber-800/40 px-2 py-0.5 rounded';
      } else {
        protectionBadge.textContent = 'Domain Specific';
        protectionBadge.className = 'text-[10px] text-emerald-300 bg-emerald-950/60 border border-emerald-800/40 px-2 py-0.5 rounded';
      }

      // Check if blocked by rate-limiting
      if (data.rateLimit?.isBlocked) {
        startCooldown(data.rateLimit.remainingSeconds);
      }
    }
  } catch (err) {
    console.error('[SiteLocker Lock Screen] Failed to fetch lock status:', err);
    showError('Unable to connect to SiteLocker service worker.');
  }

  // Auto-focus input
  credentialInput.focus();
}

/**
 * Starts brute-force cooldown countdown timer
 */
function startCooldown(seconds: number): void {
  currentRemainingSeconds = seconds;
  setVisible(rateLimitBanner, true);
  credentialInput.disabled = true;
  unlockSubmitBtn.disabled = true;

  if (cooldownInterval !== null) {
    clearInterval(cooldownInterval);
  }

  cooldownTimerSpan.textContent = String(currentRemainingSeconds);

  cooldownInterval = window.setInterval(() => {
    currentRemainingSeconds--;
    if (currentRemainingSeconds <= 0) {
      if (cooldownInterval !== null) {
        clearInterval(cooldownInterval);
        cooldownInterval = null;
      }
      setVisible(rateLimitBanner, false);
      credentialInput.disabled = false;
      unlockSubmitBtn.disabled = false;
      credentialInput.focus();
    } else {
      cooldownTimerSpan.textContent = String(currentRemainingSeconds);
    }
  }, 1000);
}

/**
 * Displays error alert
 */
function showError(msg: string): void {
  errorText.textContent = msg;
  setVisible(errorMessage, true);
  triggerShake(cardElement);
}

/**
 * Clears error alert
 */
function clearError(): void {
  setVisible(errorMessage, false);
}

/**
 * Handle password toggle
 */
togglePasswordBtn.addEventListener('click', () => {
  const currentType = credentialInput.getAttribute('type');
  if (currentType === 'password') {
    credentialInput.setAttribute('type', 'text');
  } else {
    credentialInput.setAttribute('type', 'password');
  }
});

/**
 * Handle form submission
 */
unlockForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();

  const inputSecret = credentialInput.value.trim();
  if (!inputSecret) {
    showError('Please enter your credential.');
    credentialInput.focus();
    return;
  }

  // Set loading state
  btnText.textContent = 'Verifying...';
  setVisible(btnIcon, false);
  setVisible(spinnerIcon, true);
  unlockSubmitBtn.disabled = true;
  credentialInput.disabled = true;

  try {
    const response: RuntimeResponse = await chrome.runtime.sendMessage({
      type: 'VERIFY_AND_UNLOCK',
      domain,
      input: inputSecret,
    });

    if (response.success) {
      // Success visual transition
      btnText.textContent = 'Access Granted!';
      setVisible(spinnerIcon, false);
      unlockSubmitBtn.className =
        'w-full mt-2 py-3 px-4 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/40 flex items-center justify-center space-x-2';

      // Transform icon to open lock
      shieldSvg.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />`;
      shieldContainer.className =
        'relative mb-6 transform scale-110 transition-transform duration-300';

      // Redirect back to target URL
      setTimeout(() => {
        const dest = targetUrl || `https://${domain}`;
        window.location.replace(dest);
      }, 350);
    } else {
      // Revert loading state
      btnText.textContent = 'Unlock Site';
      setVisible(spinnerIcon, false);
      setVisible(btnIcon, true);
      unlockSubmitBtn.disabled = false;
      credentialInput.disabled = false;

      showError(response.error || 'Incorrect password or PIN.');

      // Check if rate limited
      const rateLimit = (response.data as { rateLimit?: { isBlocked: boolean; remainingSeconds: number } })?.rateLimit;
      if (rateLimit?.isBlocked) {
        startCooldown(rateLimit.remainingSeconds);
      } else {
        credentialInput.select();
      }
    }
  } catch (err) {
    console.error('[SiteLocker Lock Screen] Error verifying credential:', err);
    btnText.textContent = 'Unlock Site';
    setVisible(spinnerIcon, false);
    setVisible(btnIcon, true);
    unlockSubmitBtn.disabled = false;
    credentialInput.disabled = false;
    showError('Verification error. Please retry.');
  }
});

// Run initialization
init();
