import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractRuby, main } from "../lib/app-compare.js";
import { resolveLevels, type LevelsConfig } from "../lib/levels.js";
import type { App } from "../lib/load-config.js";
import { scaffoldFiles } from "../lib/scaffold.js";

const FIXTURES = path.join(import.meta.dirname, "fixtures/rspec");
const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;
const SPEC = "spec/models/book_spec.rb";

const appWith = (tests: LevelsConfig["tests"] = {}, port = "port"): App => ({
  name: "app",
  rubyRoot: path.join(FIXTURES, "rails"),
  tsRoot: path.join(FIXTURES, port),
  levels: resolveLevels({ tests }),
});

const namesIn = async (app: App): Promise<string[]> =>
  (await extractRuby(app))[SPEC].tests.map(({ name, line }) => `${line} ${name}`);

async function run(app: App): Promise<string[]> {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
  await main(app, ["--level", "tests"]);
  return lines;
}

describe.runIf(hasRuby)("an RSpec app", () => {
  afterEach(() => vi.restoreAllMocks());

  it("names each example by the titles of its groups, with shared examples expanded", async () => {
    expect(await namesIn(appWith())).toEqual([
      "8 Book #{is_expected.to validate_presence_of(:title)}",
      "9 Book #{is_expected.to belong_to(:shelf).with(…)}",
      "10 Book behaves like sluggable has a slug",
      "10 Book behaves like sluggable #to_param is the slug of its #{attribute}",
      "11 Book behaves like sluggable keeps the slug of a published book",
      "14 Book has a title",
      "16 Book behaves like a gem's record #{it_behaves_like a gem's record}",
      "24 Book #publish when the book has pages is published",
      "29 Book #publish when the book has pages publishes a #{state} book",
      "33 Book #publish when the book has pages it should behave like a price is in #{currency}",
      "37 Book #publish when the book is empty is not published",
      "38 Book #publish when the book is empty says why",
      "43 Book pages #{is_expected.to be_empty}",
    ]);
  });

  it("matches the describe and it titles of the port, joined the same way", async () => {
    expect(await run(appWith())).toEqual([
      "app tests: 7/14 (50.0%), 2/2 files ported, 1 of the rest skipped, 0 excluded",
      "  models: 7/14 (50.0%), 0 excluded",
      `  ${SPEC} → test/models/book.test.ts: 6/13`,
      `      - Book #{is_expected.to belong_to(:shelf).with(…)} (${SPEC}:9) [interpolated]`,
      `      - Book behaves like sluggable keeps the slug of a published book (${SPEC}:11)`,
      `      - Book has a title (${SPEC}:14)`,
      `      - Book behaves like a gem's record #{it_behaves_like a gem's record} (${SPEC}:16) [interpolated]`,
      `      - Book #publish when the book is empty is not published (${SPEC}:37) [skipped]`,
      `      - Book #publish when the book is empty says why (${SPEC}:38)`,
      `      - Book pages #{is_expected.to be_empty} (${SPEC}:43) [interpolated]`,
      "  test/models/book.test.ts: 1 test(s) with no Rails counterpart",
      "      + book #publish when the book is empty is published",
      "  test/models/page_test.rb → test/models/page.test.ts: 1/1",
    ]);
  });

  it("compares only an example's own title with nameJoin leaf", async () => {
    const app = appWith({ nameJoin: "leaf" });
    expect((await namesIn(app)).slice(3, 5)).toEqual([
      "10 is the slug of its #{attribute}",
      "11 keeps the slug of a published book",
    ]);
    const lines = await run(app);
    expect(lines).not.toContainEqual(expect.stringContaining("with no Rails counterpart"));
    expect(lines).toContain(`      - has a title (${SPEC}:14)`);
  });

  it("reads every test file as the framework the config names", async () => {
    const counts = async (framework: "minitest" | "rspec") =>
      Object.entries(await extractRuby(appWith({ framework }))).map(
        ([file, { tests }]) => `${file}: ${tests.length}`,
      );
    expect(await counts("minitest")).toEqual([
      "spec/models/book_spec.rb: 0",
      "spec/support/shared.rb: 0",
      "test/models/page_test.rb: 1",
    ]);
    expect(await counts("rspec")).toEqual([
      "spec/models/book_spec.rb: 13",
      "spec/support/shared.rb: 0",
      "test/models/page_test.rb: 0",
    ]);
  });

  it("ports a spec under spec/ when a Minitest file with tests has its place under test/", async () => {
    const mixed = (port: string): App => ({
      ...appWith(),
      rubyRoot: path.join(FIXTURES, "../mixed/rails"),
      tsRoot: path.join(FIXTURES, "../mixed", port),
    });
    expect((await run(mixed("port"))).slice(2)).toEqual([
      "  spec/models/book_spec.rb → spec/models/book.test.ts: 1/1",
      "  spec/models/page_spec.rb → test/models/page.test.ts: 1/1",
      "  test/models/book_test.rb → test/models/book.test.ts: 1/1",
    ]);
    const files = await scaffoldFiles(mixed("none"), await extractRuby(mixed("none")));
    expect(files["spec/models/book.test.ts"]).toContain('it.todo("is read")');
    expect(files["test/models/book.test.ts"]).toContain('it.todo("is sold")');
  });

  it("scaffolds the groups of a spec as describe blocks", async () => {
    const app = appWith({}, "none");
    const files = await scaffoldFiles(app, await extractRuby(app));
    expect(Object.keys(files)).toEqual(["test/models/book.test.ts", "test/models/page.test.ts"]);
    expect(files["test/models/book.test.ts"])
      .toContain(`  describe("behaves like sluggable", () => {
    it.todo("has a slug");
    describe("#to_param", () => {
      it.todo("is the slug of its #{attribute}");
    });
    it.todo("keeps the slug of a published book");
  });
  it.todo("has a title");
`);
  });
});

describe.runIf(hasRuby)("a Minitest app that uses describe and it", () => {
  afterEach(() => vi.restoreAllMocks());

  const BOOK = "test/models/book_test.rb";
  const specApp = (tests: LevelsConfig["tests"] = {}, port = "port"): App => ({
    ...appWith(tests),
    rubyRoot: path.join(FIXTURES, "../minitest/rails"),
    tsRoot: path.join(FIXTURES, "../minitest", port),
  });

  it("names each example by its nesting, and reads the other styles beside it", async () => {
    const files = await extractRuby(specApp());
    expect(files[BOOK].tests.map(({ name, line }) => `${line} ${name}`)).toEqual([
      "6 Book has a title",
      "13 Book #publish is published",
      "14 Book #publish it says when",
      "17 Book #publish publishes a #{state} book",
      "21 Book #publish #{_([ 1 ].map …).must_equal [ 1 ]}",
      "23 keeps its slug",
      "28 is sold",
      "31 is lent",
      "33 BookTest is read",
      "36 is hidden",
      "39 BookTest a draft is published",
    ]);
    expect(files["test/support/shared.rb"].tests.map(({ name }) => name)).toEqual(["shared"]);
  });

  it("matches an example by its nesting, and any other test by its title", async () => {
    expect((await run(specApp())).slice(3)).toEqual([
      `  ${BOOK} → test/models/book.test.ts: 5/11`,
      `      - Book #publish is published (${BOOK}:13) [skipped]`,
      `      - Book #publish it says when (${BOOK}:14)`,
      `      - Book #publish #{_([ 1 ].map …).must_equal [ 1 ]} (${BOOK}:21) [interpolated]`,
      `      - BookTest is read (${BOOK}:33)`,
      `      - is hidden (${BOOK}:36)`,
      `      - BookTest a draft is published (${BOOK}:39)`,
      "  test/models/book.test.ts: 1 test(s) with no Rails counterpart",
      "      + booktest is published",
      "  test/support/shared.rb → (no TS file): 0/1",
      "      - shared (test/support/shared.rb:3)",
    ]);
    const leaf = await run(specApp({ nameJoin: "leaf" }));
    expect(leaf).toContain(`  ${BOOK} → test/models/book.test.ts: 7/11`);
    expect(leaf).not.toContainEqual(expect.stringContaining("with no Rails counterpart"));
  });

  it("scaffolds both styles in their groups", async () => {
    const app = specApp({}, "none");
    const files = await scaffoldFiles(app, await extractRuby(app));
    expect(files["test/models/book.test.ts"]).toBe(`import { describe, it } from "vitest";

describe("Book", () => {
  it.todo("has a title");
  describe("#publish", () => {
    it.todo("is published");
    it.todo("it says when");
    it.todo("publishes a #{state} book");
    it.todo("#{_([ 1 ].map …).must_equal [ 1 ]}");
    it.todo("keeps its slug");
  });
});
describe("BookTest", () => {
  it.todo("is sold");
  it.todo("is lent");
  it.todo("is read");
  describe("a draft", () => {
    it.todo("is hidden");
    it.todo("is published");
  });
});
`);
  });
});
