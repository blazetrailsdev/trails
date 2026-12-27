import { afterEach, describe, expect, it } from "vitest";
import { Helpers } from "@blazetrails/ember-cli-trails/helpers";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";

describe("EmberCli::Helpers.which", () => {
  const path = env["PATH"]!;

  afterEach(() => {
    setEnv("PATH", path);
  });

  it("finds an executable on the $PATH, and skips a directory of its name", () => {
    const [first, second] = [Dir.mktmpdir(), Dir.mktmpdir()];
    FileUtils.mkpath(File.join(first, "ember"));
    FileUtils.touch(File.join(second, "ember"));
    File.chmod(0o755, File.join(second, "ember"));
    setEnv("PATH", [first, second, ""].join(File.PATH_SEPARATOR));

    expect(Helpers.which("ember")).toBe(File.join(second, "ember"));
    expect(Helpers.which("bower")).toBeNull();
  });
});
