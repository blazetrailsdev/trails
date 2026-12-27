import { describe, expect, it } from "vitest";
import { rubyFileToTs } from "../lib/conventions.js";
import {
  isPorted,
  rubyTestFileToTs,
  tsDeclaredMembers,
  type RubyMethod,
} from "../lib/app-compare.js";
import { interpolationPattern, matchTests, type TsTest } from "../lib/rspec.js";

const def = (owner: string, name: string, singleton = false): RubyMethod => ({
  owner,
  name,
  singleton,
  line: 1,
});

describe("app-compare", () => {
  it("maps app and lib paths to the port's layout", () => {
    expect(rubyFileToTs("app/models/book/accessable.rb")).toBe("app/models/book/accessable.ts");
    expect(rubyFileToTs("app/controllers/books/leaves/moves_controller.rb")).toBe(
      "app/controllers/books/leaves/moves-controller.ts",
    );
    expect(rubyFileToTs("lib/markdown_renderer.rb")).toBe("lib/markdown-renderer.ts");
  });

  it("maps a Ruby test file to its unit and system test spellings", () => {
    expect(rubyTestFileToTs("test/models/qr_code_link_test.rb")).toEqual([
      "test/models/qr-code-link.test.ts",
      "test/models/qr-code-link.system.test.ts",
    ]);
    expect(rubyTestFileToTs("packs/shop/spec/models/line_item_spec.rb")).toEqual([
      "packs/shop/test/models/line-item.test.ts",
      "packs/shop/test/models/line-item.system.test.ts",
      "packs/shop/spec/models/line-item.test.ts",
      "packs/shop/spec/models/line-item.spec.ts",
    ]);
  });

  it("ignores function locals and option keys", () => {
    const members = tsDeclaredMembers(
      `export class Book { save() { const title = 1; return this.update({ slug: title }); } }`,
      "book.ts",
    );
    expect(members.map((m) => m.name)).toEqual(["save"]);
    expect(isPorted(def("Book", "title"), members)).toBe(false);
    expect(isPorted(def("Book", "slug"), members)).toBe(false);
  });

  it("checks the static and instance sides", () => {
    const members = tsDeclaredMembers(
      `export class Book { static slugFor() {} title() {} }`,
      "book.ts",
    );
    expect(isPorted(def("Book", "slug_for", true), members)).toBe(true);
    expect(isPorted(def("Book", "slug_for"), members)).toBe(false);
    expect(isPorted(def("Book", "title", true), members)).toBe(false);
  });

  it("checks the owner where the file declares it", () => {
    const members = tsDeclaredMembers(
      `export class Book { title() {} }
       export const ClassMethods = { accessableOrPublished() {} };
       export const Accessable = defineModule({ isEditable() {}, [included](base) { base.scope("withEveryoneAccess", () => 1); } });`,
      "accessable.ts",
    );
    expect(isPorted(def("Book::Accessable", "editable?"), members)).toBe(true);
    expect(isPorted(def("Book::Accessable", "title"), members)).toBe(false);
    expect(isPorted(def("Book::Sluggable", "title"), members)).toBe(false);
    const single = tsDeclaredMembers(`export class Book { title() {} }`, "book.ts");
    expect(isPorted(def("Book::Sluggable", "title"), single)).toBe(true);
    expect(isPorted(def("Book::Accessable", "accessable_or_published", true), members)).toBe(true);
    expect(
      isPorted({ ...def("Book::Accessable", "with_everyone_access", true), scope: true }, members),
    ).toBe(true);
  });

  it("checks an owner exported by its whole name, and a ClassMethods module", () => {
    const owners = ["Box::A::Error", "Box::B::Error"];
    const source = "export class Error { reason() {} } export class BoxBError {}";
    const members = tsDeclaredMembers(source, "box.ts");
    const declared = ["Error", "BoxBError"];
    expect(isPorted(def("Box::A::Error", "reason"), members, declared, owners)).toBe(true);
    expect(isPorted(def("Box::B::Error", "reason"), members, declared, owners)).toBe(false);
    expect(isPorted(def("Box::B::Error", "reason"), members, ["Error"], owners)).toBe(true);
    const named = [...owners, "BoxBError"];
    expect(isPorted(def("Box::B::Error", "reason"), members, declared, named)).toBe(true);
    const taggable = tsDeclaredMembers("const ClassMethods = { taggedWith() {} };", "taggable.ts");
    expect(isPorted(def("Taggable::ClassMethods", "tagged_with"), taggable)).toBe(true);
  });

  it("matches each expansion of an interpolated test name", () => {
    const re = interpolationPattern("#{name} embed is allowed");
    expect(re.test("youtube (nocookie) embed is allowed")).toBe(true);
    expect(re.test("embeds are allowed")).toBe(false);
  });

  it("counts each title for one interpolated name, and none that another test has", () => {
    const port = (title: string, isPending = false): TsTest => ({ groups: "", title, isPending });
    const tests = ["saves", "#{x}", "saves #{x}", "saves #{y}"].map((name) => ({
      ...{ name, line: 1 },
      interpolated: name.includes("#"),
    }));
    const { statuses, extra } = matchTests(
      tests,
      [port("saves"), port("saves b", true), port("saves a"), port("loads")],
      false,
    );
    expect(statuses).toEqual(["matched", "matched", "matched", "skipped"]);
    expect(extra).toEqual([]);
    const [only] = matchTests(tests.slice(0, 2), [port("saves")], false).statuses.slice(1);
    expect(only).toBe("missing");
    const crossed = ["saves #{x}", "#{y} book"].map((name) => ({
      name,
      line: 1,
      interpolated: true,
    }));
    for (const titles of [
      ["saves book", "saves page"],
      ["saves page", "saves book"],
    ]) {
      const ported = titles.map((title) => port(title));
      expect(matchTests(crossed, ported, false).statuses).toEqual(["matched", "matched"]);
    }
  });
});
