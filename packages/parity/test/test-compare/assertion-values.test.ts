import { VALUE_BEARING_KINDS } from "@blazetrails/app-parity/test-compare/assertion-kinds";
import { describe, expect, it } from "vitest";
import { assertionValueMismatch } from "../../lib/test-compare/assertion-values.js";

describe("assertionValueMismatch", () => {
  it("returns null when both sides assert the same literal values", () => {
    expect(
      assertionValueMismatch(["assert_equal"], ["n:5"], ["toEqual"], ["n:5"], false),
    ).toBeNull();
  });

  it("flags a divergence when the literal expected values differ", () => {
    const deltas = assertionValueMismatch(["assert_equal"], ["n:5"], ["toEqual"], ["n:4"], false);
    expect(deltas).toEqual([{ kind: "equal", rails: ["n:5"], trails: ["n:4"] }]);
  });

  it("folds trails' colon-prefixed symbol spelling onto the Ruby symbol token", () => {
    // Ruby `assert_equal :short, …` extracts as `s:short`; trails spells the
    // same Symbol VALUE as the string `":short"`, which extracts as `s::short`.
    expect(
      assertionValueMismatch(["assert_equal"], ["s:short"], ["toBe"], ["s::short"], false),
    ).toBeNull();
    // A genuinely different symbol still diverges.
    expect(
      assertionValueMismatch(["assert_equal"], ["s:short"], ["toBe"], ["s::long"], false),
    ).toEqual([{ kind: "equal", rails: ["s:short"], trails: ["s:long"] }]);
  });

  it("folds a Ruby instance variable onto this.ivar", () => {
    const mismatch = (rails: string, trails: string) =>
      assertionValueMismatch(["assert_equal"], [`s:${rails}`], ["toEqual"], [`s:${trails}`], false);
    expect(mismatch("`@object.num` didn't change", "`this.object.num` didn't change")).toBeNull();
    expect(mismatch("`@object.num` didn't change", "`object.num` didn't change")).not.toBeNull();
    expect(mismatch("a@b.com", "athis.b.com")).not.toBeNull();
    expect(mismatch("@@ -1 @@", "@this. -1 @this.")).not.toBeNull();
  });

  it("folds a TOKEN_RENAMES file extension onto its trails spelling", () => {
    expect(
      assertionValueMismatch(["assert_equal"], ["s:schema.rb"], ["toBe"], ["s:schema.ts"], false),
    ).toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:called from x at /path/to/template.html.erb:2"],
        ["toEqual"],
        ["s:called from x at /path/to/template.html.tse:2"],
        false,
      ),
    ).toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:/path/to/template.html.erb"],
        ["toEqual"],
        ["s:/path/to/template.html.haml"],
        false,
      ),
    ).toEqual([
      {
        kind: "equal",
        rails: ["s:/path/to/template.html.tse"],
        trails: ["s:/path/to/template.html.haml"],
      },
    ]);
  });

  it("folds a kebab-case generator namespace onto the snake_case Rails spelling", () => {
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:active_record:fixjour"],
        ["toEqual"],
        ["s:active-record:fixjour"],
        false,
      ),
    ).toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:active_record:fixjour"],
        ["toEqual"],
        ["s:test-unit:fixjour"],
        false,
      ),
    ).toEqual([
      { kind: "equal", rails: ["s:activeRecord:fixjour"], trails: ["s:testUnit:fixjour"] },
    ]);
  });

  it("folds a kebab-case value onto the snake_case Rails token it translates", () => {
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:my_template"],
        ["toBe"],
        ["s:my-template"],
        false,
      ),
    ).toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:my_template"],
        ["toBe"],
        ["s:other-template"],
        false,
      ),
    ).toEqual([{ kind: "equal", rails: ["s:myTemplate"], trails: ["s:other-template"] }]);
  });

  it("folds a predicate name onto the Rails name it translates, and nothing else", () => {
    const mismatch = (rails: string, trails: string) =>
      assertionValueMismatch(["assert_equal"], [rails], ["toBe"], [trails], false);
    expect(mismatch("s:chant (if ritual?)", "s:chant (if isRitual)")).toBeNull();
    expect(mismatch("s:chant (if ritual?)", "s:chant (if isWet)")).not.toBeNull();
    expect(mismatch("s:chant (if ritual)", "s:chant (if isRitual)")).not.toBeNull();
  });

  it("folds a kebab path segment inside a URL onto its snake_case Rails spelling", () => {
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:http://test.host/users/sign_in.js"],
        ["toBe"],
        ["s:http://test.host/users/sign-in.js"],
        false,
      ),
    ).toBeNull();
  });

  it("folds a kebab digit segment onto its snake_case Rails spelling", () => {
    expect(
      assertionValueMismatch(["assert_equal"], ["s:oauth_2"], ["toBe"], ["s:oauth-2"], false),
    ).toBeNull();
  });

  it("still compares a hyphenated Rails literal verbatim", () => {
    expect(
      assertionValueMismatch(["assert_equal"], ["s:utf-8"], ["toBe"], ["s:utf8"], false),
    ).toEqual([{ kind: "equal", rails: ["s:utf-8"], trails: ["s:utf8"] }]);
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:content-type"],
        ["toBe"],
        ["s:contentType"],
        false,
      ),
    ).toEqual([{ kind: "equal", rails: ["s:content-type"], trails: ["s:contentType"] }]);
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:content-type"],
        ["toBe"],
        ["s:content-type"],
        false,
      ),
    ).toBeNull();
  });

  it("keeps the rails token rename inside a snake_case value", () => {
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:my_rails_app"],
        ["toBe"],
        ["s:my_trails_app"],
        false,
      ),
    ).toBeNull();
  });

  it("folds a snake_case attribute-name literal onto its camelCase spelling", () => {
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:author_name"],
        ["toEqual"],
        ["s:authorName"],
        false,
      ),
    ).toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:author_name"],
        ["toEqual"],
        ["s::authorName"],
        false,
      ),
    ).toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:author_name"],
        ["toEqual"],
        ["s:titleName"],
        false,
      ),
    ).toEqual([{ kind: "equal", rails: ["s:authorName"], trails: ["s:titleName"] }]);
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:is too short (minimum is 5 characters)"],
        ["toEqual"],
        ["s:is too short (minimum is 5 characters)"],
        false,
      ),
    ).toBeNull();
  });

  it("folds a Symbol argument in a rendered call onto its string spelling", () => {
    expect(
      assertionValueMismatch(
        ["assert_not_includes"],
        ["s:create_table(:users)"],
        ["not:toContain"],
        ['s:createTable("users")'],
        false,
      ),
    ).toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_not_includes"],
        ["s:create_table(:users)"],
        ["not:toContain"],
        ['s:createTable("posts")'],
        false,
      ),
    ).not.toBeNull();
    expect(
      assertionValueMismatch(
        ["assert_includes"],
        ["s:add_index(:users, :name)"],
        ["toContain"],
        ['s:addIndex("users", "name")'],
        false,
      ),
    ).toBeNull();
  });

  it("folds a snake_case name embedded in a sentence onto its camelCase spelling", () => {
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:Processing by Another::LogSubscribersController#with_fragment_cache as HTML"],
        ["toBe"],
        ["s:Processing by Another::LogSubscribersController#withFragmentCache as HTML"],
        false,
      ),
    ).toBeNull();
    // A different name in the same sentence still diverges.
    expect(
      assertionValueMismatch(
        ["assert_equal"],
        ["s:Processing by Another::LogSubscribersController#with_fragment_cache as HTML"],
        ["toBe"],
        ["s:Processing by Another::LogSubscribersController#withOtherCache as HTML"],
        false,
      ),
    ).not.toBeNull();
  });

  it("compares as an order-independent multiset per kind", () => {
    // Same two equality values, asserted in a different order → no divergence.
    expect(
      assertionValueMismatch(
        ["assert_equal", "assert_equal"],
        ["n:1", "n:2"],
        ["toEqual", "toEqual"],
        ["n:2", "n:1"],
        false,
      ),
    ).toBeNull();
  });

  it("normalizes Ruby nil to TS null and Ruby symbol to string", () => {
    // Both sides carry the same normalized tokens (x:nil, s:foo), so equal.
    expect(
      assertionValueMismatch(
        ["assert_equal", "assert_equal"],
        ["x:nil", "s:foo"],
        ["toEqual", "toEqual"],
        ["x:nil", "s:foo"],
        false,
      ),
    ).toBeNull();
  });

  it("distinguishes multisets whose tokens contain spaces (no join-delimiter collision)", () => {
    // `["s:a b"]` vs `["s:a", "b"]` — a naive join(" ") would read both as
    // "s:a b" and miss the divergence; the element-wise compare catches it.
    const deltas = assertionValueMismatch(["assert_equal"], ["s:a b"], ["toEqual"], ["s:a"], false);
    // Equal count (1 each), both literal, but different tokens → flagged.
    expect(deltas).toEqual([{ kind: "equal", rails: ["s:a b"], trails: ["s:a"] }]);
  });

  it("skips a kind when either side has a non-literal (null) expected value", () => {
    // Rails equality value is a non-literal (null) → can't statically compare;
    // the pair is not flagged even though trails asserts a concrete literal.
    expect(
      assertionValueMismatch(["assert_equal"], [null], ["toEqual"], ["n:4"], false),
    ).toBeNull();
  });

  it("skips a kind whose counts differ (owned by the kind histogram)", () => {
    expect(
      assertionValueMismatch(
        ["assert_equal", "assert_equal"],
        ["n:1", "n:2"],
        ["toEqual"],
        ["n:9"],
        false,
      ),
    ).toBeNull();
  });

  it("ignores non-value-bearing kinds (truthiness has no comparable value)", () => {
    expect(VALUE_BEARING_KINDS.has("truthy")).toBe(false);
    expect(assertionValueMismatch(["assert"], [null], ["toBeTruthy"], [null], false)).toBeNull();
  });

  it("compares the includes membership value", () => {
    const deltas = assertionValueMismatch(
      ["assert_includes"],
      ["s:a"],
      ["toContain"],
      ["s:b"],
      false,
    );
    expect(deltas).toEqual([{ kind: "includes", rails: ["s:a"], trails: ["s:b"] }]);
  });

  it("value-compares the same kind now that both sides have a live capture path", () => {
    // Rails `assert_same 5, x` (self-call, arg 0) vs trails `assertSame(4, x)`
    // (helper callee, arg 0). Previously same was excluded from VALUE_BEARING_KINDS
    // because the trails helper captured no value; it now does.
    expect(VALUE_BEARING_KINDS.has("same")).toBe(true);
    const deltas = assertionValueMismatch(["assert_same"], ["n:5"], ["assertSame"], ["n:4"], false);
    expect(deltas).toEqual([{ kind: "same", rails: ["n:5"], trails: ["n:4"] }]);
  });

  it("never flags an RFC 0088 Temporal-vs-Ruby-temporal expected value", () => {
    // `assert_equal Date.new(2001, 2, 3), …` vs
    // `expect(…).toEqual(Temporal.PlainDate.from("2001-02-03"))`: both extractors
    // emit `null` for a method call, so the kind is skipped and `date.value`
    // cannot rise for RFC 0088's intended shape. See the module header.
    expect(assertionValueMismatch(["assert_equal"], [null], ["toEqual"], [null], false)).toBeNull();
    // A one-sided capture is skipped too: the sides are not both fully literal.
    expect(
      assertionValueMismatch(["assert_equal"], [null], ["toEqual"], ["s:2001-02-03"], false),
    ).toBeNull();
  });

  it("returns null for a pending stub or missing kind data", () => {
    expect(
      assertionValueMismatch(["assert_equal"], ["n:5"], ["toEqual"], ["n:4"], true),
    ).toBeNull();
    expect(assertionValueMismatch(undefined, undefined, ["toEqual"], ["n:4"], false)).toBeNull();
  });

  it("folds whitespace for must_be_like, which squeezes both operands", () => {
    expect(
      assertionValueMismatch(
        ["must_be_like"],
        ['s:\n            SELECT id FROM "users"\n          '],
        ["toEqual"],
        ['s:SELECT id FROM "users"'],
        false,
      ),
    ).toBeNull();
  });

  it("still flags a must_be_like pair whose SQL actually differs", () => {
    expect(
      assertionValueMismatch(
        ["must_be_like"],
        ['s: SELECT id FROM "users" '],
        ["toEqual"],
        ['s:SELECT * FROM "users"'],
        false,
      ),
    ).toEqual([
      { kind: "equal", rails: ['s:SELECT id FROM "users"'], trails: ['s:SELECT * FROM "users"'] },
    ]);
  });

  it("re-pads a column-aligned table after the trails rename", () => {
    const rails =
      "          Prefix Verb URI\n      rails_blob GET  /rails/x\nrails_blob_proxy GET  /rails/y\n";
    const trails =
      "           Prefix Verb URI\n      trails_blob GET  /trails/x\ntrails_blob_proxy GET  /trails/y\n";
    expect(
      assertionValueMismatch(["assert_equal"], [`s:${rails}`], ["toBe"], [`s:${trails}`], false),
    ).toBe(null);
  });

  it("renames multi-line prose without re-padding it as a table", () => {
    const rails =
      "Can't initialize a new Rails application within the directory of another, please change to a non-Rails directory first.\nType 'rails' for help.\n";
    const trails =
      "Can't initialize a new Trails application within the directory of another, please change to a non-Trails directory first.\nType 'trails' for help.\n";
    expect(
      assertionValueMismatch(["assert_equal"], [`s:${rails}`], ["toBe"], [`s:${trails}`], false),
    ).toBe(null);
  });

  it("drops Propshaft's assets row from a Rails routes table", () => {
    const rails =
      "Prefix Verb URI      Controller#Action\n            /assets  Propshaft::Server\n rails GET  /rails/x rails#show\n";
    const trails = "Prefix Verb URI       Controller#Action\ntrails GET  /trails/x trails#show\n";
    expect(
      assertionValueMismatch(["assert_equal"], [`s:${rails}`], ["toBe"], [`s:${trails}`], false),
    ).toBe(null);
  });

  it("still reports a mis-padded cell inside a column with snake names", () => {
    const rails = "          Prefix Verb\n        new_post GET\nrails_blob_proxy GET\n";
    const trails = "           Prefix Verb\n        new_post GET\ntrails_blob_proxy GET\n";
    expect(
      assertionValueMismatch(["assert_equal"], [`s:${rails}`], ["toBe"], [`s:${trails}`], false),
    ).not.toBe(null);
  });

  it("still reports a table whose trailing blanks differ", () => {
    const rails = "Prefix Verb  \n rails GET\n";
    const trails = "Prefix Verb\ntrails GET\n";
    expect(
      assertionValueMismatch(["assert_equal"], [`s:${rails}`], ["toBe"], [`s:${trails}`], false),
    ).not.toBe(null);
  });

  it("still reports a table whose padding differs beyond the rename", () => {
    const rails = "Prefix Verb\n rails GET\n";
    const trails = "Prefix  Verb\n trails GET\n";
    expect(
      assertionValueMismatch(["assert_equal"], [`s:${rails}`], ["toBe"], [`s:${trails}`], false),
    ).not.toBe(null);
  });

  it("does not fold whitespace for an ordinary must_equal pair", () => {
    expect(
      assertionValueMismatch(["must_equal"], ["s:a  b"], ["toEqual"], ["s:a b"], false),
    ).toEqual([{ kind: "equal", rails: ["s:a  b"], trails: ["s:a b"] }]);
  });

  it("squeezes only the must_be_like operand, not a must_equal beside it", () => {
    expect(
      assertionValueMismatch(
        ["must_be_like", "must_equal"],
        ['s: SELECT id FROM "users" ', "s:a  b"],
        ["toEqual", "toEqual"],
        ['s:SELECT id FROM "users"', "s:a b"],
        false,
      ),
    ).toEqual([
      {
        kind: "equal",
        rails: ['s:SELECT id FROM "users"', "s:a  b"],
        trails: ['s:SELECT id FROM "users"', "s:a b"],
      },
    ]);
  });

  it("passes a mixed pair when the must_equal operand matches verbatim", () => {
    expect(
      assertionValueMismatch(
        ["must_be_like", "must_equal"],
        ['s:\n  SELECT id FROM "users"\n', "s:a  b"],
        ["toEqual", "toEqual"],
        ["s:a  b", 's:SELECT id FROM "users"'],
        false,
      ),
    ).toBeNull();
  });

  it("folds a trails schema-dump statement onto the Rails DSL line", () => {
    expect(
      assertionValueMismatch(
        ["assert_includes", "assert_includes"],
        [
          's:create_enum "mood", ["sad", "ok", "happy"]',
          's:t.enum "good_mood", null: false, enum_type: "mood"',
        ],
        ["toContain", "toContain"],
        [
          's:await ctx.createEnum("mood", ["sad","ok","happy"]);',
          's:t.enum("good_mood", { null: false, enumType: "mood" })',
        ],
        false,
      ),
    ).toBeNull();
  });

  it("folds the schema, table and foreign-key dump statements (schema_test.rb:1049-1098)", () => {
    expect(
      assertionValueMismatch(
        ["assert_includes", "assert_not_includes", "assert_includes"],
        [
          's:create_schema "test_schema"',
          's:create_table "public.authors"',
          's:add_foreign_key "test_schema.test_table2", "test_schema.test_table"',
        ],
        ["toContain", "not.toContain", "toContain"],
        [
          's:await ctx.createSchema("test_schema"',
          's:await ctx.createTable("public.authors"',
          's:await ctx.addForeignKey("test_schema.test_table2", "test_schema.test_table"',
        ],
        false,
      ),
    ).toBeNull();
  });

  it("still flags a folded dump statement whose values differ", () => {
    expect(
      assertionValueMismatch(
        ["assert_includes"],
        ['s:create_enum "mood", ["sad", "ok"]'],
        ["toContain"],
        ['s:await ctx.createEnum("mood", ["sad","okay"]);'],
        false,
      ),
    ).not.toBeNull();
  });

  it("folds a dumped comment and an unterminated dump-call prefix", () => {
    expect(
      assertionValueMismatch(
        ["assert_includes", "assert_not_includes"],
        [
          "s:# Note that some types may not work with other database engines.",
          's:create_enum "other_schema.mood"',
        ],
        ["toContain", "not.toContain"],
        [
          "s:// Note that some types may not work with other database engines.",
          's:await ctx.createEnum("other_schema.mood"',
        ],
        false,
      ),
    ).toBeNull();
  });

  it("does not fold dump spellings on the Rails side or outside the enum dump shapes", () => {
    expect(
      assertionValueMismatch(
        ["assert_includes", "assert_includes"],
        ["s:// Note that some types may not work with other database engines.", 's:t.string("x")'],
        ["toContain", "toContain"],
        ["s:# Note that some types may not work with other database engines.", 's:t.string "x"'],
        false,
      ),
    ).not.toBeNull();
  });

  it("does not fold a bare createEnum or a ctx-prefixed t.enum", () => {
    expect(
      assertionValueMismatch(
        ["assert_includes", "assert_includes"],
        ['s:create_enum "mood"', 's:t.enum "mood"'],
        ["toContain", "toContain"],
        ['s:createEnum("mood")', 's:await ctx.t.enum("mood")'],
        false,
      ),
    ).not.toBeNull();
  });

  it("reads Symbol.for as the Ruby Symbol and never as the String", () => {
    const compare = (rails: string, trails: string) =>
      assertionValueMismatch(["assert_equal"], [rails], ["toBe"], [trails], false);
    expect(compare("y:foo", "y:foo")).toBeNull();
    expect(compare("y:author_name", "y:author_name")).toBeNull();
    expect(compare("s:foo", "y:foo")).not.toBeNull();
    expect(compare("y:foo", "y:bar")).not.toBeNull();
  });

  it("keeps matching a bare or colon-kept string against a Ruby Symbol", () => {
    const compare = (rails: string, trails: string) =>
      assertionValueMismatch(["assert_equal"], [rails], ["toBe"], [trails], false);
    expect(compare("y:foo", "s:foo")).toBeNull();
    expect(compare("y:foo", "s::foo")).toBeNull();
  });
});
