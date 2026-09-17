# SiteLocker Pro 🛡️
> Production-ready, privacy-first Google Chrome Extension (Manifest V3) to protect individual domains and websites with separate passwords or PINs.

---

## 🔒 Security Architecture Highlights

1. **Hardware-Accelerated Web Crypto (`PBKDF2-SHA256`)**:
   - Uses `crypto.subtle.deriveBits` with **100,000 PBKDF2 iterations** and 16-byte cryptographically secure random salts.
   - **Zero Plaintext Storage**: Plaintext passwords and PINs are never stored or logged in memory or storage. Only `{ salt, hash, iterations, algorithm }` is persisted in `chrome.storage.local`.
   - **Timing Side-Channel Protection**: Implements `timingSafeEqual` constant-time comparison to prevent timing analysis during credential verification.

2. **Bypass Prevention via Hard Redirection**:
   - Does **NOT** rely on flimsy content script DOM overlays (which can be bypassed by opening DevTools and deleting the node).
   - Intercepts top-level navigation at the browser network layer using `chrome.webNavigation.onBeforeNavigate` (`frameId === 0`) and immediately redirects unauthorized tabs to `lock.html`.

3. **Resilient MV3 Session Management**:
   - In Chrome Manifest V3, background service workers terminate after ~30 seconds of inactivity.
   - Active unlocked domain sessions are maintained using `chrome.storage.session` with `setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })`. This protects session tokens from being accessible to injected scripts on websites while surviving service worker dormancy until browser exit or inactivity timeout.

4. **Brute-Force Rate Limiting**:
   - Tracks consecutive failed attempts per domain.
   - Automatically locks authentication entry for **30 seconds** after 5 consecutive failures, with a live countdown display on the lock screen.

5. **Auto-Relock Alarms & Emergency Panic Shortcut**:
   - Relocks sessions after a user-configured inactivity timeout (e.g., 5 min, 15 min, 30 min, 1 hour) using `chrome.alarms`.
   - Global Panic Shortcut (**`Ctrl+Shift+L`** / **`Command+Shift+L`**): Instantly revokes all active unlocked sessions and redirects any open locked tabs back to `lock.html`.

6. **Master Password Protection**:
   - Extension settings and domain management in the popup require Master Password authentication.

---

## 📁 Project Directory Structure

```
site-locker-pro/
├── dist/                          # Production build ready for Chrome (Load Unpacked)
│   ├── assets/                    # Bundled styles and JS modules
│   ├── icons/                     # Generated extension icons
│   ├── background.js              # Compiled MV3 Service Worker (ES module)
│   ├── lock.html                  # Full-page distraction-free Lock UI
│   ├── manifest.json              # Manifest V3 configuration
│   └── popup.html                 # Action Popup UI
├── public/
│   └── icons/                     # Source icon assets
├── src/
│   ├── background/
│   │   └── index.ts               # Hard navigation interceptor, alarm scheduler, panic lock
│   ├── crypto/
│   │   └── crypto.ts              # Web Crypto PBKDF2-SHA256 & timing-safe equality
│   ├── lock/
│   │   ├── index.ts               # Lock screen logic, cooldown timer, redirect handler
│   │   └── lock.css               # Cyber-styled dark theme Tailwind CSS
│   ├── popup/
│   │   ├── index.ts               # Master auth gate, domain locker toggle, list manager
│   │   └── popup.css              # Action popup styling
│   ├── services/
│   │   ├── domain.service.ts      # Domain normalization & wildcard matching
│   │   ├── rate-limit.service.ts  # 5-attempt limit & 30s lockout cooldown
│   │   ├── session.service.ts     # In-memory trusted session & auto-relock
│   │   └── storage.service.ts     # chrome.storage.local & chrome.storage.session wrapper
│   ├── types/
│   │   ├── crypto.types.ts
│   │   ├── messages.types.ts
│   │   └── storage.types.ts
│   └── utils/
│       ├── dom.ts                 # Type-safe DOM selectors & animation helpers
│       └── url.ts                 # Domain parser & extension URL filter
├── tests/
│   └── security.test.ts           # Automated tests for PBKDF2 crypto and URL normalizer
├── package.json
├── tsconfig.json
├── tailwind.config.js
├── postcss.config.js
└── vite.config.ts
```

---

## 🚀 Installation & Loading into Chrome

1. **Build the Extension**:
   ```bash
   npm run build
   ```
2. **Open Chrome Extensions Manager**:
   - Navigate to `chrome://extensions/` in Google Chrome.
   - Enable **Developer mode** via the toggle switch in the top right corner.
3. **Load Unpacked**:
   - Click the **Load unpacked** button.
   - Select the `dist/` directory inside this project:
     `/home/mdtajulislam/Projects/browser secure extension/dist`
4. **SiteLocker Pro is ready!**
   - Click the extension icon in your Chrome toolbar to set your Master Password.

---

## 🧪 Testing & Verification

Run the automated crypto and domain normalization test suite:
```bash
npm test
```

Run TypeScript strict type checking:
```bash
npm run type-check
```

Continuous development build with file watcher:
```bash
npm run dev
```
# signle_domain_lock
