import { expect } from "vitest";
import { Nokogiri } from "@blazetrails/nokogiri";

export function assertEqualHtml(expected: string, actual: string): void {
  expect(normalizeHtml(actual)).toBe(normalizeHtml(expected));
}

export function normalizeHtml(html: string): string {
  return String(Nokogiri.HTML5.fragment(html).toHtml()).trim();
}
