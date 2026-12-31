import { expect } from "vitest";
import { Nokogiri } from "@blazetrails/nokogiri";

type Page = ReturnType<typeof Nokogiri.HTML5.fragment>;

export function string(html: unknown): Page {
  return Nokogiri.HTML5.fragment(String(html));
}

export function assertCss(page: Page, selector: string, { text = "" }: { text?: string } = {}) {
  const found = [...page.css(selector)] as { text(): string }[];
  expect(
    found.some((node) => node.text().includes(text)),
    `expected to find css ${selector} with text "${text}" in ${String(page)}`,
  ).toBe(true);
}

export function assertButton(page: Page, value: string): void {
  assertCss(page, `input[type='submit'][value='${value}']`);
}
