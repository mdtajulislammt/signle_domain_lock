/**
 * Safe query selector with automatic typing
 */
export function $<T extends Element>(selector: string, parent: Document | Element = document): T {
  const el = parent.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Element with selector "${selector}" not found`);
  }
  return el;
}

/**
 * Safe query selector for optional elements
 */
export function queryOptional<T extends Element>(
  selector: string,
  parent: Document | Element = document
): T | null {
  return parent.querySelector<T>(selector);
}

/**
 * Toggle element visibility using Tailwind CSS hidden class
 */
export function setVisible(element: Element | null, visible: boolean): void {
  if (!element) return;
  if (visible) {
    element.classList.remove('hidden');
  } else {
    element.classList.add('hidden');
  }
}

/**
 * Triggers a shake animation on an element for visual error feedback
 */
export function triggerShake(element: HTMLElement): void {
  element.classList.remove('animate-shake');
  // Trigger reflow to restart CSS animation
  void element.offsetWidth;
  element.classList.add('animate-shake');
}
