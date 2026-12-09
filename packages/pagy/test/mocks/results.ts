import type { Arguments } from "../../lib/index.js";

export const sequence = (prefix: string): string[] =>
  Array.from({ length: 1000 }, (_, i) => `${prefix}-${i + 1}`);

export const RESULTS: Readonly<Record<string, string[]>> = Object.freeze({
  a: sequence("a"),
  b: sequence("b"),
});

export const isKey = (query: unknown): query is string =>
  typeof query === "string" && Object.hasOwn(RESULTS, query);

type Chain = Arguments & Record<string, (...args: unknown[]) => Chain>;

export function pagySearch(model: object, ...args: unknown[]): Chain {
  return (model as { pagySearch(...args: unknown[]): Chain }).pagySearch(...args);
}
