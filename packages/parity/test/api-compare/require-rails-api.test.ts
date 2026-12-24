import { describe, it, expect, vi, afterAll, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { allowMissingRailsApi, readRailsApi } from "../../lib/api-compare/require-rails-api.js";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rails-api-"));
const WHOLE = path.join(DIR, "whole.json");
const PARTIAL = path.join(DIR, "partial.json");
const MISSING = path.join(DIR, "missing.json");
const whole = { packages: { activemodel: {}, activerecord: {} } };
fs.writeFileSync(WHOLE, JSON.stringify(whole));
fs.writeFileSync(PARTIAL, JSON.stringify({ packages: { activemodel: {} } }));

function options(
  railsApiPath: string,
  argv: readonly string[],
  packages: readonly string[] = ["activemodel", "activerecord"],
) {
  return {
    scriptName: "build-rails-privates-manifest",
    railsApiPath,
    manifestName: "packages/parity/eslint/rails-private-methods.json",
    ruleName: "rails-private-jsdoc",
    argv,
    packages,
  };
}

afterAll(() => fs.rmSync(DIR, { recursive: true }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("allowMissingRailsApi", () => {
  it("recognizes the --allow-missing opt-in", () => {
    expect(allowMissingRailsApi(["--allow-missing"])).toBe(true);
    expect(allowMissingRailsApi([])).toBe(false);
  });
});

describe("readRailsApi", () => {
  it("returns the parsed rails-api.json when it holds every package", () => {
    expect(readRailsApi(options(WHOLE, []))).toEqual(whole);
  });

  it("throws naming pnpm parity:api and the rule that would go inert when it is missing", () => {
    expect(() => readRailsApi(options(MISSING, []))).toThrow(/pnpm parity:api/);
    expect(() => readRailsApi(options(MISSING, []))).toThrow(/blazetrails\/rails-private-jsdoc/);
  });

  it("throws naming the packages a scoped run left out", () => {
    expect(() => readRailsApi(options(PARTIAL, []))).toThrow(
      /written by a scoped run and holds no activerecord/,
    );
  });

  it.each([MISSING, PARTIAL])("returns null and warns when --allow-missing is passed", (file) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(readRailsApi(options(file, ["--allow-missing"]))).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/INERT/);
  });

  it("reads a partial one for a build of the packages it holds", () => {
    expect(readRailsApi(options(PARTIAL, [], ["activemodel"]))).toEqual({
      packages: { activemodel: {} },
    });
  });

  it("does not warn when the file is whole even with --allow-missing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(readRailsApi(options(WHOLE, ["--allow-missing"]))).toEqual(whole);
    expect(warn).not.toHaveBeenCalled();
  });
});
