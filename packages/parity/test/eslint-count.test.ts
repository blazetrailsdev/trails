import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFile } from "child_process";
import { promisify } from "util";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import {
  ROOT_DIR,
  changedFiles,
  exceedances,
  main,
  measure,
  measureAt,
  templateCode,
} from "../lib/eslint-count.js";

const run = promisify(execFile);
const ANY = "@typescript-eslint/no-explicit-any";
const STRIPPED = "packages/activerecord/lib/associations.ts";
const MOVED = "packages/activerecord/lib/aggregations.ts";
const MOVED_TO = "packages/activerecord/lib/aggregations-moved.ts";
const CAST = "blazetrails/no-double-cast";
const GROWN = "packages/actionview/lib/routing-url-for.ts";
const SHRUNK = "packages/actionview/lib/lookup-context.ts";
const ADDED = "packages/actionview/lib/helpers/form-helper.ts";
const APP_GROWN = "examples/chat/config/environments/production.ts";
const APP_SHRUNK = "examples/chat/lib/web-push/pool.ts";
const APP_VIEW = "examples/chat/app/views/layouts/application.html.tse";
const APP_TEST = "examples/chat/test/lib/web-push/pool.test.ts";

describe("exceedances", () => {
  it("flags a file above its base count and a file new at a non-zero count", () => {
    expect(exceedances({ "a.ts::r": 2 }, { "a.ts::r": 3, "b.ts::r": 1 })).toEqual([
      { key: "a.ts::r", base: 2, current: 3 },
      { key: "b.ts::r", base: 0, current: 1 },
    ]);
  });

  it("passes a file at or below its base count", () => {
    expect(exceedances({ "a.ts::r": 2, "c.ts::r": 1 }, { "a.ts::r": 1 })).toEqual([]);
  });
});

describe("main", () => {
  let dir: string;
  let base: string;

  beforeAll(async () => {
    dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "eslint-count-")), "wt");
    const git = (cwd: string, ...args: string[]) => run("git", args, { cwd });
    await git(ROOT_DIR, "worktree", "add", "-q", "--detach", dir, "HEAD");
    const stripped = path.join(dir, STRIPPED);
    await fs.writeFile(
      stripped,
      (await fs.readFile(stripped, "utf-8")).replace(/: any\b/g, ": unknown"),
    );
    await git(dir, "mv", MOVED, MOVED_TO);
    const grown = path.join(dir, GROWN);
    await fs.writeFile(
      grown,
      (await fs.readFile(grown, "utf-8")).replace(/ as unknown as /g, " as "),
    );
    await fs.appendFile(path.join(dir, SHRUNK), "\nexport const _x = (1 as unknown as string);\n");
    await git(dir, "rm", "-q", ADDED);
    const appGrown = path.join(dir, APP_GROWN);
    await fs.writeFile(
      appGrown,
      (await fs.readFile(appGrown, "utf-8")).replace(/ as unknown as /g, " as "),
    );
    await fs.appendFile(
      path.join(dir, APP_SHRUNK),
      "\nexport const _x = [1 as never, 1 as any, 1 as unknown as string];\n",
    );
    await fs.appendFile(
      path.join(dir, APP_VIEW),
      "<% for (const x of [1 as any]) { %>\n<%= x as unknown as string %>\n<% } %>\n",
    );
    await fs.appendFile(path.join(dir, APP_TEST), "\nexport const _x = 1;\n");
    await git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qam", "base");
    base = (await git(dir, "rev-parse", "HEAD")).stdout.trim();
  }, 60_000);

  afterAll(async () => {
    await run("git", ["worktree", "remove", "--force", dir], { cwd: ROOT_DIR });
    await fs.rm(path.dirname(dir), { recursive: true, force: true });
  });

  it("reads a file's base version, and 0 where its path is absent at the base", async () => {
    const atBase = await measureAt(base, [STRIPPED, MOVED]);
    const current = await measure([STRIPPED]);
    expect(atBase[`${STRIPPED}::${ANY}`]).toBeLessThan(current[`${STRIPPED}::${ANY}`]);
    expect(atBase[`${MOVED}::${ANY}`]).toBeUndefined();
  }, 60_000);

  it("reds a file above its base count and a moved file whose base path is gone", async () => {
    const current = await measure([STRIPPED, MOVED]);
    const atBase = await measureAt(base, [STRIPPED]);
    const error = await main(["--base", base]).then(
      () => null,
      (e: Error) => e,
    );
    expect(error?.message).toContain(
      `${STRIPPED}::${ANY}: ${atBase[`${STRIPPED}::${ANY}`]} → ${current[`${STRIPPED}::${ANY}`]}`,
    );
    expect(error?.message).toContain(`${MOVED}::${ANY}: 0 → ${current[`${MOVED}::${ANY}`]}`);
  }, 120_000);

  it("counts a double cast that grows, shrinks and is new against the base", async () => {
    const atBase = await measureAt(base, [GROWN, SHRUNK, ADDED]);
    const current = await measure([GROWN, SHRUNK, ADDED]);
    expect(atBase[`${GROWN}::${CAST}`]).toBeUndefined();
    expect(current[`${SHRUNK}::${CAST}`]).toBeLessThan(atBase[`${SHRUNK}::${CAST}`]);
    expect(atBase[`${ADDED}::${CAST}`]).toBeUndefined();
    expect(exceedances(atBase, current)).toEqual([
      { key: `${ADDED}::${CAST}`, base: 0, current: current[`${ADDED}::${CAST}`] },
      { key: `${GROWN}::${CAST}`, base: 0, current: current[`${GROWN}::${CAST}`] },
    ]);
  }, 60_000);

  it("counts an example app's sources against the base, and not its tests", async () => {
    const changed = await changedFiles(base);
    expect(changed).toEqual(expect.arrayContaining([APP_GROWN, APP_SHRUNK, APP_VIEW]));
    expect(changed).not.toContain(APP_TEST);
    const atBase = await measureAt(base, [APP_GROWN, APP_SHRUNK]);
    expect(atBase).toEqual({ [`${APP_SHRUNK}::${CAST}`]: 2, [`${APP_SHRUNK}::${ANY}`]: 1 });
    expect(exceedances(atBase, await measure([APP_GROWN, APP_SHRUNK]))).toEqual([
      { key: `${APP_GROWN}::${CAST}`, base: 0, current: 1 },
    ]);
  }, 60_000);

  it("counts the casts in an example app's view", async () => {
    const atBase = await measureAt(base, [APP_VIEW]);
    expect(atBase).toEqual({ [`${APP_VIEW}::${CAST}`]: 1, [`${APP_VIEW}::${ANY}`]: 1 });
    expect(await measure([APP_VIEW])).toEqual({});
    expect(templateCode("<%# a as any %><%! types: { a: 1 } !%><%= b %>")).toBe(
      "\n;type _ = { a: 1 } \n; b ",
    );
  }, 60_000);

  it("passes when the base is HEAD itself", async () => {
    const { stdout } = await run("git", ["status", "--porcelain", "packages"], { cwd: ROOT_DIR });
    if (stdout !== "") return;
    await expect(main(["--base", "HEAD"])).resolves.toMatch(/OK \(0 changed/);
  }, 60_000);
});
