import { describe, it, expect } from "vitest";
import type { CallSite, ClassInfo, MethodInfo, ParamInfo } from "@blazetrails/parity/types";
import { constructorSigsThroughSuperclass } from "../../lib/api-compare/compare.js";
import {
  comparableRubySites,
  foldReaderProcCalls,
  compareCallArgs,
  normalizeArg,
  normalizeArgs,
  callsOptionally,
  optionalCallsOf,
  pairCallSites,
  resolveCalleeSigs,
  VISIBILITY_PARAMS,
} from "../../lib/api-compare/call-args.js";

function site(name: string, args: string[], flags: string[] = []): CallSite {
  return { name, args, flags };
}

describe("normalizeArg", () => {
  it("camelizes identifiers", () => {
    expect(normalizeArg("id:join_str")).toBe("ref:joinStr");
  });

  it("collapses id: and call: into one ref: bucket", () => {
    expect(normalizeArg("call:table_name")).toBe(normalizeArg("id:table_name"));
  });

  it("reads Ruby new as constructor", () => {
    expect(normalizeArg("call:new")).toBe("ref:constructor");
    expect(normalizeArg("call:constructor")).toBe("ref:constructor");
  });

  it("reads Ruby self as this", () => {
    expect(normalizeArg("id:self")).toBe("ref:this");
  });

  it("keeps a Ruby ivar's sigil so its _ spelling can be told from a method's", () => {
    expect(normalizeArg("id:@ast")).toBe("ref:@ast");
    expect(normalizeArg("id:@@counter")).toBe("ref:counter");
  });

  it("reads a JS #-private field as the bare name", () => {
    expect(normalizeArg("id:#autoloads")).toBe("ref:autoloads");
  });

  it("pairs a Ruby ivar argument with its bare or _ spelling", () => {
    const ruby = site("foo", ["id:@options"]);
    expect(compareCallArgs(ruby, site("foo", ["id:options"])).verdict).toBe("match");
    expect(compareCallArgs(ruby, site("foo", ["id:_options"])).verdict).toBe("match");
    expect(compareCallArgs(ruby, site("foo", ["id:#options"])).verdict).toBe("match");
  });

  it("does not pair a Ruby method call with its _ spelling", () => {
    expect(
      compareCallArgs(site("foo", ["call:options"]), site("foo", ["id:_options"])).verdict,
    ).toBe("mismatch");
    expect(compareCallArgs(site("foo", ["id:options"]), site("foo", ["id:_options"])).verdict).toBe(
      "mismatch",
    );
  });

  it("keeps a name that merely starts with is", () => {
    expect(normalizeArg("id:is_valid")).toBe("ref:isValid");
    expect(normalizeArg("id:isolation_level")).toBe("ref:isolationLevel");
  });

  it("spells a symbol as its JS string", () => {
    expect(normalizeArg("sym:dump")).toBe("str:dump");
  });

  it("compares the colon-kept symbol spelling equal to the bare one", () => {
    expect(normalizeArg("str::dump")).toBe(normalizeArg("sym:dump"));
  });

  it("camelizes an identifier-shaped string", () => {
    expect(normalizeArg("str:join_str")).toBe("str:joinStr");
  });

  it("compares a non-identifier string byte-for-byte", () => {
    expect(normalizeArg("str: GROUP BY ")).toBe("str: GROUP BY ");
    expect(normalizeArg("str:AND ")).toBe("str:AND ");
    expect(normalizeArg("str:config/routes.rb")).toBe(normalizeArg("str:config/routes.ts"));
    expect(normalizeArg("str:layouts/application.html.erb")).toBe(
      normalizeArg("str:layouts/application.html.tse"),
    );
    expect(normalizeArg("str:x.rbs")).toBe("str:x.rbs");
  });

  it("canonicalizes an escape through literals.ts", () => {
    expect(normalizeArg("rstr::\\n")).toBe(normalizeArg("str:\n"));
  });

  it("decodes a Ruby string argument's source text before comparing it", () => {
    expect(normalizeArg(String.raw`rstr::\\`)).toBe(normalizeArg("str:\\"));
    expect(normalizeArg(String.raw`rstr::\\n`)).toBe(normalizeArg(String.raw`str:\n`));
    expect(normalizeArg(String.raw`rstr::\\n`)).not.toBe(normalizeArg("str:\n"));
    expect(normalizeArg(String.raw`rstr:':\n`)).toBe(normalizeArg(String.raw`str:\n`));
    expect(normalizeArg(String.raw`rstr:':\n`)).not.toBe(normalizeArg("str:\n"));
    expect(normalizeArg(String.raw`rstr::\e[0m`)).toBe(normalizeArg("str:\x1b[0m"));
    expect(normalizeArg(String.raw`rstr:%25q(:a\)b`)).toBe(normalizeArg("str:a)b"));
    expect(normalizeArg(String.raw`rsym::a\nb`)).toBe(normalizeArg("str:a\nb"));
    expect(normalizeArg(String.raw`rsym:':a\nb`)).toBe(normalizeArg(String.raw`str:a\nb`));
  });

  it("normalizes numbers through one numeric key", () => {
    expect(normalizeArg("num:1.0")).toBe("num:1");
    expect(normalizeArg("num:1_000")).toBe("num:1000");
  });

  it("passes booleans, nil and constants through", () => {
    expect(normalizeArg("bool:true")).toBe("bool:true");
    expect(normalizeArg("nil")).toBe("nil");
    expect(normalizeArg("const:Arel")).toBe("const:Arel");
  });

  it("normalizes kwargs keys and values, order-insensitively", () => {
    expect(normalizeArg("kwargs{inverse_of=sym:posts,auto_include=bool:true}")).toBe(
      normalizeArg("kwargs{autoInclude=bool:true,inverseOf=str:posts}"),
    );
  });

  it("is uncomparable for a numeric token it cannot parse", () => {
    expect(normalizeArg("num:123n")).toBeNull();
  });

  it("is uncomparable for an opaque descriptor", () => {
    for (const opaque of [
      "?",
      "array",
      "hash",
      "str-interp",
      "ternary",
      "binop:+",
      "unary:!id:x",
      "unary:~id:x",
      "unary:-id:x",
    ]) {
      expect(normalizeArg(opaque)).toBeNull();
    }
  });

  it("reads a negated infinity as NEGATIVE_INFINITY, and never as the positive one", () => {
    const ruby = normalizeArg("unary:-const:INFINITY");
    expect(ruby).toBe("num:-Infinity");
    expect(normalizeArg("unary:-const:Infinity")).toBe(ruby);
    expect(normalizeArg("const:NEGATIVE_INFINITY")).toBe(ruby);
    expect(normalizeArg("const:Infinity")).not.toBe(ruby);
    expect(normalizeArg("unary:-const:LIMIT")).toBeNull();
    expect(
      compareCallArgs(site("clamp", ["unary:-const:INFINITY"]), site("clamp", ["const:Infinity"])),
    ).toMatchObject({ verdict: "mismatch", class: "shape" });
  });

  it("is uncomparable for an opaque descriptor nested inside kwargs", () => {
    expect(normalizeArg("kwargs{scope=?}")).toBeNull();
    expect(normalizeArg("kwargs{on=array}")).toBeNull();
    expect(normalizeArg("kwargs{opts=kwargs{k=str-interp}}")).toBeNull();
  });

  it("unescapes a descriptor delimiter inside a string value", () => {
    expect(normalizeArg("str:%2C ")).toBe("str:, ");
    expect(normalizeArg("str:a%3Db%7Bc%7Dd")).toBe("str:a=b{c}d");
    expect(normalizeArg("str:100%25")).toBe("str:100%");
  });

  it("splits kwargs on the delimiters a string value does not carry", () => {
    expect(normalizeArg("kwargs{last_word_connector=str:%2C or ,sep=str:a%3Db%7Bc%7Dd}")).toBe(
      "kwargs{lastWordConnector=str:, or ,sep=str:a=b{c}d}",
    );
  });

  it("is uncomparable for a double-splat kwarg", () => {
    expect(normalizeArg("kwargs{**splat}")).toBeNull();
  });
});

describe("normalizeArgs", () => {
  it("is uncomparable when any member is opaque", () => {
    expect(normalizeArgs(["id:x", "?"])).toBeNull();
    expect(normalizeArgs(["id:x", "sym:foo"])).toEqual(["ref:x", "str:foo"]);
  });
});

describe("compareCallArgs colon-kept Symbol spelling", () => {
  // has_many_association.rb#handle_dependency
  // `errors.add(:base, :"restrict_dependent_destroy.has_many", record: …)`.
  it("reads a colon-kept TS string as the Ruby Symbol of the same name", () => {
    expect(
      compareCallArgs(
        site("add", ["sym:base", "sym:restrict_dependent_destroy.has_many"]),
        site("add", ["str:base", "str::restrict_dependent_destroy.has_many"]),
      ).verdict,
    ).toBe("match");
  });

  it("credits a kebab-case lookup key at a Ruby Symbol of the same name", () => {
    expect(
      compareCallArgs(
        site("scrub!", ["sym:newline_block_elements"]),
        site("scrub!", ["str:newline-block-elements"]),
      ).verdict,
    ).toBe("match");
  });

  it("compares a kebab-case string at a Ruby String exactly", () => {
    expect(
      compareCallArgs(site("get", ["str:x_forwarded_for"]), site("get", ["str:x-forwarded-for"]))
        .verdict,
    ).toBe("mismatch");
  });

  it("credits a kebab-case segment of a path join", () => {
    const ruby = site("join", ["str:tmp", "str:letter_opener"]);
    expect(compareCallArgs(ruby, site("join", ["str:tmp", "str:letter-opener"])).verdict).toBe(
      "match",
    );
    expect(compareCallArgs(ruby, site("join", ["str:tmp", "str:letter-closer"])).verdict).toBe(
      "mismatch",
    );
  });

  it("credits a kebab-case task name at a rails_command String", () => {
    const ruby = site("rails_command", ["str:active_storage:update"]);
    const at = (name: string) => compareCallArgs(ruby, site("railsCommand", [`str:${name}`]));
    expect(at("active-storage:update").verdict).toBe("match");
    expect(at("active-storage:install").verdict).toBe("mismatch");
  });

  it("credits a kebab-case generator name at an invoke String", () => {
    const ruby = site("invoke", ["str:flipper:active_record"]);
    const at = (name: string) => compareCallArgs(ruby, site("invoke", [`str:${name}`]));
    expect(at("flipper:active-record").verdict).toBe("match");
    expect(at("flipper:update").verdict).toBe("mismatch");
  });

  it("compares the separator of an Array join exactly", () => {
    expect(compareCallArgs(site("join", ["str:a_b"]), site("join", ["str:a-b"])).verdict).toBe(
      "mismatch",
    );
  });

  it("reads Symbol.for as the Ruby Symbol of the same name, and never as a String", () => {
    const form = site("add", ["sym:base"]);
    expect(compareCallArgs(site("add", ["sym:base"]), form).verdict).toBe("match");
    expect(compareCallArgs(site("add", ["sym:other"]), form).verdict).toBe("mismatch");
    expect(compareCallArgs(site("add", ["str:base"]), form).verdict).toBe("mismatch");
  });

  it("reads Symbol.for in a keyword argument the same way", () => {
    const form = site("add", ["kwargs{type=sym:base}"]);
    expect(compareCallArgs(site("add", ["kwargs{type=sym:base}"]), form).verdict).toBe("match");
    expect(compareCallArgs(site("add", ["kwargs{type=str:base}"]), form).verdict).toBe("mismatch");
  });

  it("strips the colon in one direction only", () => {
    expect(compareCallArgs(site("add", ["str::a.b"]), site("add", ["str:a.b"])).verdict).toBe(
      "mismatch",
    );
  });
});

describe("compareCallArgs gem manifest", () => {
  // plugin_generator.rb:53-63 `template "Gemfile"` / `template "%name%.gemspec"`.
  it("reads a Gemfile as the npm manifest the port writes", () => {
    for (const ts of ["str:package.json", "str:pnpm-workspace.yaml"]) {
      expect(
        compareCallArgs(site("template", ["str:Gemfile"]), site("template", [ts])).verdict,
      ).toBe("match");
    }
  });

  it("reads a gemspec as package.json only", () => {
    expect(
      compareCallArgs(
        site("template", ["str:%name%.gemspec"]),
        site("template", ["str:package.json"]),
      ).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(
        site("template", ["str:%name%.gemspec"]),
        site("template", ["str:pnpm-workspace.yaml"]),
      ).verdict,
    ).toBe("mismatch");
  });

  it("does not read the npm manifest as a gem manifest", () => {
    expect(
      compareCallArgs(site("template", ["str:package.json"]), site("template", ["str:Gemfile"]))
        .verdict,
    ).toBe("mismatch");
  });
});

describe("compareCallArgs constant-shaped send", () => {
  it("reads a send of an all-caps method as the property read the port writes", () => {
    expect(
      compareCallArgs(site("handle", ["call:GET"]), site("handle", ["const:GET"])).verdict,
    ).toBe("match");
  });

  it("does not read it as another constant, or a constant as a send", () => {
    expect(
      compareCallArgs(site("handle", ["call:GET"]), site("handle", ["const:POST"])).verdict,
    ).toBe("mismatch");
    expect(
      compareCallArgs(site("handle", ["const:GET"]), site("handle", ["call:GET"])).verdict,
    ).toBe("mismatch");
  });
});

describe("compareCallArgs marked method-name Symbol", () => {
  // strong_parameters.rb:911 `return to_enum(:transform_keys!) unless block_given?`.
  it("reads a bang-named Symbol as the TS spelling of that method", () => {
    expect(
      compareCallArgs(
        site("to_enum", ["sym:transform_keys!"]),
        site("to_enum", ["str:transformKeysBang"]),
      ).verdict,
    ).toBe("match");
  });

  it("still mismatches a different method's name", () => {
    expect(
      compareCallArgs(
        site("to_enum", ["sym:transform_keys!"]),
        site("to_enum", ["str:transformKeys"]),
      ).verdict,
    ).toBe("mismatch");
  });
});

describe("compareCallArgs to_s and reserved-word locals", () => {
  // postgresql/schema_statements.rb:436-437 `clear_data_source_cache!(table_name.to_s)`.
  it("reads a Ruby to_s argument as the TS toString call", () => {
    expect(
      compareCallArgs(
        site("clear_data_source_cache!", ["call:to_s"]),
        site("clearDataSourceCache", ["call:toString"]),
      ).verdict,
    ).toBe("match");
  });

  it("reads a Ruby to_s argument as a TS value already held as a string", () => {
    expect(
      compareCallArgs(site("remove_index", ["call:to_s"]), site("removeIndex", ["id:tableName"]))
        .verdict,
    ).toBe("match");
  });

  // abstract/schema_statements.rb#change_column_null(table_name, column_name, null, default).
  it("reads a reserved Ruby name as the same name with a trailing underscore", () => {
    expect(
      compareCallArgs(
        site("change_column_null", ["id:table_name", "id:null", "id:default"]),
        site("changeColumnNull", ["id:tableName", "id:null_", "id:default_"]),
      ).verdict,
    ).toBe("match");
  });

  // metal/conditional_get.rb:137 `fresh_when(..., public: false, ...)`.
  it("reads a strict-mode reserved Ruby name as the same name with a trailing underscore", () => {
    expect(
      compareCallArgs(site("combine_etags", ["id:public"]), site("combineEtags", ["id:public_"]))
        .verdict,
    ).toBe("match");
  });

  // metal/conditional_get.rb:294 `merge!(public: options.delete(:public))`.
  it("reads a nested Ruby call as its receiver-keyed ruby-compat export", () => {
    expect(
      compareCallArgs(site("fetch", ["call:delete"]), site("fetch", ["call:hashDelete"])).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(site("fetch", ["call:delete"]), site("fetch", ["call:remove"])).verdict,
    ).not.toBe("match");
  });

  // vendor/ruby-jwt/v3.3.2/lib/jwt/jwk/key_finder.rb:62 `Set.new(@jwks_loader.call(key_field => kid))`.
  it("reads a nested Ruby call as its ruby-compat Kernel callee", () => {
    expect(
      compareCallArgs(site("new", ["call:call"]), site("new", ["call:rbProcCall"])).verdict,
    ).toBe("match");
  });

  // connection_handling.rb:51 `config_or_env ||= DEFAULT_ENV.call.to_sym`.
  it("reads a Ruby to_sym argument as a TS value already held as a string", () => {
    expect(
      compareCallArgs(
        site("establish_connection", ["call:to_sym"]),
        site("establishConnection", ["id:environment"]),
      ).verdict,
    ).toBe("match");
  });

  // connection_handling.rb:103 `establish_connection(db_config, …, shard: shard.to_sym)`.
  it("reads a Ruby to_sym nested inside kwargs the same way", () => {
    expect(
      compareCallArgs(
        site("connected_to", ["kwargs{shard=call:to_sym}"]),
        site("connectedTo", ["kwargs{shard=id:shardKey}"]),
      ).verdict,
    ).toBe("match");
  });

  it("still reports a genuine rename of a kwargs value", () => {
    const result = compareCallArgs(
      site("connected_to", ["kwargs{shard=id:shard}"]),
      site("connectedTo", ["kwargs{shard=id:shardKey}"]),
    );
    expect(result.verdict).toBe("mismatch");
  });

  // associations/association.rb:250 `strict_loading_violation!(owner: owner.class, …)`.
  it("classes a kwargs value that differs only by its ref as naming", () => {
    const result = compareCallArgs(
      site("strict_loading_violation!", ["kwargs{owner=id:class,reflection=id:reflection}"]),
      site("strictLoadingViolationBang", ["kwargs{owner=id:constructor,reflection=id:reflection}"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.verdict === "mismatch" && result.class).toBe("naming");
  });

  it("keeps a kwargs pair with a changed key or literal as shape", () => {
    const result = compareCallArgs(
      site("strict_loading_violation!", ["kwargs{owner=id:class,mode=sym:all}"]),
      site("strictLoadingViolationBang", ["kwargs{owner=id:constructor,mode=sym:none}"]),
    );
    expect(result.verdict === "mismatch" && result.class).toBe("shape");
  });

  it("keeps the same refs swapped between two kwargs keys as shape", () => {
    const result = compareCallArgs(
      site("strict_loading_violation!", ["kwargs{owner=id:a,reflection=id:b}"]),
      site("strictLoadingViolationBang", ["kwargs{owner=id:b,reflection=id:a}"]),
    );
    expect(result.verdict === "mismatch" && result.class).toBe("shape");
  });

  it("still reports a genuine rename of a non-reserved name", () => {
    const result = compareCallArgs(
      site("change_column_null", ["id:column_name"]),
      site("changeColumnNull", ["id:columnName_"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("naming");
  });
});

describe("compareCallArgs built-in receiver as argument 1", () => {
  it("reads the TS first argument as the Ruby receiver for a core-ext", () => {
    // reflection.rb:454 `name.to_s.camelize` → `camelize(name)`.
    expect(compareCallArgs(site("camelize", []), site("camelize", ["id:name"])).verdict).toBe(
      "match",
    );
    // model_schema.rb:479 `columns_hash.values`.
    expect(compareCallArgs(site("values", []), site("values", ["id:columnsHash"])).verdict).toBe(
      "match",
    );
  });

  it("compares the remaining arguments pairwise", () => {
    expect(
      compareCallArgs(site("pluralize", ["num:2"]), site("pluralize", ["id:word", "num:2"]))
        .verdict,
    ).toBe("match");
    expect(
      compareCallArgs(site("pluralize", ["num:2"]), site("pluralize", ["id:word", "num:3"]))
        .verdict,
    ).toBe("mismatch");
  });

  it("leaves a Rails-defined method's explicit host argument flagged", () => {
    // The `call-args-ar-host-param-*` divergence: the settled idiom is a
    // `this`-typed function, so `Klass.polymorphicName()` is the port.
    const result = compareCallArgs(
      site("polymorphic_name", []),
      site("polymorphicName", ["id:klass"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("still flags a genuine extra argument past the receiver", () => {
    expect(
      compareCallArgs(site("camelize", []), site("camelize", ["id:name", "bool:false"])).verdict,
    ).toBe("mismatch");
  });

  it("compares a SIMPLE recorded receiver against TS argument 1", () => {
    const ruby = { ...site("camelize", []), recv: "id:name" };
    expect(compareCallArgs(ruby, site("camelize", ["id:name"])).verdict).toBe("match");
    const mismatched = compareCallArgs(ruby, site("camelize", ["id:other"]));
    expect(mismatched.verdict).toBe("mismatch");
    expect(mismatched.class).toBe("naming");
  });

  it("keeps the strip for a CHAINED receiver", () => {
    // reflection.rb:454 `name.to_s.camelize` — the extractor describes the
    // receiver as the inner call, which the port has no spelling for.
    const ruby = { ...site("camelize", []), recv: "call:to_s" };
    expect(compareCallArgs(ruby, site("camelize", ["id:name"])).verdict).toBe("match");
  });

  it("strips the chained receiver of Hash#merge!", () => {
    const kwargs = "kwargs{count=id:option_value,value=id:value}";
    const ruby = { ...site("merge!", [kwargs]), recv: "call:except" };
    expect(compareCallArgs(ruby, site("mergeBang", ["call:except", kwargs])).verdict).toBe("match");
    expect(
      compareCallArgs(ruby, site("mergeBang", ["call:except", "id:extra", kwargs])).verdict,
    ).toBe("mismatch");
  });

  it("strips the chained receiver of Enumerable#index_with", () => {
    // access.rb:9 `methods.flatten.index_with { |method| public_send(method) }`,
    // ported as `indexWith(methods.flat(), (method) => …)`.
    const ruby = { ...site("index_with", [], ["block"]), recv: "call:flatten" };
    expect(compareCallArgs(ruby, site("indexWith", ["call:flat"])).verdict).toBe("match");
    expect(compareCallArgs(ruby, site("indexWith", ["call:flat", "id:extra"])).verdict).toBe(
      "mismatch",
    );
  });

  it("strips the chained receiver of Array#extract!", () => {
    // join_association.rb:60 `nodes.children.extract! { |node| … }`, ported as
    // `extractBang(nodes.children, (node) => …)`.
    const ruby = { ...site("extract!", [], ["block"]), recv: "call:children" };
    expect(compareCallArgs(ruby, site("extractBang", ["call:children"])).verdict).toBe("match");
    expect(compareCallArgs(ruby, site("extractBang", ["call:children", "id:extra"])).verdict).toBe(
      "mismatch",
    );
  });
});

describe("compareCallArgs Regexp flag argument", () => {
  // parameter_filter.rb:121 `Regexp.new(strings.join("|"), true)`, ported as
  // `new RegExp(strings.join("|"), "i")`.
  const regexpNew = (args: string[]): CallSite => ({
    ...site("new", args),
    recv: "const:Regexp",
  });

  it("reads Ruby's ignore-case boolean as the JS i flag", () => {
    expect(
      compareCallArgs(
        regexpNew(["call:join", "bool:true"]),
        site("constructor", ["call:join", "str:i"]),
      ).verdict,
    ).toBe("match");
  });

  it("reads Regexp::IGNORECASE the same way", () => {
    expect(
      compareCallArgs(
        regexpNew(["id:source", "const:Regexp::IGNORECASE"]),
        site("constructor", ["id:source", "str:i"]),
      ).verdict,
    ).toBe("match");
  });

  it("reads Regexp::MULTILINE as the JS s flag", () => {
    expect(
      compareCallArgs(
        regexpNew(["id:source", "const:Regexp::MULTILINE"]),
        site("constructor", ["id:source", "str:s"]),
      ).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(
        regexpNew(["id:source", "const:Regexp::MULTILINE"]),
        site("constructor", ["id:source", "str:m"]),
      ).verdict,
    ).toBe("mismatch");
  });

  it("compares flag strings letter-set-wise", () => {
    expect(
      compareCallArgs(
        regexpNew(["id:source", "str:im"]),
        site("constructor", ["id:source", "str:mi"]),
      ).verdict,
    ).toBe("match");
  });

  it("still flags a dropped flag argument", () => {
    expect(
      compareCallArgs(regexpNew(["call:join", "bool:true"]), site("constructor", ["call:join"]))
        .verdict,
    ).toBe("mismatch");
  });

  it("scopes the equivalence to Regexp construction", () => {
    const result = compareCallArgs(
      site("match_filter", ["id:source", "bool:true"]),
      site("matchFilter", ["id:source", "str:i"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("skips a site whose flag argument is an OR of option constants", () => {
    // extract-ruby-api.rb:2580 describes `Regexp::IGNORECASE | Regexp::MULTILINE`
    // as the bare `binop:|`, an OPAQUE descriptor — the operands are gone, so
    // the site is uncomparable rather than a mismatch.
    const result = compareCallArgs(
      regexpNew(["id:source", "binop:|"]),
      site("constructor", ["id:source", "str:is"]),
    );
    expect(result.verdict).toBe("skip");
    expect(result.reason).toBe("opaqueRubyArg");
  });

  it("scopes the equivalence to the flag position", () => {
    expect(compareCallArgs(regexpNew(["bool:true"]), site("constructor", ["str:i"])).verdict).toBe(
      "mismatch",
    );
  });
});

describe("compareCallArgs ported-private receiver argument", () => {
  const required = (name: string, type?: string): ParamInfo => ({ name, kind: "required", type });

  // calculations.rb:438 `select_for_count` on implicit self, ported as
  // `selectForCount(rel)` in relation/calculations.ts.
  it("drops a leading receiver the callee declares", () => {
    expect(
      compareCallArgs(site("select_for_count", []), site("selectForCount", ["id:rel"]), undefined, [
        [required("rel", "CalculationRelation")],
      ]).verdict,
    ).toBe("match");
  });

  it("reads a `_`-prefixed receiver parameter as the same receiver", () => {
    expect(
      compareCallArgs(
        site("distinct_select?", ["id:column_name"]),
        site("isDistinctSelect", ["id:rel", "id:columnName"]),
        undefined,
        [[required("_rel", "CalculationRelation"), required("columnName")]],
      ).verdict,
    ).toBe("match");
  });

  // calculations.rb:402 `type_cast_pluck_values(result, columns)`, ported as
  // `typeCastPluckValues(result, columns, this)` — the `this` wins the position
  // over the receiver-TYPED leading `result: Result`.
  it("drops a trailing `this` receiver rather than a receiver-typed value argument", () => {
    expect(
      compareCallArgs(
        site("type_cast_pluck_values", ["id:result", "id:columns"]),
        site("typeCastPluckValues", ["id:result", "id:columns", "id:this"]),
        undefined,
        [[required("result", "Result"), required("columns"), required("rel", "Relation")]],
      ).verdict,
    ).toBe("match");
  });

  // request_forgery_protection.rb:519 `compare_with_real_token masked_token`,
  // whose port keeps Rails' defaulted `session = nil`.
  it("drops the receiver when the site omits the callee's trailing optional parameters", () => {
    expect(
      compareCallArgs(
        site("compare_with_real_token", ["id:masked_token"]),
        site("compareWithRealToken", ["id:controller", "id:maskedToken"]),
        undefined,
        [
          [
            required("controller", "CsrfController"),
            required("token", "Buffer"),
            { name: "session", kind: "optional", default: "..." },
          ],
        ],
      ).verdict,
    ).toBe("match");
  });

  it("keeps flagging an extra argument the callee declares as a value", () => {
    expect(
      compareCallArgs(
        site("select_for_count", []),
        site("selectForCount", ["id:name"]),
        undefined,
        [[required("name")]],
      ).verdict,
    ).toBe("mismatch");
  });

  it("compares rather than drops the receiver when Ruby names one", () => {
    expect(
      compareCallArgs(
        { ...site("select_for_count", []), recv: "id:other" },
        site("selectForCount", ["id:rel"]),
        undefined,
        [[required("rel", "CalculationRelation")]],
      ).verdict,
    ).toBe("mismatch");
  });
});

describe("compareCallArgs kwargs-lead nil padding", () => {
  const optional = (name: string): ParamInfo => ({ name, kind: "optional", default: "..." });
  const required = (name: string): ParamInfo => ({ name, kind: "required" });
  const rubyCall = site("data_source_sql", ["kwargs{type=str:BASE TABLE}"]);
  const tsCall = site("dataSourceSql", ["nil", "kwargs{type=str:BASE TABLE}"]);
  const sig = [optional("name"), optional("options")];

  it("ignores the padding when the callee declares the skipped positional optional", () => {
    expect(compareCallArgs(rubyCall, tsCall, undefined, [sig]).verdict).toBe("match");
  });

  it("still flags the padding when the callee requires the padded parameter", () => {
    const valued = [required("name"), optional("options")];
    expect(compareCallArgs(rubyCall, tsCall, undefined, [valued]).verdict).toBe("mismatch");
  });

  it("does not fire without a callee signature to prove the padding inert", () => {
    expect(compareCallArgs(rubyCall, tsCall).verdict).toBe("mismatch");
  });

  it("does not fire for a non-nil argument ahead of the kwargs", () => {
    const valued = site("dataSourceSql", ["id:name", "kwargs{type=str:BASE TABLE}"]);
    expect(compareCallArgs(rubyCall, valued, undefined, [sig]).verdict).toBe("mismatch");
  });

  it("does not fire when Ruby passes no kwargs", () => {
    expect(compareCallArgs(site("data_source_sql", []), tsCall, undefined, [sig]).verdict).toBe(
      "mismatch",
    );
  });
});

describe("compareCallArgs block-tail nil padding", () => {
  const optional = (name: string): ParamInfo => ({ name, kind: "optional", default: "..." });
  const required = (name: string): ParamInfo => ({ name, kind: "required" });
  // sqlite3_adapter.rb:561 `alter_table(table_name, foreign_keys = …,
  // check_constraints = …, **options)`, called as `alter_table(t) do |d| … end`.
  const rubyCall = site("alter_table", ["id:table_name"], ["block"]);
  const tsCall = site("alterTable", ["id:tableName", "nil", "nil", "nil"], ["block"]);
  const sig = [
    required("tableName"),
    optional("overrideForeignKeys"),
    optional("overrideCheckConstraints"),
    optional("options"),
    optional("block"),
  ];

  it("ignores the padding when the callee defaults every padded parameter", () => {
    expect(compareCallArgs(rubyCall, tsCall, undefined, [sig]).verdict).toBe("match");
  });

  it("still flags the padding when the callee treats a padded parameter as a value", () => {
    const valued = [...sig];
    valued[2] = required("overrideCheckConstraints");
    expect(compareCallArgs(rubyCall, tsCall, undefined, [valued]).verdict).toBe("mismatch");
  });

  it("does not fire without a callee signature to prove the padding inert", () => {
    expect(compareCallArgs(rubyCall, tsCall).verdict).toBe("mismatch");
  });

  it("resolves a callee the calling package does not declare from a dependency package", () => {
    const ruby = site("instrument", ["str:redirect.action_dispatch"], ["block"]);
    const ts = site("instrument", ["str:redirect.action_dispatch", "nil"], ["block"]);
    const inDeps = [[required("name"), optional("payload"), optional("block")]];
    expect(compareCallArgs(ruby, ts, undefined, resolveCalleeSigs([], inDeps)).verdict).toBe(
      "match",
    );
    expect(compareCallArgs(ruby, ts, undefined, resolveCalleeSigs([], undefined)).verdict).toBe(
      "mismatch",
    );
    const inPkg = [[required("name"), required("payload"), optional("block")]];
    expect(compareCallArgs(ruby, ts, undefined, resolveCalleeSigs(inPkg, inDeps)).verdict).toBe(
      "mismatch",
    );
  });

  it("keeps the in-package signatures when no owner information is given", () => {
    const inPkg = [[required("object")]];
    const inDeps = [[optional("progname")]];
    expect(resolveCalleeSigs(inPkg, inDeps)).toBe(inPkg);
  });

  it("lets the enclosing class's own signatures win over the package and dependencies", () => {
    const own = [[optional("progname")]];
    expect(resolveCalleeSigs([[required("object")]], [[required("x")]], own)).toBe(own);
  });

  it("does not let a same-package homonym on another class block the strip", () => {
    const ruby = site("debug", [], ["block"]);
    const ts = site("debug", ["nil"], ["block"]);
    const homonym = [[required("object")]];
    const inDeps = [[optional("progname"), optional("block")]];
    expect(
      compareCallArgs(ruby, ts, undefined, resolveCalleeSigs(homonym, inDeps, [])).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(ruby, ts, undefined, resolveCalleeSigs(homonym, inDeps, homonym)).verdict,
    ).toBe("mismatch");
  });

  it("does not fire when neither side carries a block", () => {
    expect(
      compareCallArgs(
        site("alter_table", ["id:table_name"]),
        site("alterTable", ["id:tableName", "nil"]),
        undefined,
        [sig],
      ).verdict,
    ).toBe("mismatch");
  });

  it("does not fire on a nil Rails itself passes in the middle of the list", () => {
    expect(
      compareCallArgs(
        site("alter_table", ["id:table_name"], ["block"]),
        site("alterTable", ["id:tableName", "nil", "id:options"], ["block"]),
        undefined,
        [sig],
      ).verdict,
    ).toBe("mismatch");
  });

  it("looks past a leading this receiver on a mixin signature", () => {
    expect(compareCallArgs(rubyCall, tsCall, undefined, [[required("this"), ...sig]]).verdict).toBe(
      "match",
    );
  });
});

describe("compareCallArgs", () => {
  it("matches identical argument lists across the naming pipeline", () => {
    expect(
      compareCallArgs(
        site("visit", ["id:o", "id:collector"]),
        site("visit", ["id:o", "id:collector"]),
      ).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(
        site("infix_value", ["id:o", "id:join_str"]),
        site("infixValue", ["id:o", "id:joinStr"]),
      ).verdict,
    ).toBe("match");
  });

  it("flags a reordered argument list as shape", () => {
    const result = compareCallArgs(
      site("inject_join", ["id:list", "id:collector", "str: AND "]),
      site("injectJoin", ["id:list", "str: AND ", "id:collector"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("flags a differing argument count as shape", () => {
    const result = compareCallArgs(
      site("quote_table_name", ["id:name"]),
      site("quoteTableName", []),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("flags a changed literal as shape", () => {
    const result = compareCallArgs(
      site("assert_valid_value", ["id:object", "kwargs{action=sym:dump}"]),
      site("assertValidValue", ["id:object", "kwargs{action=str:load}"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("flags a changed kwarg key as shape", () => {
    const result = compareCallArgs(
      site("build", ["kwargs{inverse_of=id:reflection}"]),
      site("build", ["kwargs{inverse=id:reflection}"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("matches a predicate against either candidate spelling", () => {
    for (const ts of ["isAbleToTypeCast", "ableToTypeCast"]) {
      expect(
        compareCallArgs(site("visit", ["call:able_to_type_cast?"]), site("visit", [`call:${ts}`]))
          .verdict,
      ).toBe("match");
    }
    expect(
      compareCallArgs(site("save", ["call:save!"]), site("save", ["call:saveBang"])).verdict,
    ).toBe("match");
  });

  it("does not match an is_ predicate to the doubled isIs spelling", () => {
    expect(
      compareCallArgs(site("check", ["call:is_number?"]), site("check", ["call:isIsNumber"]))
        .verdict,
    ).toBe("mismatch");
    expect(
      compareCallArgs(site("check", ["call:is_number?"]), site("check", ["call:isNumber"])).verdict,
    ).toBe("match");
  });

  it("does not hide a rename of a non-predicate is_ identifier", () => {
    const result = compareCallArgs(site("check", ["id:is_valid"]), site("check", ["id:valid"]));
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("naming");
  });

  it("flags a renamed identifier as naming", () => {
    const result = compareCallArgs(
      site("visit", ["id:o", "id:collector"]),
      site("visit", ["id:node", "id:collector"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("naming");
  });

  it("flags a reordering of the same identifiers as shape, not naming", () => {
    const result = compareCallArgs(
      site("inject_join", ["id:nodes", "id:collector", "id:connector"]),
      site("injectJoin", ["id:nodes", "id:connector", "id:collector"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("skips a splat on either side", () => {
    expect(
      compareCallArgs(site("build", ["*splat"], ["splat"]), site("build", ["id:x"])).verdict,
    ).toBe("skip");
    expect(
      compareCallArgs(site("build", ["id:x"]), site("build", ["*splat"], ["splat"])).verdict,
    ).toBe("skip");
  });

  it("skips a block-pass", () => {
    expect(
      compareCallArgs(site("map", ["id:x"], ["blockpass"]), site("map", ["id:y"])).verdict,
    ).toBe("skip");
  });

  it("skips a zsuper", () => {
    expect(compareCallArgs(site("super", [], ["zsuper"]), site("super", [])).verdict).toBe("skip");
  });

  it("skips super", () => {
    expect(compareCallArgs(site("super", ["id:x"]), site("super", ["id:y"])).verdict).toBe("skip");
  });

  it("skips a NO_JS_CALL_FORM name", () => {
    expect(compareCallArgs(site("to_s", ["id:x"]), site("to_s", ["id:y"])).verdict).toBe("skip");
    expect(compareCallArgs(site("present?", ["id:x"]), site("present?", ["id:y"])).verdict).toBe(
      "skip",
    );
    for (const name of ["symbolize_keys", "symbolize_keys!"]) {
      expect(compareCallArgs(site(name, ["id:x"]), site(name, ["id:y"])).verdict).toBe("skip");
    }
  });

  it("skips an Enumerable idiom", () => {
    expect(compareCallArgs(site("detect", ["id:x"]), site("find", ["id:y"])).verdict).toBe("skip");
  });

  it("skips a site with an opaque argument", () => {
    expect(compareCallArgs(site("where", ["hash"]), site("where", ["hash"])).verdict).toBe("skip");
  });

  it("flags a sign divergence now that a negated numeric folds", () => {
    const result = compareCallArgs(site("limit", ["num:-1"]), site("limit", ["num:1"]));
    expect(result.verdict).toBe("mismatch");
    expect(result.reason).toBeUndefined();
    expect(compareCallArgs(site("limit", ["num:-1"]), site("limit", ["num:-1"])).verdict).toBe(
      "match",
    );
  });

  it("reports the skip reason for an excluded call name", () => {
    expect(compareCallArgs(site("super", ["id:x"]), site("super", ["id:y"])).reason).toBe(
      "excludedCallName",
    );
    expect(compareCallArgs(site("to_s", ["id:x"]), site("to_s", ["id:y"])).reason).toBe(
      "excludedCallName",
    );
  });

  it("reports the skip reason for an uncomparable flag", () => {
    expect(
      compareCallArgs(site("build", ["*splat"], ["splat"]), site("build", ["id:x"])).reason,
    ).toBe("uncomparableFlag");
  });

  it("reports the skip reason for an opaque Ruby argument", () => {
    expect(compareCallArgs(site("where", ["hash"]), site("where", ["id:x"])).reason).toBe(
      "opaqueRubyArg",
    );
  });

  it("reports the skip reason for an opaque TS argument", () => {
    expect(compareCallArgs(site("where", ["id:x"]), site("where", ["hash"])).reason).toBe(
      "opaqueTsArg",
    );
  });

  it("reports the skip reason for an unparseable literal", () => {
    expect(compareCallArgs(site("limit", ["num:1"]), site("limit", ["num:123n"])).reason).toBe(
      "unparseableLiteral",
    );
  });

  it("carries no skip reason on a match or a mismatch", () => {
    expect(
      compareCallArgs(site("visit", ["id:o"]), site("visit", ["id:o"])).reason,
    ).toBeUndefined();
    expect(
      compareCallArgs(site("visit", ["id:o"]), site("visit", ["id:o", "id:x"])).reason,
    ).toBeUndefined();
  });

  it("compares the non-block arguments of a block-flagged site", () => {
    expect(
      compareCallArgs(
        site("inject_join", ["id:list"], ["block"]),
        site("injectJoin", ["id:list"], ["block"]),
      ).verdict,
    ).toBe("match");
  });

  it("drops the leading this-mixin receiver the port adds", () => {
    expect(
      compareCallArgs(
        site("delete_through_records", ["id:records"]),
        site("deleteThroughRecords", ["id:this", "id:records"]),
      ).verdict,
    ).toBe("match");
  });

  it("keeps a genuine extra argument visible", () => {
    const result = compareCallArgs(
      site("delete_through_records", ["id:records"]),
      site("deleteThroughRecords", ["id:this", "id:records", "id:method"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
  });

  it("resolves __callee__ to the enclosing method name the port passes", () => {
    expect(
      compareCallArgs(
        site("check_if_method_has_arguments!", ["id:__callee__", "id:args"]),
        site("checkIfMethodHasArgumentsBang", ["str:eager_load", "id:args"]),
        "eager_load",
      ).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(
        site("check_if_method_has_arguments!", ["id:__callee__", "id:args"]),
        site("checkIfMethodHasArgumentsBang", ["str:eagerLoad", "id:args"]),
        "eager_load",
      ).verdict,
    ).toBe("match");
  });

  it("resolves __method__ the same way, and accepts a symbol or identifier spelling", () => {
    expect(
      compareCallArgs(
        site("send", ["id:__method__"]),
        site("send", ["sym:optimizer_hints"]),
        "optimizer_hints",
      ).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(
        site("send", ["id:__method__"]),
        site("send", ["id:optimizerHints"]),
        "optimizer_hints",
      ).verdict,
    ).toBe("match");
  });

  it("still flags a port that passes some OTHER method's name", () => {
    const result = compareCallArgs(
      site("check_if_method_has_arguments!", ["id:__callee__", "id:args"]),
      site("checkIfMethodHasArgumentsBang", ["str:preload", "id:args"]),
      "eager_load",
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.class).toBe("shape");
    expect(result.rubyArgs).toEqual(["ref:__callee__", "ref:args"]);
  });

  it("leaves __callee__ unresolved when the enclosing method is unknown", () => {
    expect(
      compareCallArgs(
        site("check_if_method_has_arguments!", ["id:__callee__"]),
        site("checkIfMethodHasArgumentsBang", ["str:eager_load"]),
      ).verdict,
    ).toBe("mismatch");
  });

  it("reports the normalized lists on a mismatch", () => {
    const result = compareCallArgs(site("visit", ["id:o"]), site("visit", ["id:node"]));
    expect(result.rubyArgs).toEqual(["ref:o"]);
    expect(result.tsArgs).toEqual(["ref:node"]);
  });
});

describe("a native-form row's quantity argument (Kernel#sleep)", () => {
  const sleep = site("sleep", ["binop:*"], ["product=num:0.1*id:counter"]);
  const timer = (product: string) =>
    site("setTimeout", ["id:resolve", "binop:*"], [`product=${product}`]);

  it("pairs the Ruby call against the TS call the row names", () => {
    const pairs = pairCallSites([sleep], [timer("num:0.1*id:counter*num:1000")]);
    expect(pairs.map((p) => p.ts.name)).toEqual(["setTimeout"]);
  });

  it("matches an interval scaled by the row's unit factor", () => {
    const result = compareCallArgs(sleep, timer("num:0.1*id:counter*num:1000"));
    expect(result.verdict).toBe("match");
    expect(compareCallArgs(sleep, timer("num:100*id:counter")).verdict).toBe("match");
  });

  it("fails an interval passed unscaled, 1000x too short", () => {
    const result = compareCallArgs(sleep, timer("num:0.1*id:counter"));
    expect(result).toMatchObject({
      verdict: "mismatch",
      class: "shape",
      rubyArgs: ["qty:100*counter"],
      tsArgs: ["qty:0.1*counter"],
    });
  });

  it("matches an ivar interval scaled by the row's unit factor", () => {
    const ivar = site("sleep", ["id:@interval"]);
    expect(compareCallArgs(ivar, timer("id:interval*num:1000")).verdict).toBe("match");
  });

  it("pairs an ivar interval with its underscore spelling", () => {
    const ivar = site("sleep", ["id:@interval"]);
    expect(compareCallArgs(ivar, timer("id:_interval*num:1000")).verdict).toBe("match");
    const local = site("sleep", ["id:interval"]);
    expect(compareCallArgs(local, timer("id:_interval*num:1000")).verdict).toBe("mismatch");
  });

  it("fails an interval over a different operand", () => {
    const result = compareCallArgs(sleep, timer("num:0.1*id:retries*num:1000"));
    expect(result.verdict).toBe("mismatch");
  });

  it("compares a literal and a plain ref interval", () => {
    const literal = site("sleep", ["num:5"]);
    expect(compareCallArgs(literal, site("setTimeout", ["id:resolve", "num:5000"])).verdict).toBe(
      "match",
    );
    expect(compareCallArgs(literal, site("setTimeout", ["id:resolve", "num:5"])).verdict).toBe(
      "mismatch",
    );
    const ref = site("sleep", ["id:interval"]);
    expect(compareCallArgs(ref, site("setTimeout", ["id:resolve", "id:interval"])).verdict).toBe(
      "mismatch",
    );
  });

  it("fails a TS call passing more than the interval", () => {
    const result = compareCallArgs(
      site("sleep", ["num:1"]),
      site("setTimeout", ["id:resolve", "num:1000", "id:extra"]),
    );
    expect(result).toMatchObject({
      verdict: "mismatch",
      rubyArgs: ["qty:1000"],
      tsArgs: ["qty:1000", "id:extra"],
    });
  });

  it("skips an interval neither side can describe as a product", () => {
    const result = compareCallArgs(sleep, site("setTimeout", ["id:resolve", "binop:+"]));
    expect(result).toMatchObject({ verdict: "skip", reason: "opaqueTsArg" });
  });
});

describe("callsOptionally", () => {
  it("reports an underscored call and a call on a local, which the argument gate drops", () => {
    const ruby = [site("_read_attribute", [], ["underscored"]), site("type_cast", [], ["weak"])];
    const ts = [
      site("_readAttribute", [], ["optional", "underscored"]),
      site("typeCast", [], ["optional"]),
    ];
    expect(optionalCallsOf(ruby, ts).map((s) => s.name)).toEqual(["_read_attribute", "type_cast"]);
  });

  it("reports superMethod(...)?.() against a bare super", () => {
    const [pair] = pairCallSites(
      [site("super", [], ["zsuper"])],
      [site("super", [], ["optional"])],
    );
    expect(callsOptionally(pair.ruby, pair.ts)).toBe(true);
  });

  it("passes an unconditional port and a guarded Ruby call", () => {
    expect(callsOptionally(site("a", []), site("a", []))).toBe(false);
    expect(callsOptionally(site("a", [], ["guarded"]), site("a", [], ["optional"]))).toBe(false);
  });
});

describe("pairCallSites", () => {
  it("falls back to source order when the argument lists cannot tell the sites apart", () => {
    const pairs = pairCallSites(
      [site("visit", ["id:o"]), site("visit", ["id:x"])],
      [site("visit", ["id:node"]), site("visit", ["id:n"])],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["id:node"], ["id:n"]]);
  });

  it("does not pair a Ruby proc call against a TS Function.prototype.call mixin dispatch", () => {
    // parameters.rb:95 `strategy.call(raw_post)` vs request.ts:1008
    // `_parseFormattedParameters.call(this._paramsHost, parsers, fallback)`.
    const pairs = pairCallSites(
      [site("call", ["id:raw_post"])],
      [site("call", ["id:this._paramsHost", "id:parsers", "id:fallback"])],
    );
    expect(pairs).toEqual([]);
  });

  it("does not pair a Ruby proc call against a TS builtin bound through .call", () => {
    // deflater.rb:149 `@condition.call(env, status, headers, body)` vs
    // deflater.ts:81 `Object.prototype.hasOwnProperty.call(headers, CONTENT_TYPE)`
    // — the port invokes the callable directly, at deflater.ts:85.
    const pairs = pairCallSites(
      [site("call", ["id:env", "id:status", "id:headers", "id:body"])],
      [site("call", ["id:headers", "id:CONTENT_TYPE"])],
    );
    expect(pairs).toEqual([]);
  });

  it("does not pair a receiverless Ruby self-reader against a TS send to a local", () => {
    // crud.rb:25 `um.offset(offset)` vs crud.ts `um.offset(this.offset)`: the
    // outer weak `um.offset` is dropped, and the inner `offset` reader has no
    // TS site because `this.offset` is a getter.
    const ruby = [
      { ...site("offset", ["id:offset"], ["weak"]), recv: "id:um" },
      site("offset", []),
    ];
    const ts = [{ ...site("offset", ["id:offset"]), recv: "id:um" }];
    const comparable = comparableRubySites(ruby, ts, () => false);
    expect(pairCallSites(comparable, ts)).toEqual([]);
    expect(pairCallSites([site("offset", [], ["guarded"])], ts)).toEqual([]);
  });

  it("pairs same-named sites by argument agreement, not source order", () => {
    const pairs = pairCallSites(
      [site("new", ["id:table_name", "id:options"])],
      [site("constructor", ["str:0.0.0"]), site("constructor", ["id:tableName", "id:options"])],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["id:tableName", "id:options"]]);
  });

  it("pairs the real construction in a body that both throws and constructs", () => {
    // aes256-gcm.rb:39 `OpenSSL::Cipher.new(CIPHER_TYPE)` vs aes256-gcm.ts,
    // whose `throw new EncryptionError(...)` guard the extractor now drops.
    const pairs = pairCallSites(
      [site("new", ["const:CIPHER_TYPE"])],
      [site("constructor", ["const:CIPHER_TYPE"])],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["const:CIPHER_TYPE"]]);
  });

  it("prefers an exact agreement over a longer partial one", () => {
    const pairs = pairCallSites(
      [site("visit", ["id:o"])],
      [site("visit", ["id:o", "id:collector"]), site("visit", ["id:o"])],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["id:o"]]);
  });

  it("pairs a Ruby site whose receiver-less arity differs against the site that matches it", () => {
    // through_association.rb:13 `loaded?(owner)` vs :20 `…association(…).loaded?`
    // — one TS site, and the 1-argument Ruby occurrence is its counterpart.
    const pairs = pairCallSites(
      [site("loaded?", []), site("loaded?", ["id:owner"])],
      [site("loaded", ["id:owner"])],
    );
    expect(pairs.map((p) => p.ruby.args)).toEqual([["id:owner"]]);
  });

  it("scores arity after the built-in receiver is stripped, not before", () => {
    // The port's correct site for a RECEIVER_AS_FIRST_ARG name carries one
    // argument MORE than Rails'. Scored on raw counts, the arity bonus goes to
    // the site that merely has the same raw count — the wrong one.
    const pairs = pairCallSites(
      [site("pluralize", ["id:count", "id:locale"])],
      [
        site("pluralize", ["id:word", "id:count", "id:lang"]),
        site("pluralize", ["id:count", "id:other"]),
      ],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["id:word", "id:count", "id:lang"]]);
  });

  it("scores an opaque list on its arity rather than dropping it", () => {
    const pairs = pairCallSites(
      [site("visit", ["id:o", "hash"])],
      [site("visit", ["id:o"]), site("visit", ["id:o", "hash"])],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["id:o", "hash"]]);
  });

  it("prefers an uncomparable site of the same arity over a partial agreement", () => {
    const pairs = pairCallSites(
      [site("from_database", ["id:name", "id:default", "id:type_for_column"])],
      [
        site("fromDatabase", ["id:name", "nil", "id:type"]),
        site("fromDatabase", ["id:name", "?", "id:seed_type"]),
      ],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["id:name", "?", "id:seed_type"]]);
  });

  it("pairs a block-passing Ruby site against the TS site that carries the block", () => {
    // predicate_builder.rb:100 `associated_table(key, &block)` and :108
    // `associated_table(key)` both describe as `(key)`, so only the block tells
    // them apart — and the port mirrors both (predicate-builder.ts:79, :91).
    const pairs = pairCallSites(
      [
        site("associated_table", ["id:key"], ["blockpass", "blockarg=id:block"]),
        site("associated_table", ["id:key"]),
      ],
      [site("associatedTable", ["id:key", "id:block"]), site("associatedTable", ["id:key"])],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["id:key", "id:block"], ["id:key"]]);
  });

  it("leaves a block-passing Ruby site alone when no TS site passes that block", () => {
    // type_map_initializer.rb:98 `register_type(oid, &block)` against a port
    // that pads the skipped optional parameter — the block is not simply the
    // trailing argument, so the block-less :100 site keeps its own counterpart.
    const pairs = pairCallSites(
      [
        site("register_type", ["id:oid"], ["blockpass", "blockarg=id:block"]),
        site("register_type", ["id:oid", "id:oid_type"]),
      ],
      [
        site("registerType", ["id:oid", "nil", "id:oidType"]),
        site("registerType", ["id:oid", "id:oidType"]),
      ],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([
      ["id:oid", "nil", "id:oidType"],
      ["id:oid", "id:oidType"],
    ]);
  });

  it("camelizes the Ruby call name to find its TS site", () => {
    const pairs = pairCallSites(
      [site("inject_join", ["id:list"])],
      [site("injectJoin", ["id:list"])],
    );
    expect(pairs).toHaveLength(1);
  });

  it("pairs Ruby new against the TS constructor site", () => {
    const pairs = pairCallSites([site("new", ["id:o"])], [site("constructor", ["id:o"])]);
    expect(pairs).toHaveLength(1);
  });

  it("pairs a predicate against the TS spelling the port chose", () => {
    expect(pairCallSites([site("empty?", [])], [site("isEmpty", [])])).toHaveLength(1);
    expect(pairCallSites([site("empty?", [])], [site("empty", [])])).toHaveLength(1);
  });

  it("drops a Ruby site the TS body never makes", () => {
    expect(pairCallSites([site("visit", ["id:o"])], [])).toEqual([]);
  });

  it("does not reuse one TS site for two Ruby sites", () => {
    const pairs = pairCallSites(
      [site("visit", ["id:o"]), site("visit", ["id:x"])],
      [site("visit", ["id:node"])],
    );
    expect(pairs).toHaveLength(1);
  });
});

describe("compareCallArgs Symbol-discriminated arguments", () => {
  // i18n/backend/base.rb#localize — `format` branches on `Symbol === format`,
  // so extract-ruby-api.rb:201 marks the parameter symbolDiscriminated.
  const param = (name: string, kind: ParamInfo["kind"], discriminated = false): ParamInfo => ({
    name,
    kind,
    symbolDiscriminated: discriminated,
  });

  const localizeParams = [
    param("object", "required"),
    param("format", "required", true),
    param("locale", "optional"),
  ];

  it("mismatches a colon-less TS string at a Symbol-discriminated position", () => {
    expect(
      compareCallArgs(
        site("localize", ["id:object", "sym:short"]),
        site("localize", ["id:object", "str:short"]),
        undefined,
        undefined,
        localizeParams,
      ).verdict,
    ).toBe("mismatch");
  });

  it("matches the colon-kept TS string at a Symbol-discriminated position", () => {
    expect(
      compareCallArgs(
        site("localize", ["id:object", "sym:short"]),
        site("localize", ["id:object", "str::short"]),
        undefined,
        undefined,
        localizeParams,
      ).verdict,
    ).toBe("match");
  });

  it("matches Symbol.for at a Symbol-discriminated position", () => {
    expect(
      compareCallArgs(
        site("localize", ["id:object", "sym:short"]),
        site("localize", ["id:object", "sym:short"]),
        undefined,
        undefined,
        localizeParams,
      ).verdict,
    ).toBe("match");
  });

  it("keeps matching both spellings at a non-discriminated position", () => {
    const params = [param("object", "required"), param("format", "required")];
    for (const tsArg of ["str:short", "str::short"]) {
      expect(
        compareCallArgs(
          site("localize", ["id:object", "sym:short"]),
          site("localize", ["id:object", tsArg]),
          undefined,
          undefined,
          params,
        ).verdict,
      ).toBe("match");
    }
  });

  it("keeps matching both spellings when the callee is not resolvable", () => {
    for (const tsArg of ["str:short", "str::short"]) {
      expect(
        compareCallArgs(
          site("localize", ["id:object", "sym:short"]),
          site("localize", ["id:object", tsArg]),
        ).verdict,
      ).toBe("match");
    }
  });

  it("applies the discriminator to a kwarg value by its key", () => {
    const params = [param("object", "required"), param("format", "keyword", true)];
    expect(
      compareCallArgs(
        site("localize", ["id:object", "kwargs{format=sym:short}"]),
        site("localize", ["id:object", "kwargs{format=str:short}"]),
        undefined,
        undefined,
        params,
      ).verdict,
    ).toBe("mismatch");
    expect(
      compareCallArgs(
        site("localize", ["id:object", "kwargs{format=sym:short}"]),
        site("localize", ["id:object", "kwargs{format=str::short}"]),
        undefined,
        undefined,
        params,
      ).verdict,
    ).toBe("match");
  });

  it("reads an underscored Ruby Symbol against its camelized colon-kept port", () => {
    const params = [param("format", "required", true)];
    expect(
      compareCallArgs(
        site("localize", ["sym:long_ordinal"]),
        site("localize", ["str::longOrdinal"]),
        undefined,
        undefined,
        params,
      ).verdict,
    ).toBe("match");
  });
});

describe("foldReaderProcCalls", () => {
  const reader = { ...site("missing_interpolation_argument_handler", []), recv: "id:config" };
  const call = {
    ...site("call", ["ref:key", "ref:values", "ref:string"]),
    recv: "call:missing_interpolation_argument_handler",
  };
  const collapsed = site("missingInterpolationArgumentHandler", [
    "ref:key",
    "ref:values",
    "ref:string",
  ]);

  it("hands a Proc's .call arguments to the reader the port invokes", () => {
    expect(foldReaderProcCalls([reader, call], [collapsed])).toEqual([
      { ...reader, args: call.args },
    ]);
  });

  it("keeps both sites where the port reads and calls separately", () => {
    const bareRead = site("missingInterpolationArgumentHandler", []);
    expect(foldReaderProcCalls([reader, call], [bareRead])).toEqual([reader, call]);
  });
});

describe("comparableRubySites", () => {
  it('drops an argument-less String.new, the literal "", so klass.new pairs with new klass', () => {
    const stringNew = { ...site("new", []), recv: "const:String" };
    const klassNew = { ...site("new", ["id:body"]), recv: "id:klass" };
    const ts = [site("constructor", ["id:body"])];
    expect(comparableRubySites([stringNew, klassNew], ts, () => false)).toEqual([klassNew]);
  });

  it("drops a String.new(x), the value itself, so klass.new pairs with new klass", () => {
    const stringNew = { ...site("new", ["id:value"]), recv: "const:String" };
    const klassNew = { ...site("new", ["id:body"]), recv: "id:klass" };
    const ts = [site("constructor", ["id:body"])];
    expect(comparableRubySites([stringNew, klassNew], ts, () => false)).toEqual([klassNew]);
  });

  it("drops a weak site the TS body makes no such call for", () => {
    const kept = comparableRubySites(
      [site("map", ["id:x"], ["weak"])],
      [site("foreignKey", ["id:name"])],
      () => true,
    );
    expect(kept).toEqual([]);
  });

  it("keeps a weak site the TS body has an unconsumed same-named site for", () => {
    const kept = comparableRubySites(
      [site("foreign_key", ["id:foreign_table_name"], ["weak"])],
      [site("foreignKey", ["id:foreignTableName"])],
      (name) => name === "foreign_key",
    );
    expect(kept.map((s) => s.name)).toEqual(["foreign_key"]);
  });

  it("lets the non-weak sites claim the TS sites first", () => {
    const kept = comparableRubySites(
      [site("foreign_key", ["id:a"], ["weak"]), site("foreign_key", ["id:b"])],
      [site("foreignKey", ["id:b"])],
      () => true,
    );
    expect(kept.map((s) => s.args)).toEqual([["id:b"]]);
  });

  it("drops a weak site whose name the compared file declares no method for", () => {
    const kept = comparableRubySites(
      [site("join", ["const:SEPARATOR"], ["weak"])],
      [site("join", ["ref:SEPARATOR"])],
      () => false,
    );
    expect(kept).toEqual([]);
  });

  it("drops a restored weak `call` site, which TS spells as Function.prototype.call", () => {
    const kept = comparableRubySites(
      [site("call", ["id:raw_post"], ["weak"])],
      [site("call", ["ref:host", "ref:parsers", "ref:fallback"])],
      () => true,
    );
    expect(kept).toEqual([]);
  });
});

describe("normalizeArg (value-equivalent constant spellings)", () => {
  it("compares Ruby Float::INFINITY equal to JS Infinity", () => {
    expect(normalizeArg("const:INFINITY")).toBe(normalizeArg("const:Infinity"));
    expect(normalizeArg("const:INFINITY")).toBe(normalizeArg("const:POSITIVE_INFINITY"));
  });

  it("compares Ruby Float::NAN equal to JS NaN", () => {
    expect(normalizeArg("const:NAN")).toBe(normalizeArg("const:NaN"));
  });

  it("leaves every other constant comparing by its own token", () => {
    expect(normalizeArg("const:MAX_VALUE")).toBe("const:MAX_VALUE");
    expect(normalizeArg("const:MAX_VALUE")).not.toBe(normalizeArg("const:MAX"));
  });
});

describe("compareCallArgs receiver the TS site kept", () => {
  it("does not prepend a Ruby self-call receiver the TS site also calls on", () => {
    const ruby = {
      ...site("instrument", ["id:name", "id:payload"], ["block"]),
      recv: "id:instrumenter",
    };
    const ts = {
      ...site("instrument", ["id:name", "id:payload", "id:block"]),
      recv: "id:instrumenter",
    };
    const sig: ParamInfo[] = [
      { name: "name", kind: "required" },
      { name: "payload", kind: "optional", default: "{}" },
      { name: "block", kind: "optional", admitsFunction: true },
    ];
    expect(compareCallArgs(ruby, ts, undefined, [sig]).verdict).toBe("match");
    const unresolved = compareCallArgs(ruby, ts);
    expect(unresolved.rubyArgs).toEqual(["ref:name", "ref:payload"]);
    expect(unresolved.class).toBe("shape");
  });

  it("does not prepend a block-local receiver the TS site also calls on", () => {
    const result = compareCallArgs(
      { ...site("to_sql", []), recv: "id:relation" },
      { ...site("toSql", ["id:manager"]), recv: "id:conn" },
    );
    expect(result.rubyArgs).toEqual([]);
    expect(result.class).toBe("shape");
  });

  it("still prepends when TS argument 1 is the Ruby receiver", () => {
    expect(
      compareCallArgs(
        { ...site("warning_count", []), recv: "id:@raw_connection" },
        { ...site("warningCount", ["id:rawConnection"]), recv: "id:this" },
      ).verdict,
    ).toBe("match");
  });

  it("keeps prepending for a receiverless TS port", () => {
    const result = compareCallArgs(
      { ...site("sti_name", []), recv: "id:klass" },
      site("stiName", ["id:other"]),
    );
    expect(result.rubyArgs).toEqual(["ref:klass"]);
    expect(result.class).toBe("naming");
  });
});

describe("pairCallSites core_ext receiver as argument 1", () => {
  it("pairs a chained-receiver site with a port that carries the receiver", () => {
    const pairs = pairCallSites(
      [{ ...site("pluralize", ["call:size"]), recv: "call:to_s" }],
      [
        site("pluralize", ["id:name"]),
        site("pluralize", ["id:name", "call:length"]),
        site("pluralize", ["id:keyToS", "call:length"]),
      ],
    );
    expect(pairs).toHaveLength(1);
    expect(pairs[0].ts.args).not.toEqual(["id:name"]);
    const result = compareCallArgs(pairs[0].ruby, pairs[0].ts);
    expect(result.rubyArgs).toEqual(["ref:size"]);
    expect(result.tsArgs).toEqual(["ref:length"]);
  });
});

describe("compareCallArgs function-form Hash#stringify_keys", () => {
  const ruby = { ...site("stringify_keys", []), recv: "call:extract_options!" };

  it("aligns the receiver of activesupport's stringifyKeys export", () => {
    const ts = {
      ...site("stringifyKeys", ["call:extractOptionsBang"]),
      activeSupport: "stringifyKeys",
    };
    expect(compareCallArgs(ruby, ts).verdict).toBe("match");
  });

  it("does not align a bare stringifyKeys that is not the export", () => {
    expect(compareCallArgs(ruby, site("stringifyKeys", ["call:extractOptionsBang"])).verdict).toBe(
      "mismatch",
    );
  });
});

describe("compareCallArgs function-form Hash#compact", () => {
  const ruby = { ...site("compact", []), recv: "call:transform_values" };

  it("aligns the receiver of activesupport's compact export", () => {
    const ts = { ...site("compact", ["call:transformValues"]), activeSupport: "compact" };
    expect(compareCallArgs(ruby, ts).verdict).toBe("match");
  });

  it("does not align a bare compact that is not the export", () => {
    expect(compareCallArgs(ruby, site("compact", ["call:transformValues"])).verdict).toBe(
      "mismatch",
    );
  });
});

describe("compareCallArgs function-form Hash#merge", () => {
  const ruby = { ...site("merge", ["call:conditional_options"]), recv: "call:as_options" };

  it("aligns the receiver of ruby-compat's merge export", () => {
    const ts = {
      ...site("merge", ["call:asOptions", "call:conditionalOptions"]),
      rubyCompat: "merge",
    };
    expect(compareCallArgs(ruby, ts).verdict).toBe("match");
    expect(
      compareCallArgs(
        { ...site("merge", ["kwargs{column=id:o}"]), recv: "call:options" },
        { ...site("merge", ["call:options", "kwargs{column=id:o}"]), rubyCompat: "merge" },
      ).verdict,
    ).toBe("match");
  });

  it("still flags a genuine extra argument past the receiver", () => {
    const ts = {
      ...site("merge", ["call:asOptions", "call:conditionalOptions", "id:extra"]),
      rubyCompat: "merge",
    };
    expect(compareCallArgs(ruby, ts).verdict).toBe("mismatch");
  });

  it("does not align a bare merge that is not the ruby-compat export", () => {
    expect(
      compareCallArgs(ruby, site("merge", ["call:asOptions", "call:conditionalOptions"])).verdict,
    ).toBe("mismatch");
    expect(
      compareCallArgs(ruby, {
        ...site("merge", ["call:asOptions", "call:conditionalOptions"]),
        rubyCompat: "mergeBang",
      }).verdict,
    ).toBe("mismatch");
  });

  it("compares a Relation#merge method call as written", () => {
    const relation = { ...site("merge", ["id:other"]), recv: "id:relation" };
    expect(
      compareCallArgs(relation, { ...site("merge", ["id:other"]), recv: "id:relation" }).verdict,
    ).toBe("match");
    const extra = compareCallArgs(relation, {
      ...site("merge", ["id:other", "id:extra"]),
      recv: "id:relation",
    });
    expect(extra.verdict).toBe("mismatch");
    expect(extra.class).toBe("shape");
    expect(
      compareCallArgs(ruby, {
        ...site("merge", ["call:asOptions", "call:conditionalOptions"]),
        recv: "id:scope",
      }).verdict,
    ).toBe("mismatch");
  });
});

describe("compareCallArgs function-form Hash#fetch", () => {
  const ruby = { ...site("fetch", ["id:aliaz", "call:default_value"]), recv: "call:column_types" };

  it("aligns the receiver of ruby-compat's fetch export", () => {
    const ts = {
      ...site("fetch", ["call:columnTypes", "id:aliaz", "call:defaultValue"]),
      rubyCompat: "fetch",
    };
    expect(compareCallArgs(ruby, ts).verdict).toBe("match");
  });

  it("compares a Cache::Store#fetch method call as written", () => {
    const cache = { ...site("fetch", ["id:key"]), recv: "id:cache" };
    expect(compareCallArgs(cache, { ...site("fetch", ["id:key"]), recv: "id:cache" }).verdict).toBe(
      "match",
    );
    const extra = compareCallArgs(cache, {
      ...site("fetch", ["id:key", "id:options"]),
      recv: "id:cache",
    });
    expect(extra.verdict).toBe("mismatch");
    expect(extra.class).toBe("shape");
  });
});

describe("pairCallSites receiver-name tie-break", () => {
  const rubySites = [
    { ...site("keys", []), recv: "id:values" },
    { ...site("keys", []), recv: "id:types" },
    { ...site("keys", []), recv: "id:@attributes" },
  ];
  const indexedRowArm = { ...site("keys", []), recv: "id:values" };
  const hashArm = site("keys", ["id:values"]);
  const tail = [site("keys", ["id:types"]), site("keys", ["id:_attributes"])];

  for (const [order, tsSites] of [
    ["IndexedRow arm first", [indexedRowArm, hashArm, ...tail]],
    ["Hash arm first", [hashArm, indexedRowArm, ...tail]],
  ] as const) {
    it(`pairs @attributes with keys(_attributes), ${order}`, () => {
      const pairs = pairCallSites(rubySites, tsSites);
      const attributes = pairs.find((p) => p.ruby.recv === "id:@attributes");
      expect(attributes?.ts.args).toEqual(["id:_attributes"]);
      expect(pairs.find((p) => p.ruby.recv === "id:types")?.ts.args).toEqual(["id:types"]);
    });
  }
});

describe("compareCallArgs function-form Array#max", () => {
  const ruby = { ...site("max", []), recv: "call:map" };

  it("strips the chained receiver of Array#max", () => {
    expect(compareCallArgs(ruby, site("max", ["call:map"])).verdict).toBe("match");
    expect(compareCallArgs(ruby, site("max", ["call:map", "id:extra"])).verdict).toBe("mismatch");
  });
});

describe("compareCallArgs function-form Module#prepend / include / extend", () => {
  const ruby = {
    ...site("prepend", ["const:EncryptedUniquenessValidator"]),
    recv: "const:UniquenessValidator",
  };

  it("aligns the receiver of ruby-compat's prepend export", () => {
    const ts = {
      ...site("prepend", ["const:UniquenessValidator", "const:EncryptedUniquenessValidator"]),
      rubyCompat: "prepend",
    };
    expect(compareCallArgs(ruby, ts).verdict).toBe("match");
    expect(
      compareCallArgs(
        { ...site("include", ["const:Definition"]), recv: "id:klass" },
        { ...site("include", ["id:klass", "const:Definition"]), rubyCompat: "include" },
      ).verdict,
    ).toBe("match");
    expect(
      compareCallArgs(
        { ...site("extend", ["const:LocalTagStorage"]), recv: "call:formatter" },
        { ...site("extend", ["call:formatter", "const:LocalTagStorage"]), rubyCompat: "extend" },
      ).verdict,
    ).toBe("match");
  });

  it("still flags a site that prepends a different module", () => {
    const ts = {
      ...site("prepend", ["const:UniquenessValidator", "const:OtherValidator"]),
      rubyCompat: "prepend",
    };
    expect(compareCallArgs(ruby, ts).verdict).toBe("mismatch");
    const wrongReceiver = {
      ...site("prepend", ["const:Other", "const:EncryptedUniquenessValidator"]),
      rubyCompat: "prepend",
    };
    expect(compareCallArgs(ruby, wrongReceiver).verdict).toBe("mismatch");
  });

  it("does not align a bare prepend that is not the ruby-compat export", () => {
    expect(
      compareCallArgs(
        ruby,
        site("prepend", ["const:UniquenessValidator", "const:EncryptedUniquenessValidator"]),
      ).verdict,
    ).toBe("mismatch");
  });
});

describe("a native hash form's literal key (RFC 0190)", () => {
  const on = (name: string, recv: string, args: string[], flags: string[] = []): CallSite => ({
    ...site(name, args, flags),
    recv,
  });
  const verdict = (ruby: CallSite, ...ts: CallSite[]) =>
    pairCallSites(
      comparableRubySites([ruby], ts, () => false),
      ts,
    ).map((p) => compareCallArgs(p.ruby, p.ts).verdict);
  const publicDelete = on("delete", "id:options", ["sym:public"], ["weak"]);

  it("passes options.delete(:public) with delete options.public", () => {
    expect(verdict(publicDelete, on("@delete", "id:options", ["str:public"]))).toEqual(["match"]);
  });

  it("reports options.delete(:public) with delete options.private as a shape row", () => {
    const [pair] = pairCallSites([publicDelete], [on("@delete", "id:options", ["str:private"])]);
    expect(compareCallArgs(pair.ruby, pair.ts)).toEqual({
      verdict: "mismatch",
      class: "shape",
      rubyArgs: ["str:public"],
      tsArgs: ["str:private"],
    });
  });

  it('passes options.key?(:only_path) with "onlyPath" in options', () => {
    const ruby = on("key?", "id:@options", ["sym:only_path"]);
    expect(verdict(ruby, on("@in", "id:options", ["str:onlyPath"]))).toEqual(["match"]);
  });

  it("pairs an ivar receiver with this._options and compares its key", () => {
    const ruby = on("key?", "id:@options", ["sym:only_path"]);
    expect(verdict(ruby, on("@in", "id:_options", ["str:onlyPath"]))).toEqual(["match"]);
    const [pair] = pairCallSites([ruby], [on("@in", "id:_options", ["str:wrongKey"])]);
    expect(compareCallArgs(pair.ruby, pair.ts)).toMatchObject({
      verdict: "mismatch",
      class: "shape",
    });
  });

  it("does not pair a Ruby local with this._options", () => {
    const ruby = on("key?", "id:options", ["sym:only_path"]);
    expect(verdict(ruby, on("@in", "id:_options", ["str:onlyPath"]))).toEqual([]);
  });

  it("reads a colon-spelled key as the Symbol, and only for a Symbol", () => {
    const form = on("@delete", "id:env", ["str::params"]);
    expect(verdict(on("delete", "id:env", ["sym:params"]), form)).toEqual(["match"]);
    expect(verdict(on("delete", "id:env", ["str:params"]), form)).toEqual(["mismatch"]);
  });

  it("compares a String key verbatim", () => {
    const ruby = on("delete", "id:env", ["str:only_path"]);
    expect(verdict(ruby, on("@delete", "id:env", ["str:only_path"]))).toEqual(["match"]);
    expect(verdict(ruby, on("@delete", "id:env", ["str:onlyPath"]))).toEqual(["mismatch"]);
  });

  it.each(["has_key?", "include?", "member?"])("compares the key of %s against @in", (name) => {
    const ruby = on(name, "id:@options", ["sym:only_path"]);
    expect(verdict(ruby, on("@in", "id:options", ["str:onlyPath"]))).toEqual(["match"]);
    expect(verdict(ruby, on("@in", "id:options", ["str:path"]))).toEqual(["mismatch"]);
  });

  it("does not compare a computed key on either side", () => {
    expect(
      verdict(on("delete", "id:options", ["id:key"]), on("@delete", "id:options", ["str:public"])),
    ).toEqual(["skip"]);
    expect(verdict(publicDelete, on("@delete", "id:options", ["id:key"]))).toEqual(["skip"]);
  });

  it("pairs a form only with the Ruby site on the same receiver name", () => {
    expect(verdict(publicDelete, on("@delete", "id:other", ["str:private"]))).toEqual([]);
    expect(
      verdict(on("delete", "call:env", ["sym:public"]), on("@delete", "id:env", ["str:public"])),
    ).toEqual(["match"]);
  });

  it("prefers the form holding the Ruby key over a sibling on the same receiver", () => {
    const pairs = pairCallSites(
      [publicDelete],
      [on("@delete", "id:options", ["str:etag"]), on("@delete", "id:options", ["str:public"])],
    );
    expect(pairs.map((p) => p.ts.args)).toEqual([["str:public"]]);
  });

  it("leaves a weak site dropped when the body has no form on its receiver", () => {
    expect(
      comparableRubySites([publicDelete], [site("hashDelete", ["id:options"])], () => false),
    ).toEqual([]);
  });
});

describe("compareCallArgs visibility flag", () => {
  it("drops respond_to?(name, true)'s visibility boolean against a one-argument port", () => {
    const ruby = site("respond_to?", ["id:name", "bool:true"]);
    expect(compareCallArgs(ruby, site("rbObjRespondTo", ["id:this", "id:name"])).verdict).toBe(
      "match",
    );
    const forwarded = site("respond_to_missing?", ["id:name", "id:include_private"]);
    expect(compareCallArgs(forwarded, site("respondToMissing", ["id:name"])).verdict).toBe("match");
  });

  it("keeps methods(false), which is not a visibility flag", () => {
    expect(compareCallArgs(site("methods", ["bool:false"]), site("methods", [])).verdict).toBe(
      "mismatch",
    );
  });

  it("shares its visibility parameters with extract-ruby-api.rb", async () => {
    const { readFile } = await import("node:fs/promises");
    const rb = await readFile(
      new URL("../../lib/api-compare/extract-ruby-api.rb", import.meta.url),
      "utf-8",
    );
    const names = /VISIBILITY_PARAM_NAMES = %w\[([^\]]*)\]/.exec(rb)![1].split(/\s+/);
    expect([...VISIBILITY_PARAMS].map((p) => p.slice(3)).sort()).toEqual(names.sort());
  });

  it("still compares a non-boolean second argument", () => {
    const ruby = site("respond_to?", ["id:name", "id:other"]);
    expect(compareCallArgs(ruby, site("respondTo", ["id:name"]))).toMatchObject({
      verdict: "mismatch",
      class: "shape",
    });
  });
});

describe("compareCallArgs Enumerable free functions", () => {
  const ts = (name: string, args: string[], flags: string[] = []): CallSite => ({
    ...site(name, args, flags),
    rubyCompat: name,
  });

  it("reads argument 1 as the receiver and a trailing callback as the block", () => {
    const partition = { ...site("partition", [], ["blockpass", "blockarg=sym:x"]), recv: "id:xs" };
    expect(compareCallArgs(partition, ts("partition", ["id:xs", "id:fn"])).verdict).not.toBe(
      "mismatch",
    );
    const slice = { ...site("each_slice", ["num:2"], ["block"]), recv: "id:xs" };
    expect(compareCallArgs(slice, ts("eachSlice", ["id:xs", "num:2", "id:fn"])).verdict).toBe(
      "match",
    );
  });

  it("still flags a differing argument", () => {
    const slice = { ...site("each_slice", ["num:2"], ["block"]), recv: "id:xs" };
    expect(compareCallArgs(slice, ts("eachSlice", ["id:xs", "num:3"], ["block"]))).toMatchObject({
      verdict: "mismatch",
      class: "shape",
    });
  });
});

describe("inherited-constructor padding", () => {
  const p = (name: string, kind: ParamInfo["kind"]): ParamInfo => ({ name, kind });
  const cls = (name: string, file: string, superclass?: string, ctor?: ParamInfo[]): ClassInfo => ({
    name,
    file,
    ...(superclass ? { superclass } : {}),
    includes: [],
    extends: [],
    instanceMethods: ctor ? [{ name: "constructor", params: ctor } as MethodInfo] : [],
    classMethods: [],
  });
  const entities = new Map<string, ClassInfo[]>([
    ["MoneyDecoder", [cls("MoneyDecoder", "oid/money.ts", "SimpleDecoder")]],
    ["SimpleDecoder", [cls("SimpleDecoder", "simple-decoder.ts", "Coder")]],
    [
      "Coder",
      [cls("Coder", "coder.ts", undefined, [p("hash", "optional"), p("kwargs", "optional")])],
    ],
  ]);
  const ruby = site("new", ["kwargs{name=str:money,oid=num:790}"]);
  const tsCall = site("constructor", ["nil", "kwargs{name=str:money,oid=num:790}"]);

  it("drops the hash padding before kwargs through the class's inherited constructor", () => {
    const sigs = constructorSigsThroughSuperclass(entities, "MoneyDecoder", "adapter.ts");
    expect(sigs).toEqual([[p("hash", "optional"), p("kwargs", "optional")]]);
    expect(compareCallArgs(ruby, tsCall, undefined, sigs).verdict).toBe("match");
  });

  it("does not resolve an unknown class or a call-expression superclass", () => {
    expect(constructorSigsThroughSuperclass(entities, "Unknown", "adapter.ts")).toBeUndefined();
    const delegated = new Map(entities);
    delegated.set("Wrapper", [cls("Wrapper", "wrapper.ts", "DelegateClass(Coder)")]);
    expect(constructorSigsThroughSuperclass(delegated, "Wrapper", "adapter.ts")).toBeUndefined();
  });

  it("reads a root class with no constructor as JS's implicit zero-parameter one", () => {
    const rooted = new Map([["Plain", [cls("Plain", "plain.ts")]]]);
    const sigs = constructorSigsThroughSuperclass(rooted, "Plain", "adapter.ts");
    expect(sigs).toEqual([[]]);
    expect(compareCallArgs(ruby, tsCall, undefined, sigs).verdict).toBe("mismatch");
  });
});

describe("a receiver-restricted native spelling (NATIVE_RECEIVER_KINDS)", () => {
  it("reads merge! as Object.assign only on a plain-object receiver", () => {
    const ts = site("foo", ["call:assign"]);
    expect(compareCallArgs(site("foo", ["call:merge!~hash"]), ts).verdict).toBe("match");
    expect(compareCallArgs(site("foo", ["call:merge!~const"]), ts).verdict).toBe("mismatch");
    expect(compareCallArgs(site("foo", ["call:merge!~self"]), ts).verdict).toBe("mismatch");
  });

  it("reports a matched argument without its receiver kind", () => {
    const result = compareCallArgs(
      site("foo", ["call:dup~local", "id:a"]),
      site("foo", ["call:dup", "id:b"]),
    );
    expect(result.rubyArgs).toEqual(["ref:dup", "ref:a"]);
    const denied = compareCallArgs(site("foo", ["call:dup~class"]), site("foo", ["call:slice"]));
    expect(denied.rubyArgs).toEqual(["ref:dup~class"]);
    const credited = compareCallArgs(
      site("foo", ["call:merge!~hash", "id:a"]),
      site("foo", ["call:assign", "id:b"]),
    );
    expect(credited.rubyArgs).toEqual(["ref:merge!", "ref:a"]);
  });

  it("keeps a refused receiver kind on a kwargs value", () => {
    const result = compareCallArgs(
      site("foo", ["kwargs{k=call:merge!~const}"]),
      site("foo", ["kwargs{k=call:assign}"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.rubyArgs[0]).toContain("merge!~const");
    const matched = compareCallArgs(
      site("foo", ["kwargs{k=call:merge!~hash}"]),
      site("foo", ["kwargs{k=call:assign}"]),
    );
    expect(matched.rubyArgs[0]).not.toContain("~");
  });

  it("leaves a tilde inside a string literal alone", () => {
    const result = compareCallArgs(site("foo", ["str:~root"]), site("foo", ["str:other"]));
    expect(result.rubyArgs).toEqual(["str:~root"]);
  });

  it("reads flatten as flat only on an Array receiver", () => {
    const ts = site("foo", ["call:flat"]);
    expect(compareCallArgs(site("foo", ["call:flatten~array"]), ts).verdict).toBe("match");
    expect(compareCallArgs(site("foo", ["call:flatten~hash"]), ts).verdict).toBe("mismatch");
  });

  it("refuses a native spelling whose TS receiver is not an Array or plain object", () => {
    const result = compareCallArgs(
      site("foo", ["call:merge!~local", "id:a"]),
      site("foo", ["call:assign~other", "id:a"]),
    );
    expect(result.verdict).toBe("mismatch");
    expect(result.rubyArgs).toEqual(["ref:merge!~local", "ref:a"]);
    expect(result.tsArgs).toEqual(["ref:assign~other", "ref:a"]);
  });

  it("drops a TS receiver kind from an argument the comparison did not refuse", () => {
    const result = compareCallArgs(
      site("foo", ["call:filter~local", "id:a"]),
      site("foo", ["call:filter~other", "id:b"]),
    );
    expect(result.tsArgs).toEqual(["ref:filter", "ref:b"]);
  });
});
