import { Open3 } from "@blazetrails/ruby-compat/open3";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { describe, expect, it } from "vitest";

const LIBRARY = new URL("../dist/index.js", import.meta.url).href;

describe("LazyLoadingTest", () => {
  it("loading devise invitable does not load Active Job", { timeout: 60_000 }, async () => {
    const script = `
      await import(${JSON.stringify(LIBRARY)});
      const { constDefined } = await import("@blazetrails/ruby-compat/include");
      const { TopLevel } = await import("@blazetrails/ruby-compat/object");
      if (constDefined(TopLevel, "ActiveJob")) throw new Error("Active Job was loaded");
    `;
    const [, stderr, status] = await Open3.capture3(
      {},
      getProcessAdapter().execPath!(),
      "--input-type=module",
      "-e",
      script,
      { chdir: import.meta.dirname },
    );

    expect(status.isSuccess(), stderr).toBeTruthy();
  });
});
