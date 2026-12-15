import { describe, it, expect } from "vitest";
import { Multibyte } from "../lib/multibyte.js";
import { deprecator } from "../lib/deprecator.js";
import { assertDeprecated } from "../lib/testing/deprecation.js";
import type { Chars } from "../lib/multibyte/chars.js";
import { deprecator } from "../lib/deprecator.js";
import { assertDeprecated } from "../lib/testing/deprecation.js";
import { mbChars } from "../lib/core-ext/string/multibyte.js";

describe("MultibyteProxyText", () => {
  class AsciiOnlyEncoder {
    readonly wrappedString: string;

    constructor(string: string) {
      // eslint-disable-next-line no-control-regex -- multibyte_proxy_test.rb:11
      this.wrappedString = string.replace(/[^\u0000-\u007F]/gu, "?");
    }

    toString(): string {
      return this.wrappedString;
    }
  }

  function withCustomEncoder(encoder: unknown, block: () => void): void {
    const originalProxyClass = Multibyte.proxyClass();

    try {
      Multibyte.setProxyClass(encoder as typeof Chars);

      block();
    } finally {
      Multibyte.setProxyClass(originalProxyClass);
    }
  }

  it("custom multibyte encoder", async () => {
    await assertDeprecated(deprecator(), () => {
      withCustomEncoder(AsciiOnlyEncoder, () => {
        expect(mbChars("søme string 123").toString()).toEqual("s?me string 123");
      });

      expect(mbChars("søme string 123").toString()).toEqual("søme string 123");
    });
  });
});
