import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compareApp, extractRuby, main } from "../lib/app-compare.js";
import { findConfigFile, loadApp, resolveApp } from "../lib/load-config.js";

const PORT = path.join(import.meta.dirname, "fixtures/port");
const app = () => loadApp(path.join(PORT, "parity.config.ts"));

const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;

function captured(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
  return lines;
}

afterEach(() => vi.restoreAllMocks());

describe("trails-parity", () => {
  it("finds the nearest config and resolves its roots against it", async () => {
    const file = await findConfigFile(path.join(PORT, "app/models"));
    expect(file).toBe(path.join(PORT, "parity.config.ts"));
    expect(await loadApp(file)).toEqual({
      name: "port",
      rubyRoot: path.join(PORT, "../rails"),
      tsRoot: PORT,
      surfaces: ["api", "tests"],
    });
  });

  it.runIf(hasRuby)("reports every surface", async () => {
    const lines = captured();
    expect(await main(await app(), ["api", "tests", "deps", "--missing"])).toBe(0);
    expect(lines).toEqual([
      "port api: 3/4 (75.0%), 1/1 files ported",
      "  app/models/book.rb → app/models/book.ts: 3/4",
      "      - Book#cover_url (app/models/book.rb:10)",
      "port test: 2/3 (66.7%), 1/1 files ported, 1 of the rest skipped",
      "  test/models/book_test.rb → test/models/book.test.ts: 2/3",
      "      - has a cover (test/models/book_test.rb:5) [skipped]",
      "port deps: 5/8 gems covered (2 ported, 1 framework, 2 not needed, 3 unported), 2 blocker(s), 1 drifted",
      "  blocker: billing 0.1.0 is not ported",
      "  blocker: widget 0.2.0 is not ported",
      "  unported: widget-core 0.1.0",
      expect.stringMatching(
        /^ {2}drift: nokogiri 1\.18\.2, ported from .* as @blazetrails\/nokogiri$/,
      ),
      "  not needed: puma 7.2.2, web server (@blazetrails/rackup)",
    ]);
  });

  it.runIf(hasRuby)("runs only the surfaces it is given, or the config lists", async () => {
    const lines = captured();
    await main(await app(), ["tests", "--json"]);
    await main({ ...(await app()), surfaces: ["api"] }, ["--json"]);
    const kinds = lines.map((line) => (JSON.parse(line) as { kind: string }[]).map((r) => r.kind));
    expect(kinds).toEqual([["test"], ["api"]]);
    await expect(main(await app(), ["models"])).rejects.toThrow("unknown surface models");
  });

  it.runIf(hasRuby)("fails below a minimum", async () => {
    captured();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await main(await app(), ["--min-api", "80"])).toBe(1);
    expect(error).toHaveBeenCalledWith("port api parity 75.0% is below --min 80%");
    expect(await main(await app(), ["--min-api", "75"])).toBe(0);
  });

  it("fails on a floor it would not check", async () => {
    const run = async (...args: string[]) => main(await app(), args);
    await expect(run("api", "--min-tests", "100")).rejects.toThrow("the tests surface is not run");
    await expect(run("--min-api=101")).rejects.toThrow("unknown option --min-api=101");
    await expect(run("--min-api", "")).rejects.toThrow("--min-api needs a numeric percentage");
    await expect(run("--json", "--min-api", "1")).rejects.toThrow("--json checks no minimum");
  });

  it("reads a test file with a gate wrapper of the app's own", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
    try {
      await mkdir(path.join(dir, "test"));
      await writeFile(
        path.join(dir, "test/a.test.ts"),
        'describeIfRedis("A", () => {\n  it("works", () => {});\n});\n',
      );
      const ruby = { "test/a_test.rb": { methods: [], tests: [{ name: "works", line: 1 }] } };
      expect(await compareApp({ tsRoot: dir }, ruby)).toMatchObject([{ total: 1, matched: 1 }]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("fails with one line when Ruby or the Rails app is missing", async () => {
    await expect(extractRuby(PORT, "no-such-ruby")).rejects.toThrow(/^ruby >= 3\.3 is needed.*$/);
    await expect(main({ ...(await app()), rubyRoot: "/no/such/app" }, [])).rejects.toThrow(
      "the Rails app /no/such/app is not a directory",
    );
  });

  it("rejects a config it cannot read", async () => {
    expect(() => resolveApp({ sources: [] }, "/a/parity.config.ts")).toThrow(
      "/a/parity.config.ts must export defineParityConfig",
    );
    const config = { rails: { root: "." }, port: { root: "." }, surfaces: ["views"] };
    expect(() => resolveApp(config, "/a/parity.config.ts")).toThrow("unknown surface views");
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
    try {
      await expect(findConfigFile(dir)).rejects.toThrow("no parity.config.ts found");
      const file = path.join(dir, "parity.config.ts");
      await writeFile(file, 'throw new Error("no\\n  such app");\n');
      await expect(loadApp(file)).rejects.toThrow(`cannot load ${file}: no such app`);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
