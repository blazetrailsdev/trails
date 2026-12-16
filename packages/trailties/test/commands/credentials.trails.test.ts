import { describe, expect, it, vi } from "vitest";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { invoke } from "../../lib/command.js";
import { CredentialsCommand } from "../../lib/commands/credentials.js";

describe("CredentialsCommand", { timeout: 30_000 }, () => {
  it("credentials:edit --help reaches Thor's help", async () => {
    const write = vi.spyOn(stdout, "write").mockReturnValue(true);
    await invoke("credentials:edit", ["--help"]);
    const output = write.mock.calls.map((call) => String(call[0])).join("");
    write.mockRestore();
    expect(output).toContain("bin/trails credentials:edit");
    expect(output).toContain("--environment");
  });
});

describe("CredentialsCommand#fetch", () => {
  const runFetch = async (yaml: string, path: string) => {
    const command = Object.create(CredentialsCommand.prototype) as CredentialsCommand;
    const errors: string[] = [];
    const said: string[] = [];
    Object.assign(command, {
      loadEnvironmentConfigBang: async () => {},
      credentials: async () => ({ read: async () => yaml }),
      say: (m: string) => said.push(m),
      sayError: (m: string) => errors.push(m),
    });
    const exit = await command.fetch(path).then(
      () => null,
      (e: unknown) => e,
    );
    return { said, errors, exit };
  };

  it("takes the NoMethodError arm when a path segment reaches nil", async () => {
    const { said, errors, exit } = await runFetch("foo:\n", "foo.bar");
    expect(said).toEqual([]);
    expect(errors).toEqual(["Invalid or missing credential path: foo.bar"]);
    expect(String(exit)).toMatch(/process.exit unexpectedly called with "1"/);
  });

  it("takes the NoMethodError arm when a path segment reaches a String", async () => {
    const { said, errors, exit } = await runFetch("foo: abc\n", "foo.length");
    expect(said).toEqual([]);
    expect(errors).toEqual(["Invalid or missing credential path: foo.length"]);
    expect(String(exit)).toMatch(/process.exit unexpectedly called with "1"/);
  });

  it("drops a trailing empty path segment, as String#split does", async () => {
    const { said } = await runFetch("foo:\n  bar: 1\n", "foo.bar.");
    expect(said).toEqual(["1"]);
  });
});
