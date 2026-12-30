import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { SOURCES } from "../../../vendor/sources.js";
import { activeVersion } from "../lib/vendored-sources.js";
import { EXCLUDED, isExcluded, recite, reciteText } from "../lib/vendor-recite.js";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const rails = activeVersion(SOURCES.find((s) => s.name === "rails")!);
const ruby = activeVersion(SOURCES.find((s) => s.name === "ruby")!);

const FIXTURES: Record<string, { input: string; recited: string }> = {
  "packages/ruby-compat/lib/unversioned.ts": {
    input:
      "/** Mirrors `vendor/ruby/rational.c:580` and vendor/rack-session/lib/rack/session/pool.rb */\n",
    recited: `/** Mirrors \`vendor/ruby/${ruby}/rational.c:580\` and vendor/rack-session/${activeVersion(SOURCES.find((s) => s.name === "rack-session")!)}/lib/rack/session/pool.rb */\n`,
  },
  "packages/activerecord/lib/versioned.ts": {
    input: `// vendor/rails/${rails}/activerecord/lib/active_record/base.rb:12\n`,
    recited: `// vendor/rails/${rails}/activerecord/lib/active_record/base.rb:12\n`,
  },
  "docs/stale.md": {
    input:
      "See `vendor/rails/v7.1.0/activerecord/lib/active_record.rb` and `vendor/ruby/v3_3_11/re.c:4144`.\n",
    recited: `See \`vendor/rails/${rails}/activerecord/lib/active_record.rb\` and \`vendor/ruby/${ruby}/re.c:4144\`.\n`,
  },
};

const libyaml = activeVersion(SOURCES.find((s) => s.name === "libyaml")!);

FIXTURES["packages/ruby-compat/lib/bare-ref.ts"] = {
  input: `// vendor/libyaml/${libyaml}/src/emitter.c:281 and vendor/libyaml/0.2.4/src/emitter.c\n`,
  recited: `// vendor/libyaml/${libyaml}/src/emitter.c:281 and vendor/libyaml/${libyaml}/src/emitter.c\n`,
};

const TAG = "@inlinedFrom ActiveModel::API#initialize";

FIXTURES["packages/activerecord/lib/tagged.ts"] = {
  input: `/**\n * ${TAG} rails/v0.0.0/activemodel/lib/active_model/api.rb:80-84\n */\n`,
  recited: `/**\n * ${TAG} rails/${rails}/activemodel/lib/active_model/api.rb:80-84\n */\n`,
};

const REGEX_BEARING = "packages/parity/eslint/ruby-compat-needs-mri-citation.mjs";
const REGEX_SOURCE =
  "const CITATION = /vendor\\/ruby\\/([A-Za-z0-9_./+-]+):(\\d+)/g;\n// vendor/ruby/rational.c:1\n";

async function fixtureTree(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "vendor-recite-"));
  const files = { ...Object.fromEntries(Object.entries(FIXTURES).map(([p, f]) => [p, f.input])) };
  files[REGEX_BEARING] = REGEX_SOURCE;
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}

const PATHS = [...Object.keys(FIXTURES), REGEX_BEARING];

describe("vendor:recite", () => {
  it("rewrites an @inlinedFrom citation's version on a ref bump, without adding vendor/", () => {
    const cited = (version: string) =>
      ` * ${TAG} rails/${version}/activemodel/lib/active_model/api.rb:80-84`;
    expect(reciteText(cited("v8.0.2"), { rails: "v8.1.0" })).toBe(cited("v8.1.0"));
    expect(reciteText(cited("v8.1.0"), { rails: "v8.1.0" })).toBe(cited("v8.1.0"));
  });

  it("reads a commit pin as a version", () => {
    const commit = "c67f90eacac14e022b1f2c2e5ac559879581e9ff";
    const versions = { "html5lib-tests": commit };
    for (const root of ["vendor/html5lib-tests", "html5lib-tests"]) {
      const cited = (version: string) => `${root}/${version}/tree-construction`;
      expect(reciteText(cited(commit), versions)).toBe(cited(commit));
      expect(reciteText(cited("a".repeat(40)), versions)).toBe(cited(commit));
    }
    expect(reciteText("vendor/html5lib-tests/tokenizer", versions)).toBe(
      `vendor/html5lib-tests/${commit}/tokenizer`,
    );
  });

  it("rewrites a bare <source>/<version>/ citation, without adding vendor/", () => {
    const site = (version: string) =>
      `  ["I18n::Railtie", "rails/${version}/activesupport/lib/active_support/i18n_railtie.rb:10"],`;
    expect(reciteText(site("v8.0.5.2"), { rails: "v8.1.4.1" })).toBe(site("v8.1.4.1"));
    expect(reciteText(site("v8.1.4.1"), { rails: "v8.1.4.1" })).toBe(site("v8.1.4.1"));
    const notCitations =
      "@blazetrails/rails/v8.0.5.2/x github.com/rails/v8.0.5.2/x rails/activerecord/";
    expect(reciteText(notCitations, { rails: "v8.1.4.1" })).toBe(notCitations);
  });

  it("leaves a quoted <source>/<version>/ string that names no file alone", () => {
    const keys = `cache.read("flipper/v1/features"); cache.read("flipper/v1/feature/stats");`;
    expect(reciteText(keys, { flipper: "v1.5.1" })).toBe(keys);
    const interpolated = "cache.read(`flipper/v1/feature/${feature.key}`)";
    expect(reciteText(interpolated, { flipper: "v1.5.1" })).toBe(interpolated);
    expect(reciteText("`rails/v8.0.5.2/${file}`", { rails: "v8.1.4.1" })).toBe(
      "`rails/v8.1.4.1/${file}`",
    );
    expect(reciteText("read `rails/v8.0.5.2/`", { rails: "v8.1.4.1" })).toBe(
      "read `rails/v8.1.4.1/`",
    );
  });

  it("rewrites unversioned and stale citations and leaves versioned ones alone", async () => {
    const root = await fixtureTree();
    try {
      const changed = await recite(root, PATHS);
      expect(changed.sort()).toEqual([
        "docs/stale.md",
        "packages/activerecord/lib/tagged.ts",
        "packages/ruby-compat/lib/bare-ref.ts",
        "packages/ruby-compat/lib/unversioned.ts",
      ]);
      for (const [path, { recited }] of Object.entries(FIXTURES)) {
        expect(await readFile(join(root, path), "utf8")).toBe(recited);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("is idempotent: a second run changes nothing", async () => {
    const root = await fixtureTree();
    try {
      await recite(root, PATHS);
      expect(await recite(root, PATHS)).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("--check reports without writing", async () => {
    const root = await fixtureTree();
    try {
      expect((await recite(root, PATHS, { check: true })).length).toBe(4);
      for (const [path, { input }] of Object.entries(FIXTURES)) {
        expect(await readFile(join(root, path), "utf8")).toBe(input);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("leaves a regex-bearing file on the exclusion list alone", async () => {
    const root = await fixtureTree();
    try {
      expect(reciteText(REGEX_SOURCE)).not.toBe(REGEX_SOURCE);
      await recite(root, PATHS);
      expect(await readFile(join(root, REGEX_BEARING), "utf8")).toBe(REGEX_SOURCE);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("excludes every file that matches or builds a citation", () => {
    for (const path of [
      "packages/parity/eslint/ruby-compat-needs-mri-citation.mjs",
      "packages/parity/eslint/ruby-compat-needs-mri-citation.test.mjs",
      "packages/parity/test/api-compare/jsdoc-tag-line.test.ts",
      "packages/parity/lib/legacy-script-names.ts",
      "packages/parity/lib/vendor-fetch.ts",
      "packages/parity/test/vendor-fetch.test.ts",
      "vendor/sources.lock.json",
    ]) {
      expect(isExcluded(path), path).toBe(true);
    }
    for (const path of ["vendor/sources.ts", "vendor/sources.test.ts", "vendor/README.md"]) {
      expect(isExcluded(path), path).toBe(false);
    }
    for (const reason of Object.values(EXCLUDED)) expect(reason.trim()).not.toBe("");
  });

  it("names only sources vendor/sources.ts declares", () => {
    const text = "vendor/bundle/ruby/3.3.0 and vendor/rails/ and vendor/rack-test/lib/rack/test.rb";
    const rackTest = activeVersion(SOURCES.find((s) => s.name === "rack-test")!);
    expect(reciteText(text)).toBe(
      `vendor/bundle/ruby/3.3.0 and vendor/rails/ and vendor/rack-test/${rackTest}/lib/rack/test.rb`,
    );
  });

  it("every excluded file exists in the checkout", async () => {
    for (const path of Object.keys(EXCLUDED)) {
      const entry = await stat(join(REPO_ROOT, path));
      expect(path.endsWith("/") ? entry.isDirectory() : entry.size > 0, path).toBe(true);
    }
  });
});
