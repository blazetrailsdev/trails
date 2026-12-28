import { describe, expect, it } from "vitest";
import { CommandLine } from "@blazetrails/ember-cli-trails/terrapin/command-line";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";

describe.runIf(getProcessAdapter().platform() !== "win32")("Terrapin::CommandLine#command", () => {
  it("quotes each interpolated value for the shell", () => {
    const line = new CommandLine("ember", "build --env :env --path :{path}");

    expect(line.command({ env: "a'; rm -rf /", path: "$(id)" })).toBe(
      "ember build --env 'a'\\''; rm -rf /' --path '$(id)'",
    );
  });

  it("quotes each value of an array, and an empty string", () => {
    expect(
      new CommandLine("tee", ":files :empty").command({ files: ["a", "b c"], empty: "" }),
    ).toBe("tee 'a' 'b c' ''");
  });

  it("leaves a key with no value in place", () => {
    expect(new CommandLine("ember", ":missing").command({})).toBe("ember :missing");
  });
});
