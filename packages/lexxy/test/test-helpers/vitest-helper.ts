import { expect } from "vitest";
import type { Locator, Page } from "playwright";
import type { Nokogiri } from "@blazetrails/nokogiri";
import { regexpEscape } from "@blazetrails/ruby-compat";

type Simple = ReturnType<typeof Nokogiri.HTML5.fragment>;
type Scope = Page | Locator | Simple;

export const DEFAULT_MAX_WAIT_TIME = 10;

export interface SelectorOptions {
  text?: string;
  count?: number;
  wait?: number;
}

function all(scope: Page | Locator, selector: string, { text }: SelectorOptions): Locator {
  return scope
    .locator(selector, text == null ? {} : { hasText: new RegExp(regexpEscape(text)) })
    .filter({ visible: true });
}

function count(scope: Scope, selector: string, options: SelectorOptions): number | Promise<number> {
  if (!("css" in scope)) return all(scope, selector, options).count();
  const { text } = options;
  return scope
    .css(selector)
    .toA()
    .filter((node) => text == null || node.text().includes(text)).length;
}

export async function assertSelector(
  scope: Scope,
  selector: string,
  options: SelectorOptions = {},
): Promise<void> {
  const { wait = DEFAULT_MAX_WAIT_TIME } = options;
  const timeout = "css" in scope ? 0 : Math.max(wait, DEFAULT_MAX_WAIT_TIME) * 1000;
  if (options.count == null) {
    await expect.poll(() => count(scope, selector, options), { timeout }).toBeGreaterThan(0);
  } else {
    await expect.poll(() => count(scope, selector, options), { timeout }).toBe(options.count);
  }
}

export async function assertNoSelector(
  scope: Scope,
  selector: string,
  options: SelectorOptions = {},
): Promise<void> {
  const { wait = DEFAULT_MAX_WAIT_TIME } = options;
  const timeout = "css" in scope ? 0 : Math.max(wait, DEFAULT_MAX_WAIT_TIME) * 1000;
  await expect.poll(() => count(scope, selector, options), { timeout }).toBe(0);
}

export const assertCss = assertSelector;
export const assertNoCss = assertNoSelector;

export async function assertText(scope: Scope, text: string): Promise<void> {
  if ("css" in scope) {
    expect(scope.text()).toContain(text);
    return;
  }
  const node = ("goto" in scope ? scope.locator("body") : scope).filter({ visible: true });
  await expect
    .poll(async () => ((await node.count()) > 0 ? node.first().innerText() : ""), {
      timeout: DEFAULT_MAX_WAIT_TIME * 1000,
    })
    .toContain(text);
}

export async function assertButton(page: Page, locator: string): Promise<void> {
  await expect
    .poll(() => page.getByRole("button", { name: locator }).count(), {
      timeout: DEFAULT_MAX_WAIT_TIME * 1000,
    })
    .toBeGreaterThan(0);
}

export async function assertNoButton(page: Page, locator: string): Promise<void> {
  await expect
    .poll(() => page.getByRole("button", { name: locator }).count(), {
      timeout: DEFAULT_MAX_WAIT_TIME * 1000,
    })
    .toBe(0);
}
