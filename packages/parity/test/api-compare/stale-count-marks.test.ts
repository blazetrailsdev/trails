import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";

const state = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return state.dir;
  },
}));
vi.mock("../../lib/api-compare/baseline-json.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/baseline-json.js")>()),
  readPackageMarks: async () => ({ rack: 1 }),
}));

const predicates = await import("../../lib/api-compare/lint-predicate-kinds.js");
const returns = await import("../../lib/api-compare/report-void-returns.js");

let errors: string[];
beforeEach(async () => {
  state.dir = await fs.mkdtemp(path.join(os.tmpdir(), "stale-marks-"));
  errors = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation((line: string) => void errors.push(line));
  vi.stubEnv("API_COMPARE_ALLOW_STALE_BUILD", "1");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(state.dir, { recursive: true, force: true });
});
const artifact = (name: string, body: unknown) =>
  fs.writeFile(path.join(state.dir, name), JSON.stringify(body));

it("fails the predicate-kind gate on a mark above the measured count", async () => {
  const results = [{ package: "rack", predicateKindMismatches: [] }];
  await artifact("api-comparison.json", { results });
  expect(await predicates.main([])).toBe(1);
  expect(errors.join("\n")).toContain("pnpm parity:api:predicates:tighten");
});

it("fails the returns-block gate on a mark above the measured count", async () => {
  await artifact("call-skeletons.json", { packages: ["rack"], skeletons: [] });
  await artifact("ts-api.json", { packages: {} });
  await artifact("rails-api.json", { packages: {} });
  expect(await returns.main(["--gate"])).toBe(1);
  expect(errors.join("\n")).toContain("pnpm parity:api:returns --gate --tighten");
});
