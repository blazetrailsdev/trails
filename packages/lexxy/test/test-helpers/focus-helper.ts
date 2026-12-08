import type { JSHandle, Page } from "playwright";

export function activeElement(page: Page): Promise<JSHandle<Element | null>> {
  return page.evaluateHandle(() => document.activeElement);
}
