import { beforeAll, describe, expect, it } from "vitest";
import { parseDocument, type YAMLMap, type YAMLSeq } from "yaml";

import { SOURCES } from "../../vendor/sources.js";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { type IndexStory, loadStories } from "../stale-story-references.js";
import { resolveTasksDir } from "../tasks/cli.js";
import { COUPLED_PINS, declaredRanges } from "./coupled-pins.js";
import { manifests, readRoot, ROOT } from "./workspace.js";

const EVERY_TYPE = ["major", "minor", "patch"].map((type) => `version-update:semver-${type}`);

interface Entry {
  name: string;
  keys: string[];
  types: string[];
  comment: string;
}

/** The npm entry's ignores, each with the comment above it. */
function ignoresOf(text: string): Entry[] {
  const document = parseDocument(text);
  const npm = (document.get("updates") as YAMLSeq<YAMLMap>).items.find(
    (update) => update.get("package-ecosystem") === "npm",
  )!;
  const ignore = npm.get("ignore") as YAMLSeq<YAMLMap>;
  return ignore.items.map((item, i) => {
    const json = item.toJSON() as { "dependency-name": string; "update-types"?: string[] };
    return {
      name: json["dependency-name"],
      keys: Object.keys(json).sort(),
      types: [...(json["update-types"] ?? [])].sort(),
      comment: (item.commentBefore ?? (i === 0 ? ignore.commentBefore : null) ?? "").trim(),
    };
  });
}

/**
 * Whether `comment` names a story, an RFC or a vendored source that exists. A
 * landed story passes, so closing one never reds a PR that did not touch this.
 */
function namesHolder(comment: string, stories: readonly IndexStory[], rfcs: readonly string[]) {
  const story = /\bStory ([a-z0-9-]+)/i.exec(comment)?.[1];
  const rfc = /\bRFC (\d{4})\b/.exec(comment)?.[1];
  const source = /\bvendor\/([\w-]+)/.exec(comment)?.[1];
  return (
    stories.some(({ id }) => id === story) ||
    (rfc !== undefined && rfcs.some((dir) => dir.startsWith(`${rfc}-`))) ||
    SOURCES.some(({ name }) => name === source)
  );
}

const covers = (pattern: string, name: string): boolean =>
  pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : pattern === name;

describe("the npm entry of .github/dependabot.yml", () => {
  let ignores: Entry[];
  let stories: IndexStory[];
  let rfcs: string[];

  beforeAll(async () => {
    const tasks = resolveTasksDir(ROOT);
    ignores = ignoresOf(await readRoot(".github/dependabot.yml"));
    stories = await loadStories(tasks);
    rfcs = await getFs().readdir!(`${tasks}/rfcs`);
  }, 120_000);

  it("names what holds each ignored package", () => {
    const unheld = ignores.filter(({ comment }) => !namesHolder(comment, stories, rfcs));
    expect(unheld.map(({ name }) => name)).toEqual([]);
  });

  it("refuses an entry with no comment, or one that names nothing real", () => {
    const entries = ignoresOf(
      `updates:
  - package-ecosystem: npm
    ignore:
      - dependency-name: a
      # It breaks.
      - dependency-name: b
      # Story no-such-story.
      - dependency-name: c
      # Story playwright-smoke-fails.
      - dependency-name: d
`,
    );
    const known = [{ id: "playwright-smoke-fails", status: "ready" }];
    const held = entries.filter(({ comment }) => namesHolder(comment, known, []));
    expect(held.map(({ name }) => name)).toEqual(["d"]);
  });

  it("suppresses version updates only: every entry spells its update types", () => {
    expect(ignores.filter(({ keys }) => keys.join() !== "dependency-name,update-types")).toEqual(
      [],
    );
    expect(ignores.filter(({ types }) => types.length === 0)).toEqual([]);
  });

  it("ignores every coupled pin at every update type, and only them and prettier", async () => {
    const all = await manifests();
    const coupled = COUPLED_PINS.flatMap(({ matches }) => [...declaredRanges(all, matches).keys()]);
    const held = ignores.filter(({ types }) => types.join() === EVERY_TYPE.join());
    expect(
      ["prettier", ...coupled].filter((name) => !held.some((entry) => covers(entry.name, name))),
    ).toEqual([]);
    expect(
      held.filter(({ name }) => !["prettier", ...coupled].some((pin) => covers(name, pin))),
    ).toEqual([]);
  });
});
