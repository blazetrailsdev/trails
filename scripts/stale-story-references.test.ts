import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { baseReferences, resolveBase } from "./stale-story-base.js";
import {
  addedReferences,
  collectMarkdownFiles,
  describeStale,
  extractFileReceipts,
  extractMarkdownStoryReferences,
  extractReasonReceipts,
  extractReceipts,
  extractStoryReferences,
  loadStories,
  scanReceipts,
  scanStoryReferences,
  staleExemptions,
  staleStoryReferences,
  unresolvedReceipts,
  type IndexStory,
} from "./stale-story-references.js";
import { resolveTasksDir } from "./tasks/resolve-tasks-dir.js";
import parityConfig from "../parity.config.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The exact comment message-verifier.test.ts carried until #5976.
const LANDED_PROMISE = `
    // Trails' encoder has no \`time_precision\` knob and leans on
    // \`Temporal.Instant#toJSON\`, which drops a zero subsecond part.
    // Converged by the \`activesupport-json-encoding-time-precision\` story.
    const exp = { foo: 123, bar: "2010-01-01T00:00:00Z" };
`;

const STORIES: IndexStory[] = [
  { id: "activesupport-json-encoding-time-precision", status: "done" },
  { id: "converge-connection-pool-lifecycle-async", status: "ready" },
  { id: "cache-entry-remaining-methods", status: "closed" },
];

describe("stale story references", () => {
  it("flags a pending citation of a story that has landed", () => {
    const refs = extractStoryReferences(LANDED_PROMISE, "message-verifier.test.ts");
    expect(refs.map((ref) => ref.slug)).toContain("activesupport-json-encoding-time-precision");
    expect(staleStoryReferences(refs, STORIES)).toHaveLength(1);
  });

  it("leaves a pending citation of a story that has not landed", () => {
    const refs = extractStoryReferences(
      "// (Lifecycle-path async convergence is deferred to\n// `converge-connection-pool-lifecycle-async`.)\n",
      "connection-pool.ts",
    );
    expect(refs).toHaveLength(1);
    expect(staleStoryReferences(refs, STORIES)).toEqual([]);
  });

  it("flags every landed status a story can carry", () => {
    const refs = extractStoryReferences(
      "// Remaining wiring is pending convergence by `cache-entry-remaining-methods`.\n",
      "coder.ts",
    );
    expect(staleStoryReferences(refs, STORIES)).toHaveLength(1);
  });

  it("flags a promise whose slug sits in a later sentence than its phrase", () => {
    const refs = extractStoryReferences(
      "// Until the connection is threaded into `create` it falls back to the\n" +
        "// owner's pool. Tracked by `cache-entry-remaining-methods`.\n",
      "association-scope.ts",
    );
    expect(staleStoryReferences(refs, STORIES)).toHaveLength(1);
  });

  it("flags the tracked-by family and a TODO tag", () => {
    for (const comment of [
      "// Known gap, tracked to `cache-entry-remaining-methods`.\n",
      "// This is tracked separately in `cache-entry-remaining-methods`.\n",
      "// TODO(cache-entry-remaining-methods): drop the shim.\n",
    ]) {
      expect(staleStoryReferences(extractStoryReferences(comment, "x.ts"), STORIES)).toHaveLength(
        1,
      );
    }
  });

  it("flags a CONVERGEABLE receipt whose story has landed", () => {
    for (const comment of [
      "/** @noRailsEquivalent CONVERGEABLE cache-entry-remaining-methods */\n",
      "/** @missingRailsCall new — CONVERGEABLE activesupport-json-encoding-time-precision */\n",
    ]) {
      expect(staleStoryReferences(extractStoryReferences(comment, "x.ts"), STORIES)).toHaveLength(
        1,
      );
    }
    expect(
      staleStoryReferences(
        extractStoryReferences(
          "/** @noRailsEquivalent CONVERGEABLE converge-connection-pool-lifecycle-async */\n",
          "x.ts",
        ),
        STORIES,
      ),
    ).toEqual([]);
  });

  it("flags a CONVERGEABLE receipt whose id names no story, by its own line", () => {
    const source =
      "/**\n * @inventedArm if — CONVERGEABLE converge-connection-pool-lifecycle-async\n" +
      " * @missingRailsCall new — CONVERGEABLE conection-pool-typo\n" +
      " * @missingRailsCall map — PERMANENT\n */\n" +
      "/** @noRailsEquivalent CONVERGEABLE cache-entry-remaining-methods */\n" +
      "/** @noRailsEquivalent CONVERGEABLE typo */\n" +
      'const tag = "@noRailsEquivalent CONVERGEABLE not-a-comment";\n';
    const missing = unresolvedReceipts(extractReceipts(source, "x.ts"), STORIES);
    expect(missing.map((ref) => describeStale(ref, STORIES))).toEqual([
      "x.ts:3 cites conection-pool-typo, which names no story",
      "x.ts:7 cites typo, which names no story",
    ]);
  });

  it("reads a bare CONVERGEABLE comment as a receipt, and prose about one as none", () => {
    const source = "// CONVERGEABLE typo\n// CONVERGEABLE receipts name a story\n";
    expect(extractReceipts(source, "x.ts").map((ref) => ref.slug)).toEqual(["typo"]);
  });

  it("resolves a receipt in a reason string of a register", () => {
    const rows = [
      { call: "a", reason: "it is async (CONVERGEABLE converge-connection-pool-lifecycle-async)." },
      { call: "b", reason: 'says \\"no\\"; CONVERGEABLE conection-pool-typo' },
      { call: "c", reason: "drops it. CONVERGEABLE cache-entry-remaining-methods" },
      { call: "d", reason: "a CONVERGEABLE receipt names a story. PERMANENT" },
    ];
    const file = "packages/a/parity/call-mismatches-exclude/a/b.json";
    const receipts = extractFileReceipts(JSON.stringify(rows, null, 2), file);
    expect(receipts.map((ref) => [ref.line, ref.slug])).toEqual([
      [4, "converge-connection-pool-lifecycle-async"],
      [8, "conection-pool-typo"],
      [12, "cache-entry-remaining-methods"],
    ]);
    const wrong = [
      ...unresolvedReceipts(receipts, STORIES),
      ...staleStoryReferences(receipts, STORIES),
    ];
    expect(wrong.map((ref) => describeStale(ref, STORIES))).toEqual([
      `${file}:8 cites conection-pool-typo, which names no story`,
      `${file}:12 cites cache-entry-remaining-methods, which is closed`,
    ]);
  });

  it("reads a reason joined from several strings, and only a register's", () => {
    const source =
      "// it doesn't\nexport default [{\n  reason:\n    `one` +\n" +
      '    "cannot glob one. CONVERGEABLE " +\n    "join-a.",\n}];\n';
    expect(extractReasonReceipts(source, "x.ts")).toEqual([
      { file: "x.ts", line: 6, slug: "join-a", text: "CONVERGEABLE join-a" },
    ]);
    for (const [file, found] of [
      ["parity/unscoped.ts", 1],
      ["examples/a/packages/b/parity.config.ts", 1],
      ["packages/a/parity/assertion-receipts.ts", 1],
      ["packages/parity/lib/test-compare/gate.ts", 0],
      ["packages/parity/test/fixtures/one-gem/parity.config.ts", 0],
    ] as const)
      expect(extractFileReceipts(source, file), file).toHaveLength(found);
  });

  it("flags a receipt whose landed story has a short id", () => {
    const stories = [{ id: "join-a", status: "done" }];
    const receipts = extractReceipts("/** @noRailsEquivalent CONVERGEABLE join-a */\n", "x.ts");
    expect(staleStoryReferences(receipts, stories)).toHaveLength(1);
  });

  it("ignores a landed-story citation in a block that promises a different story", () => {
    const refs = extractStoryReferences(
      "// TODO(converge-connection-pool-lifecycle-async): remove it.fails when\n" +
        "// that story fixes the gap. `cache-entry-remaining-methods` landed\n" +
        "// (#3874) without closing it.\n",
      "associations.test.ts",
    );
    expect(refs.map((ref) => ref.slug)).toEqual(["converge-connection-pool-lifecycle-async"]);
    expect(staleStoryReferences(refs, STORIES)).toEqual([]);
  });

  it("ignores a slug cited as provenance rather than as a promise", () => {
    const refs = extractStoryReferences(
      "// Regression for `activesupport-json-encoding-time-precision`: the encoder\n// emits three subsecond digits.\n",
      "json.test.ts",
    );
    expect(refs).toEqual([]);
  });

  it("ignores kebab identifiers that name no story", () => {
    const refs = extractStoryReferences(
      "// Converged by the `some-thing-that-is-not-a-story` rewrite.\n",
      "x.ts",
    );
    expect(staleStoryReferences(refs, STORIES)).toEqual([]);
  });

  it("only reads comment text", () => {
    expect(
      extractStoryReferences('const msg = "converged by cache-entry-remaining-methods";', "x.ts"),
    ).toEqual([]);
  });

  it("flags a pending citation in markdown prose", () => {
    const refs = extractMarkdownStoryReferences(
      "Trails drops the subsecond part; the encoder is converged by\n`activesupport-json-encoding-time-precision`.\n",
      "docs/example.md",
    );
    expect(staleStoryReferences(refs, STORIES)).toHaveLength(1);
  });

  it("ends a markdown block at a blank line", () => {
    const refs = extractMarkdownStoryReferences(
      "The encoder is converged by a later phase.\n\n`activesupport-json-encoding-time-precision` is the story id.\n",
      "docs/example.md",
    );
    expect(refs).toEqual([]);
  });

  it("ignores a promise quoted inside a fenced code block", () => {
    const refs = extractMarkdownStoryReferences(
      "Example:\n\n```ts\n// Converged by `cache-entry-remaining-methods`.\n```\n",
      "docs/example.md",
    );
    expect(refs).toEqual([]);
  });

  it("scans no markdown outside the trails tree", async () => {
    const files = await collectMarkdownFiles(REPO_ROOT);
    expect(files).toContain(path.join("docs", "parity-gates.md"));
    expect(files.filter((file) => file.startsWith(`tasks${path.sep}`))).toEqual([]);
  });

  // The tasks repo is public and checked out into `tasks/` by the Unit Tests
  // job, so this gate compares the tree against real story statuses there as
  // well as in every agent worktree (start-worktree.sh symlinks the same path).
  // loadStories throws rather than skipping when that checkout is missing.
  //
  // The scans below are pure reads, so they run once here rather than per case.
  // Each carries its own named deadline: they overrun vitest's 5s default under
  // host load, and a bare "Test timed out" reads exactly like the stale citation
  // this gate exists to catch. `scanFailure` carries the named error onto the
  // case that needed the scan, so the failure never arrives as an anonymous
  // hook timeout.
  const SCAN_TIMEOUT_MS = 120_000;

  async function scan<T>(what: string, run: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const overran = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(
          new Error(
            `${what} did not finish within ${SCAN_TIMEOUT_MS}ms. That is scan contention ` +
              `on a loaded host, not a stale story citation.`,
          ),
        );
      }, SCAN_TIMEOUT_MS);
    });
    try {
      return await Promise.race([run(), overran]);
    } finally {
      clearTimeout(timer);
    }
  }

  let treeStories: IndexStory[];
  let treeRefs: Awaited<ReturnType<typeof scanStoryReferences>>;
  let treeReceipts: Awaited<ReturnType<typeof scanReceipts>>;
  let treeBase: string | null;
  let scanFailure: Error | undefined;

  beforeAll(async () => {
    try {
      treeStories = await scan("loadStories over the tasks checkout", async () =>
        loadStories(await resolveTasksDir(REPO_ROOT)),
      );
      treeRefs = await scan("scanStoryReferences over the trails tree", () =>
        scanStoryReferences(REPO_ROOT),
      );
      treeReceipts = await scan("scanReceipts over the trails tree", () => scanReceipts(REPO_ROOT));
      treeBase = await resolveBase(REPO_ROOT, {
        event: env.GITHUB_EVENT_NAME,
        base: env.STALE_STORY_BASE,
      });
    } catch (error) {
      scanFailure = error as Error;
    }
  }, 5 * SCAN_TIMEOUT_MS);

  it("no comment or markdown paragraph in the tree names a story that has already landed", async () => {
    if (scanFailure) throw scanFailure;
    const stale = staleStoryReferences(treeRefs, treeStories);
    const slugs = new Set(stale.map((ref) => ref.slug));
    const added =
      treeBase === null
        ? stale
        : addedReferences(stale, await baseReferences(REPO_ROOT, treeBase, slugs));
    for (const ref of stale.filter((ref) => !added.includes(ref)))
      console.warn(`already on the base: ${describeStale(ref, treeStories)}`);
    expect(added.map((ref) => describeStale(ref, treeStories))).toEqual([]);
  });

  it("no receipt in the tree names a story that has landed or does not exist", async () => {
    if (scanFailure) throw scanFailure;
    expect(treeReceipts.length).toBeGreaterThan(0);
    for (const register of ["parity.config.ts", ".json"])
      expect(treeReceipts.map((ref) => ref.file)).toContainEqual(expect.stringContaining(register));
    const wrong = [
      ...unresolvedReceipts(treeReceipts, treeStories),
      ...staleStoryReferences(treeReceipts, treeStories),
    ];
    const slugs = new Set(wrong.map((ref) => ref.slug));
    const added =
      treeBase === null
        ? wrong
        : addedReferences(
            wrong,
            await baseReferences(REPO_ROOT, treeBase, slugs, extractFileReceipts),
          );
    expect(added.map((ref) => describeStale(ref, treeStories))).toEqual([]);
  });

  it("no gate exemption names a story that has landed or does not exist", () => {
    if (scanFailure) throw scanFailure;
    expect(staleExemptions(parityConfig.exempt, treeStories)).toEqual([]);
  });

  it("flags an exemption whose story has landed or does not exist", () => {
    const stories = [
      { id: "join-a", status: "done" },
      { id: "join-b", status: "ready" },
    ];
    const exempt = {
      namingShape: {
        a: "CONVERGEABLE join-a",
        b: "CONVERGEABLE join-b",
        c: "CONVERGEABLE join-c",
        d: "PERMANENT",
      },
    } as const;
    expect(staleExemptions(exempt, stories)).toEqual([
      "namingShape.a join-a",
      "namingShape.c join-c",
    ]);
  });

  it("reads each story's status from its own frontmatter", () => {
    if (scanFailure) throw scanFailure;
    expect(
      treeStories.find((story) => story.id === "activesupport-json-encoding-time-precision"),
    ).toEqual({ id: "activesupport-json-encoding-time-precision", status: "done" });
  });

  it("refuses to pass without a tasks checkout", async () => {
    await expect(loadStories(path.join(REPO_ROOT, "no-such-tasks"))).rejects.toThrow(
      /cannot resolve story statuses/,
    );
  });
});

describe("citations the base already holds", () => {
  const SLUG = "cache-entry-remaining-methods";
  const PROMISE = `// Converged by \`${SLUG}\`.\n`;
  let root: string;

  const git = async (...args: string[]) =>
    (
      await promisify(execFile)(
        "git",
        [
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@example.com",
          "-c",
          "commit.gpgsign=false",
        ].concat(args),
        { cwd: root },
      )
    ).stdout.trim();
  const write = (file: string, text: string) => writeFile(path.join(root, file), text);
  const added = async (base = "HEAD") => {
    const stale = staleStoryReferences(await scanStoryReferences(root), STORIES);
    const old = await baseReferences(root, await git("rev-parse", base), new Set([SLUG]));
    return addedReferences(stale, old).map((ref) => `${ref.file}:${ref.line}`);
  };

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "stale-story-"));
    await mkdir(path.join(root, "packages/a"), { recursive: true });
    await git("init", "-q", "-b", "main");
    await write("packages/a/old.ts", PROMISE);
    await write("notes.md", `The gap is fixed by ${SLUG}.\n`);
    await git("add", ".");
    await git("commit", "-q", "-m", "base");
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("excuses an old citation, shifted, re-wrapped, moved or reworded", async () => {
    expect(await added()).toEqual([]);
    await write("packages/a/old.ts", `const a = 1;\n\n// Converged by\n// \`${SLUG}\`.\n`);
    expect(await added()).toEqual([]);
    await rename(path.join(root, "packages/a/old.ts"), path.join(root, "packages/a/new.ts"));
    expect(await added()).toEqual([]);
    await write("notes.md", `A known gap: ${SLUG} owns it.\n`);
    expect(await added()).toEqual([]);
  });

  it("reports a citation the base lacks, in a new file or beside an old one", async () => {
    await write("packages/a/new.ts", PROMISE);
    expect(await added()).toEqual(["packages/a/new.ts:1"]);
    await rm(path.join(root, "packages/a/new.ts"));
    await write("packages/a/old.ts", `// TODO(${SLUG}): drop it.\nconst a = 1;\n${PROMISE}`);
    expect(await added()).toEqual(["packages/a/old.ts:1"]);
  });

  it("excuses a short-id receipt the base holds, in an example app too", async () => {
    await mkdir(path.join(root, "examples/b"), { recursive: true });
    await write("examples/b/old.ts", "/** @noRailsEquivalent CONVERGEABLE join-a */\n");
    await git("add", ".");
    await git("commit", "-q", "-m", "receipt");
    await write("examples/b/new.ts", "/** @noRailsEquivalent CONVERGEABLE join-a */\n");
    const base = await git("rev-parse", "HEAD");
    const old = await baseReferences(root, base, new Set(["join-a"]), extractFileReceipts);
    const added = addedReferences(await scanReceipts(root), old);
    expect(added.map((ref) => ref.file)).toHaveLength(1);
    await rm(path.join(root, "examples/b/new.ts"));
    expect(addedReferences(await scanReceipts(root), old)).toEqual([]);
  });

  it("excuses a reason receipt the base holds in a JSON register", async () => {
    const dir = "packages/a/parity/call-mismatches-exclude/a";
    await mkdir(path.join(root, dir), { recursive: true });
    const row = (call: string) => JSON.stringify([{ call, reason: "CONVERGEABLE join-a" }]);
    await write(`${dir}/old.json`, row("x"));
    await git("add", ".");
    await git("commit", "-q", "-m", "register");
    const base = await git("rev-parse", "HEAD");
    const old = await baseReferences(root, base, new Set(["join-a"]), extractFileReceipts);
    expect(addedReferences(await scanReceipts(root), old)).toEqual([]);
    await write(`${dir}/new.json`, row("y"));
    expect(addedReferences(await scanReceipts(root), old)).toHaveLength(1);
  });

  it("does not excuse a new promise for an old one deleted elsewhere", async () => {
    await rm(path.join(root, "packages/a/old.ts"));
    await write("packages/a/new.ts", `// TODO(${SLUG}): drop it.\n`);
    expect(await added()).toEqual(["packages/a/new.ts:1"]);
  });

  it("fails a pull request run whose base is missing or unresolvable", async () => {
    const event = "pull_request";
    await expect(resolveBase(root, { event, base: "" })).rejects.toThrow(/given no base commit/);
    await expect(resolveBase(root, { event, base: "HEAD^1" })).rejects.toThrow(
      /base HEAD\^1 is not in the clone/,
    );
    await git("commit", "-q", "--allow-empty", "-m", "change");
    expect(await resolveBase(root, { event, base: "HEAD^1" })).toBe(
      await git("rev-parse", "HEAD^1"),
    );
  });

  it("judges the whole tree on any other CI event", async () => {
    for (const event of ["push", "schedule", "workflow_dispatch"])
      expect(await resolveBase(root, { event, base: "" })).toBeNull();
  });

  it("compares a local run with origin/main's merge base, if there is one", async () => {
    expect(await resolveBase(root, {})).toBeNull();
    const fork = await git("rev-parse", "HEAD");
    await git("update-ref", "refs/remotes/origin/main", fork);
    await git("commit", "-q", "--allow-empty", "-m", "change");
    expect(await resolveBase(root, {})).toBe(fork);
  });

  it("names the story, its status and its closed reason", () => {
    const [ref] = extractStoryReferences(PROMISE, "x.ts");
    const story = { id: SLUG, status: "closed", closedReason: "PERMANENT: ruled out" };
    expect(describeStale(ref, [story])).toBe(
      `x.ts:1 cites ${SLUG}, which is closed: PERMANENT: ruled out`,
    );
    expect(describeStale(ref, [{ id: SLUG, status: "done" }])).toBe(
      `x.ts:1 cites ${SLUG}, which is done`,
    );
  });
});

describe("resolveTasksDir", () => {
  let cwd: string;

  beforeEach(async () => {
    cwd = await mkdtemp(path.join(tmpdir(), "tasks-dir-"));
    await mkdir(path.join(cwd, "tasks"));
  });

  afterEach(() => rm(cwd, { recursive: true, force: true }));

  it("prefers $TASKS_DIR, then $RFCS_DIR, over the cwd's checkout", async () => {
    await writeFile(path.join(cwd, "tasks", ".git"), "gitdir: elsewhere\n");
    expect(await resolveTasksDir(cwd, { TASKS_DIR: "/a", RFCS_DIR: "/b" })).toBe("/a");
    expect(await resolveTasksDir(cwd, { TASKS_DIR: " ", RFCS_DIR: "/b" })).toBe("/b");
  });

  it("uses <cwd>/tasks only when it has a .git entry, else the canonical clone", async () => {
    expect(await resolveTasksDir(cwd, { HOME: "/home/x" })).toBe(
      "/home/x/github/blazetrailsdev/tasks",
    );
    await writeFile(path.join(cwd, "tasks", ".git"), "gitdir: elsewhere\n");
    expect(await resolveTasksDir(cwd, { HOME: "/home/x" })).toBe(path.join(cwd, "tasks"));
  });

  it("throws rather than guess a root path when $HOME is missing", async () => {
    await expect(resolveTasksDir(cwd, {})).rejects.toThrow("set $TASKS_DIR or $HOME");
    await expect(resolveTasksDir(cwd, { HOME: "" })).rejects.toThrow("set $TASKS_DIR or $HOME");
  });
});
