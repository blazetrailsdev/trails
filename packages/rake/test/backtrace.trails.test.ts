import { describe, expect, it } from "vitest";
import { Backtrace } from "../lib/backtrace.js";
import { useApplicationTestCase } from "./support/application.js";

describe("Backtrace.collapse", () => {
  useApplicationTestCase();
  it("suppresses async frames and ruby-compat frames", () => {
    const paths = [
      `${Backtrace.SUPPRESSED_PATHS.at(-2)}/dist/application.js:92:in unknown method`,
      `${Backtrace.SUPPRESSED_PATHS.at(-1)}/dist/hash.js:19:in \`blk'`,
    ];
    expect(Backtrace.collapse(paths)).toEqual([]);
  });
});
