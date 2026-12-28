import { expect } from "vitest";

export function raised(klass: abstract new (...args: never[]) => Error, message: RegExp): Error {
  return expect.objectContaining({
    constructor: klass,
    message: expect.stringMatching(message),
  }) as Error;
}
