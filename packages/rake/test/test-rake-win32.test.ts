import { describe, expect, it } from "vitest";
import { RuntimeError, excSetBacktrace } from "@blazetrails/ruby-compat";
import { Application } from "../lib/application.js";
import { captureOutput } from "./support/application.js";

describe("TestRakeWin32", () => {
  it("win32 backtrace with different case", async () => {
    const ex = new RuntimeError("test exception");

    excSetBacktrace(ex, ["abc", "rakefile"]);

    const rake = new Application();
    rake.options.trace = true;
    rake.rakefile = "Rakefile";

    const [, err] = await captureOutput(() => {
      rake.setDefaultOptions();

      rake.displayErrorMessage(ex);
    });

    expect(err).toMatch(/rakefile/);
  });
});
