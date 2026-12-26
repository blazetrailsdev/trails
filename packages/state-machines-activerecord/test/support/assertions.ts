import { expect } from "vitest";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";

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

export async function assertThrows(tag: string, block: () => unknown): Promise<void> {
  const completed = Symbol("completed");
  const result = await kernelCatch(tag, async () => {
    await block();
    return completed;
  });
  expect(result, `Expected ${tag} to have been thrown`).not.toBe(completed);
}

export function raise(error: Error): never {
  throw error;
}
