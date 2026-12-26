import { expect } from "vitest";
import { Base } from "@blazetrails/state-machines-diagram/diagrams/base";

export function assertRoundTrip(diagram: Base): Base {
  const loaded = Base.fromJson(diagram.toJSON());

  expect(loaded.equals(diagram)).toBe(true);
  expect(loaded.checksum()).toBe(diagram.checksum());
  return loaded;
}

export function assertError(
  type: abstract new (...args: never) => Error,
  pattern: RegExp,
  block: () => unknown,
): void {
  let error: unknown = null;
  try {
    block();
  } catch (e) {
    error = e;
  }

  expect(error).toBeInstanceOf(type);
  expect((error as Error).message).toMatch(pattern);
}
