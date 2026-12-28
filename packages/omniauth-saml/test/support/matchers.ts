import type { MockResponse } from "@blazetrails/rack";
import { expect } from "vitest";

declare module "vitest" {
  // eslint-disable-next-line unused-imports/no-unused-vars
  interface Matchers<R, T> {
    toFailWith(message: string): R;
  }
}

expect.extend({
  toFailWith(actual: MockResponse, message: string) {
    const pass =
      actual.isRedirect && new RegExp(`\\?.*message=${message}`).test(actual.location ?? "");
    return { pass, message: () => `expected ${actual.location} to fail with ${message}` };
  },
});
