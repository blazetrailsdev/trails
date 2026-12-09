import { expect } from "vitest";

function normalize(urlStr: string): string {
  const at = urlStr.indexOf("?");
  if (at < 0) return urlStr;
  const hash = urlStr.indexOf("#", at);
  const query = urlStr.slice(at + 1, hash < 0 ? undefined : hash);
  const sorted = [...new URLSearchParams(query).entries()].sort(([a, av], [b, bv]) =>
    a === b ? (av < bv ? -1 : av > bv ? 1 : 0) : a < b ? -1 : 1,
  );
  return `${urlStr.slice(0, at)}?${new URLSearchParams(sorted).toString()}${hash < 0 ? "" : urlStr.slice(hash)}`;
}

export function assertUrlEqual(expected: string, actual: string): void {
  expect(normalize(actual)).toBe(normalize(expected));
}
