import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GATE_ENFORCED_PACKAGES,
  collapsedPackages,
  gateMismatchOffenders,
  main,
} from "../../lib/test-compare/compare.js";

describe("gateMismatchOffenders (hard-zero --check gate)", () => {
  it("enforces activerecord only", () => {
    expect(GATE_ENFORCED_PACKAGES.has("activerecord")).toBe(true);
    expect(GATE_ENFORCED_PACKAGES.has("activemodel")).toBe(false);
  });

  it("passes (no offenders) when activerecord is at zero", () => {
    expect(gateMismatchOffenders([{ package: "activerecord", totalGateMismatch: 0 }])).toEqual([]);
  });

  it("flags activerecord when its gate-mismatch count is non-zero", () => {
    const offenders = gateMismatchOffenders([{ package: "activerecord", totalGateMismatch: 3 }]);
    expect(offenders).toHaveLength(1);
    expect(offenders[0]?.package).toBe("activerecord");
  });

  it("ignores non-enforced packages even when they have mismatches", () => {
    expect(
      gateMismatchOffenders([
        { package: "activemodel", totalGateMismatch: 5 },
        { package: "arel", totalGateMismatch: 2 },
      ]),
    ).toEqual([]);
  });

  it("only reports the enforced package from a mixed result set", () => {
    const offenders = gateMismatchOffenders([
      { package: "activemodel", totalGateMismatch: 5 },
      { package: "activerecord", totalGateMismatch: 1 },
    ]);
    expect(offenders.map((o) => o.package)).toEqual(["activerecord"]);
  });
});

describe("collapsedPackages (a wrong test root)", () => {
  const activerecord = { package: "activerecord", totalRubyTests: 8997 };

  it("flags an enforced package whose tests are all misplaced, all missing, or not extracted", () => {
    const collapsed = [
      { ...activerecord, totalMatched: 0, totalMisplaced: 8828 },
      { ...activerecord, totalMatched: 0, totalMisplaced: 0 },
      { ...activerecord, totalRubyTests: 0, totalMatched: 0, totalMisplaced: 0 },
      { ...activerecord, totalMatched: 4000, totalMisplaced: 12 },
    ];
    expect(collapsedPackages(collapsed)).toEqual(collapsed);
  });

  it("passes a package that matches most of its tests, or that is not enforced", () => {
    expect(
      collapsedPackages([
        { ...activerecord, totalMatched: 8900, totalMisplaced: 12 },
        { package: "activemodel", totalRubyTests: 5, totalMatched: 0, totalMisplaced: 5 },
      ]),
    ).toEqual([]);
  });
});

describe("compare.ts --check", () => {
  afterEach(() => vi.restoreAllMocks());

  function check(tsFile: string | null): { code: number | undefined; errors: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-check-"));
    const manifest = (file: string | null) => ({
      packages: {
        activerecord: {
          files: (file === null ? [] : [file]).map((file) => ({
            file,
            testCases: ["creates", "updates"].map((description) => ({
              path: `BasicsTest > ${description}`,
              description,
              ancestors: ["BasicsTest"],
              assertionCount: 1,
            })),
          })),
        },
      },
    });
    fs.writeFileSync(path.join(dir, "rails-tests.json"), JSON.stringify(manifest("base_test.rb")));
    fs.writeFileSync(path.join(dir, "ts-tests.json"), JSON.stringify(manifest(tsFile)));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let code: number | undefined;
    vi.spyOn(process, "exit").mockImplementation((status) => {
      code = Number(status);
      throw new Error("exit");
    });
    try {
      main(["--check"], dir, []);
    } catch (e) {
      if (code === undefined) throw e;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    return { code, errors: error.mock.calls.flat().join("\n") };
  }

  it("exits non-zero when every test of an enforced package is misplaced", () => {
    const { code, errors } = check("packages/activerecord/test/cases/cases/base.test.ts");
    expect(code).toBe(1);
    expect(errors).toContain("activerecord: 0 of 2 matched, 2 misplaced");
  });

  it("exits non-zero when an enforced package's test root holds no test", () => {
    const { code, errors } = check(null);
    expect(code).toBe(1);
    expect(errors).toContain("activerecord: 0 of 2 matched, 0 misplaced");
  });

  it("passes when the tests sit in the convention file", () => {
    expect(check("packages/activerecord/test/cases/base.test.ts").code).toBeUndefined();
  });
});
