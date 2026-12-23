import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  lockedVersions,
  REPO_ROOT,
  trackedFiles,
  unrecitedCitations,
} from "../lib/vendor-recite.js";

describe("vendor citations", () => {
  it("every tracked citation names its source's active version", async () => {
    const versions = await lockedVersions(REPO_ROOT);
    const found = await unrecitedCitations(REPO_ROOT, await trackedFiles(REPO_ROOT), versions);
    expect(
      found,
      `${found.length} citation(s) are unversioned or stale; run \`pnpm vendor:recite\`:\n  ${found.join("\n  ")}`,
    ).toEqual([]);
  }, 120_000);

  it("flags an unversioned and a stale citation by file:line", async () => {
    const root = await mkdtemp(join(tmpdir(), "vendor-citations-"));
    const files: Record<string, string> = {
      "vendor/sources.lock.json": JSON.stringify({
        sources: { rails: { ref: "v8.0.5.2" }, ruby: { ref: "v3_3_11" } },
      }),
      "packages/a/src/unversioned.ts":
        "// ok\n// vendor/rails/activerecord/lib/active_record.rb:1\n",
      "docs/stale.md": "See `vendor/ruby/v3.3.0/re.c:4144`.\n",
      "packages/a/src/current.ts": "// vendor/rails/v8.0.5.2/activerecord/lib/active_record.rb:1\n",
      "packages/a/src/tagged.ts":
        "/**\n * @inlinedFrom ActiveModel::API#initialize rails/v8.0.5.2/activemodel/lib/active_model/api.rb:80-84\n" +
        " * @inlinedFrom ActiveRecord::Core#initialize rails/v0.0.0/activerecord/lib/active_record/core.rb:471-482\n */\n",
      "packages/a/src/bare.ts":
        'const site = "rails/v8.0.5.2/railties/lib/rails/railtie.rb:1";\n' +
        'const stale = "rails/v8.0.1/activesupport/lib/active_support/testing/method_call_assertions.rb:63-65";\n' +
        'const pkg = "@blazetrails/rails/v8.0.1/x";\n',
    };
    try {
      for (const [path, text] of Object.entries(files)) {
        await mkdir(dirname(join(root, path)), { recursive: true });
        await writeFile(join(root, path), text);
      }
      const fixtureVersions = await lockedVersions(root);
      expect(fixtureVersions).toEqual({ rails: "v8.0.5.2", ruby: "v3.3.11" });
      const found = await unrecitedCitations(root, Object.keys(files), fixtureVersions);
      expect(found).toEqual([
        "packages/a/src/unversioned.ts:2",
        "docs/stale.md:1",
        "packages/a/src/tagged.ts:3",
        "packages/a/src/bare.ts:2",
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("flags a stale citation in vendor/sources.ts and vendor/README.md, and no registry data", async () => {
    const root = await mkdtemp(join(tmpdir(), "vendor-citations-"));
    const files: Record<string, string> = {
      "vendor/sources.lock.json": JSON.stringify({
        sources: { rails: { ref: "v8.0.5.2" }, rake: { ref: "v13.3.0" } },
      }),
      "vendor/sources.ts":
        "// (e.g. `vendor/rails/v8.0.5.2/actionpack/lib/action_dispatch`).\n" +
        "      // vendor/rails/v8.0.1/Gemfile.lock:465 resolves rake (13.3.0)\n" +
        '      ref: "v13.3.0",\n',
      "vendor/README.md":
        "## `vendor/rake/` — the Rake anchor\n\nResolved to **13.3.0** by\n`vendor/rails/v8.0.1/Gemfile.lock:465`.\n",
      "packages/parity/test/vendor-fetch.test.ts": 'const dir = "vendor/rails/v9.9.9";\n',
    };
    try {
      for (const [path, text] of Object.entries(files)) {
        await mkdir(dirname(join(root, path)), { recursive: true });
        await writeFile(join(root, path), text);
      }
      const found = await unrecitedCitations(root, Object.keys(files), await lockedVersions(root));
      expect(found).toEqual(["vendor/sources.ts:2", "vendor/README.md:4"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
