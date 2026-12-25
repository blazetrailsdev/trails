import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { describe, expect, it } from "vitest";

import { COPY, parserDrift } from "./trailmap-parsers.js";
import { ROOT } from "./workspace.js";

const copied = (url: string) =>
  getFs().readFile(`${ROOT}/${COPY}/${url.split("/").at(-1)}`, "utf-8");

describe("parserDrift", () => {
  it("reports nothing while trailmap's main holds the copied files", async () => {
    expect((await parserDrift(copied)).moved).toEqual([]);
  });

  it("names a file that changed on main or is gone from it, or why main could not be read", async () => {
    const drift = await parserDrift(async (url) => {
      if (url.endsWith("/parse-api-compare.ts")) return `${await copied(url)}// changed\n`;
      return url.endsWith("/extract-step-logs.ts") ? null : copied(url);
    });
    expect(drift.moved).toEqual(["extract-step-logs.ts", "parse-api-compare.ts"]);
    const unread = await parserDrift(() => Promise.reject(new Error("HTTP 503")));
    expect(unread.moved).toEqual(new Error("HTTP 503"));
  });
});
