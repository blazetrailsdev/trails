import { expect } from "vitest";

export async function assertRaises<E extends Error>(
  klass: abstract new (...args: never) => E,
  block: () => unknown,
): Promise<E> {
  let error: unknown = null;
  try {
    await block();
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(klass);
  return error as E;
}
