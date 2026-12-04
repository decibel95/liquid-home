import { randomInt } from 'node:crypto';
import type { Page } from 'playwright/test';

/**
 * Helpers of the lock and alarm specs (plan D-18, 2.15). A code exists only inside the running test process: it is random per run,
 * never written to a file or a log, and never part of an assertion message (a failing expect would print it). The page only
 * ever answers a boolean about it.
 */
export function randomCode(length = 4): string {
  let out = '';
  for (let i = 0; i < length; i++) out += String(randomInt(0, 10));
  return out;
}

/**
 * Whether `code` appears anywhere in the document: element text, every attribute, every input value, through open shadow
 * roots, plus the dev harness `#log`. Returns a boolean only.
 */
export async function codeInDom(page: Page, code: string): Promise<boolean> {
  return page.evaluate((needle) => {
    const seen = (text: string | null | undefined) => !!text && text.includes(needle);
    const visit = (root: Document | ShadowRoot | Element): boolean => {
      const els = root instanceof Element ? [root, ...Array.from(root.querySelectorAll('*'))] : Array.from(root.querySelectorAll('*'));
      for (const el of els) {
        for (const attr of Array.from(el.attributes)) if (seen(attr.value) || seen(attr.name)) return true;
        for (const node of Array.from(el.childNodes)) if (node.nodeType === Node.TEXT_NODE && seen(node.textContent)) return true;
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) if (seen(el.value)) return true;
        if (el.shadowRoot && visit(el.shadowRoot)) return true;
      }
      return false;
    };
    return visit(document) || seen(document.title);
  }, code);
}

/**
 * A random code of `length` digits that is not found anywhere in the page as it is now (numbers in icon paths, sizes, times and the
 * log would otherwise make a short code match by chance). Call it after the card has rendered and before the code is typed: from
 * then on, a hit in the DOM is a leak of the typed code and nothing else.
 */
export async function freshCode(page: Page, length = 4, not?: string): Promise<string> {
  for (let i = 0; i < 200; i++) {
    const c = randomCode(length);
    if (not !== undefined && (c === not || c.slice(0, 3) === not.slice(0, 3) || c.slice(1) === not.slice(1))) continue;
    if (!(await codeInDom(page, c))) return c;
  }
  throw new Error('no code of this length is absent from the page');
}

/** The text of the dev harness call log. */
export async function logText(page: Page): Promise<string> {
  return page.locator('#log').innerText();
}

/** Lines of the dev harness log that name a service, e.g. `lock.open`. */
export async function logCalls(page: Page, service: string): Promise<string[]> {
  return (await logText(page)).split('\n').filter((l) => l.includes(`${service} {`));
}
