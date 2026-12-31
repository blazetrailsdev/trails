import { describe, expect, it } from "vitest";

import { SOURCES } from "../../vendor/sources.js";
import type { UpstreamSource } from "@blazetrails/parity/vendored-sources";
import {
  holdOf,
  lockedGems,
  newerTags,
  npmMajors,
  type Report,
  render,
  run,
  sourceDrift,
  tagVersion,
} from "./drift.js";

const source = (name: string, ref: string, packages: string[] = []): UpstreamSource => ({
  name,
  origin: { type: "git", url: `https://example.com/${name}.git`, ref },
  packages: packages.map((p) => ({ name: p, libPath: "lib" })),
});

const LOCK = `GEM
  remote: https://rubygems.org/
  specs:
    bcrypt (3.1.22)
    mail (2.9.0)
      net-smtp
    nokogiri (1.19.7-x86_64-linux-gnu)
    dalli (4.3.3)

DEPENDENCIES
  mail (~> 2.8)
`;
const locks = [{ label: "Rails v1's Gemfile.lock", gems: lockedGems(LOCK) }];
const steps = (ref: string, tags: string[]) =>
  newerTags(ref, tags)?.map(({ step, tag }) => `${step} ${tag}`);

describe("newerTags", () => {
  it("names the newest release at each step", () => {
    expect(
      steps("v8.1.4.1", ["v8.1.4.1", "v8.1.4.2", "v8.1.5", "v8.2.0", "v9.0.0", "v8.0.9"]),
    ).toEqual(["patch v8.1.5", "minor v8.2.0", "major v9.0.0"]);
  });

  it.each([
    [
      "v3_3_11",
      ["v3_3_11", "v3_3_12", "v3_4_0_preview1", "v4.0.1"],
      ["patch v3_3_12", "major v4.0.1"],
    ],
    ["2.9.0", ["2.9.0", "2.9.1", "2.10.0.rc1", "2.10.0"], ["patch 2.9.1", "minor 2.10.0"]],
    ["vite_ruby@3.11.1", ["vite_rails@4.0.0", "vite_ruby@3.12.0"], ["minor vite_ruby@3.12.0"]],
    ["v0.9.24", ["v0.9.24", "v1.0.0.beta", "v1.0.0-beta.2"], []],
    ["1.13.1", ["v1.13.2"], ["patch v1.13.2"]],
    ["v0.5.0", ["v0.5", "v0.5.0"], []],
  ])("reads the tag shape of %s", (ref, tags, expected) => {
    expect(steps(ref, tags)).toEqual(expected);
  });

  it("reads a version from every ref in vendor/sources.ts but cbor's, html5lib-tests', surfguard's, omniauth-entra-id's and ember-cli-rails' commits", () => {
    const unread = SOURCES.filter((s) => tagVersion(s.origin.ref) === null).map((s) => s.name);
    expect(unread).toEqual([
      "cbor",
      "html5lib-tests",
      "surfguard",
      "omniauth-entra-id",
      "ember-cli-rails",
    ]);
  });
});

describe("holds", () => {
  it("holds a tag past the version the lock resolves, and frees one up to it", () => {
    const drift = sourceDrift(
      source("bcrypt-ruby", "v3.1.20", ["bcrypt"]),
      ["v3.1.20", "v3.1.21", "v3.1.22", "v3.1.23"],
      locks,
    );
    expect(drift.available.map((t) => t.tag)).toEqual(["v3.1.22"]);
    expect(drift.held.map((t) => t.tag)).toEqual(["v3.1.23"]);
    expect(drift.reason).toBe("Rails v1's Gemfile.lock resolves bcrypt (3.1.22)");
  });

  it("does not hold a pin already past the lock, nor Rails itself", () => {
    expect(holdOf(source("dalli", "v5.5.0"), locks)).toBeNull();
    expect(holdOf(source("rails", "v1.0.0"), locks)).toBeNull();
  });

  it("holds ruby at the MRI version the port cites", () => {
    const drift = sourceDrift(source("ruby", "v3_3_11"), ["v3_3_12"], []);
    expect(drift.available).toEqual([]);
    expect(drift.held.map((t) => t.tag)).toEqual(["v3_3_12"]);
    expect(drift.reason).toMatch(/^follows the MRI version the port cites, v3_3_/);
  });

  it("reads a platform gem's version, and no dependency line", () => {
    expect([...lockedGems(LOCK).entries()]).toEqual([
      ["bcrypt", "3.1.22"],
      ["mail", "2.9.0"],
      ["nokogiri", "1.19.7"],
      ["dalli", "4.3.3"],
    ]);
  });
});

describe("npmMajors", () => {
  it("lists a major behind any installed version, and leaves coupled pins out", () => {
    expect(
      npmMajors(
        {
          vite: { latest: "8.4.5" },
          eslint: { latest: "10.17.0" },
          "@37signals/lexxy": { latest: "1.0.4" },
        },
        new Map([
          ["vite", new Set(["8.0.0", "7.3.1"])],
          ["eslint", new Set(["10.16.0"])],
          ["@37signals/lexxy", new Set(["0.9.24"])],
        ]),
      ),
    ).toEqual([{ name: "vite", installed: ["7.3.1"], latest: "8.4.5" }]);
  });
});

describe("render", () => {
  const report: Report = {
    sources: [
      sourceDrift(source("gone", "v1.0.0"), new Error("Could not resolve host"), locks),
      sourceDrift(source("dalli", "v5.5.0"), ["v5.5.0", "v5.6.0"], locks),
      sourceDrift(source("mail", "2.9.0"), ["2.9.0", "2.9.1"], locks),
      sourceDrift(source("surfguard", "5".repeat(40)), [], locks),
    ],
    missingLocks: ["campfire"],
    outdated: { "@rails/actioncable": { latest: "8.2.0" }, typescript: { latest: "7.1.2" } },
    installed: new Map(),
    manifests: [
      { dir: "packages/a", json: { name: "a", dependencies: { "@rails/actioncable": "8.1.401" } } },
      { dir: ".", json: { name: "r", dependencies: { "typescript-5": "npm:typescript@5.9.3" } } },
    ],
    parsers: { repository: "o/trailmap", commit: "abc", moved: [] },
  };

  it("lists an unreachable source beside the others", () => {
    const text = render(report);
    expect(text).toContain("- gone: `Could not resolve host`");
    expect(text).toContain("| dalli | `v5.5.0` |  | `v5.6.0` |  |");
    expect(text).toContain(
      "| mail | `2.9.0` | `2.9.1` |  |  | Rails v1's Gemfile.lock resolves mail (2.9.0) |",
    );
    expect(text).toContain("- surfguard: pinned to a commit");
    expect(text).toContain("The Gemfile.lock of campfire could not be read");
    expect(text).toMatch(/\| `@rails\/actioncable` \| `8\.1\.401` \| `8\.2\.0` \| the `rails` ref/);
  });

  it("names the stats parsers trailmap changed, or why it could not be read", () => {
    const parsers = (moved: string[] | Error) =>
      render({ ...report, parsers: { ...report.parsers, moved } });
    expect(parsers(["a.ts"])).toContain("o/trailmap's main has changed `a.ts` since `abc`");
    expect(parsers(new Error("HTTP 503"))).toContain("could not be read: `HTTP 503`");
  });

  it("reads an npm: alias's latest under the real name", () => {
    expect(render(report)).toContain("| `npm:typescript@5.9.3` | `7.1.2` | RFC 0125");
  });

  it("still lists the Ruby sources when pnpm outdated fails", () => {
    const text = render({ ...report, outdated: new Error("registry down") });
    expect(text).toContain("`pnpm outdated` could not be read: `registry down`");
    expect(text).toContain("| dalli |");
  });
});

describe("run", () => {
  it("reports stderr when an accepted exit wrote no output", async () => {
    await expect(run("sh", ["-c", "printf 'E\\nx' >&2; exit 1"], [1])).rejects.toThrow("E\nx");
    expect(await run("sh", ["-c", "echo '{}'; exit 1"], [1])).toBe("{}\n");
  });
});
