/**
 * Normalizes a URL or raw string to a standardized domain name.
 * e.g. "https://www.google.com/search?q=test" -> "google.com"
 * e.g. "sub.example.co.uk:8080" -> "sub.example.co.uk"
 */
export function normalizeDomain(rawUrlOrDomain: string): string | null {
  if (!rawUrlOrDomain || typeof rawUrlOrDomain !== 'string') {
    return null;
  }

  const trimmed = rawUrlOrDomain.trim().toLowerCase();

  // Special Chrome internal or extension pages should not be locked
  if (
    trimmed.startsWith('chrome://') ||
    trimmed.startsWith('chrome-extension://') ||
    trimmed.startsWith('edge://') ||
    trimmed.startsWith('about:') ||
    trimmed.startsWith('view-source:')
  ) {
    return null;
  }

  try {
    // If it lacks a protocol, add a temporary one for URL parser
    const urlString = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
    const parsed = new URL(urlString);

    let hostname = parsed.hostname.toLowerCase();

    // Strip leading "www." for unified domain matching
    if (hostname.startsWith('www.')) {
      hostname = hostname.substring(4);
    }

    return hostname || null;
  } catch {
    return null;
  }
}

/**
 * Checks if a given URL belongs to internal extension pages
 */
export function isExtensionUrl(url: string): boolean {
  if (!url) return false;
  const extensionPrefix = `chrome-extension://${chrome.runtime.id}`;
  return url.startsWith(extensionPrefix);
}

/**
 * Checks if domain A matches domain B (supports exact match or subdomain matching)
 */
export function isDomainMatch(targetDomain: string, lockedDomain: string): boolean {
  if (!targetDomain || !lockedDomain) return false;

  const target = targetDomain.toLowerCase();
  const locked = lockedDomain.toLowerCase();

  if (target === locked) return true;

  // If locked domain is "facebook.com", also match "m.facebook.com", "login.facebook.com"
  if (target.endsWith(`.${locked}`)) {
    return true;
  }

  return false;
}
