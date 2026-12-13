import { describe, it, expect } from "vitest";
import {
  classifyPair,
  differingRefPairs,
  classifyRow,
  refName,
  NAMING_CLASSES,
  isEquivalentSpelling,
} from "../../lib/api-compare/naming-taxonomy.js";
import { JS_RESERVED_WORDS } from "@blazetrails/parity/conventions";

describe("classifyPair", () => {
  // postgresql_adapter.rb:781's second parameter is `default`.
  it("names a Ruby identifier JS will not accept", () => {
    expect(classifyPair("default", "defaultValue")).toBe("js-reserved-word");
    expect(classifyPair("class", "klass")).toBe("js-reserved-word");
  });

  // `size` → `length` is the construct; `size` → `n` is somebody not carrying
  // the Rails name, which is free fidelity and stays burndown work.
  it("names a Ruby construct spelled as its JS builtin, and only that spelling", () => {
    expect(classifyPair("inject", "reduce")).toBe("no-js-equivalent");
    expect(classifyPair("last", "at")).toBe("no-js-equivalent");
    expect(classifyPair("Module.constructor", "defineProperty")).toBe("no-js-equivalent");
    expect(classifyPair("constructor", "defineProperty")).toBe("burndown");
    expect(classifyPair("size", "n")).toBe("burndown");
  });

  // The recorder camelCases a plain Ruby `ref:` identifier, so a multi-word
  // key only ever reaches here in its camel spelling (abstract-adapter.ts's
  // `object_id` records as `objectId`) — matching snake_case alone missed the
  // whole `to_*` family and read four permanent rows as burndown work.
  it("names a Ruby construct under the camelCased spelling the recorder gives it", () => {
    expect(classifyPair("objectId", "this")).toBe("no-js-equivalent");
    expect(classifyPair("toI", "parseInt")).toBe("no-js-equivalent");
    expect(classifyPair("toS", "toString")).toBe("no-js-equivalent");
    // Ruby's `to_s` against an already-`string` TS parameter is the mirror
    // image of the implicit-to_s class — there is nothing for TS to spell.
    expect(classifyPair("toS", "fetchValue")).toBe("implicit-to-s");
  });

  it("names a Ruby core call spelled as the ruby-compat export that ports it", () => {
    expect(classifyPair("float", "kernelFloat")).toBe("no-js-equivalent");
    expect(classifyPair("integer", "kernelInteger")).toBe("no-js-equivalent");
    expect(classifyPair("escape", "regexpEscape")).toBe("no-js-equivalent");
    expect(classifyPair("float", "value")).toBe("burndown");
  });

  // The recorder token-renames the TS side as well, so `rbInspect` records as
  // `jsInspect`; only that spelling can ever reach here.
  it("names an rb-prefixed ruby-compat export under the spelling the recorder gives it", () => {
    expect(classifyPair("inspect", "jsInspect")).toBe("no-js-equivalent");
  });

  // core_ext/array/conversions.rb:191 `underscore(first.class.name)` against
  // array-utils.ts' `underscore(rbObjClassname(first))`: the chain records as
  // `name`, the export as `jsObjClassname`.
  it("names a Ruby call chain spelled as the one ruby-compat export that ports it", () => {
    expect(classifyPair("name", "jsObjClassname")).toBe("no-js-equivalent");
    expect(classifyPair("name", "klassName")).toBe("burndown");
    expect(classifyPair("constructor", "jsObjClassname")).toBe("burndown");
  });

  it("names the trailties generator idioms: async read, Object.assign, slice, rbFBinding", () => {
    expect(classifyPair("read", "readAsync")).toBe("no-js-equivalent");
    expect(classifyPair("merge!", "assign")).toBe("no-js-equivalent");
    expect(classifyPair("drop", "slice")).toBe("no-js-equivalent");
    expect(classifyPair("binding", "jsFBinding")).toBe("no-js-equivalent");
    expect(classifyPair("binread", "strNew")).toBe("encoding-tag");
    expect(classifyPair("server", "jsModName")).toBe("burndown");
    expect(classifyPair("klass", "dasherize")).toBe("burndown");
    expect(
      classifyPair(
        "action",
        "dasherize",
        undefined,
        undefined,
        "trailties generators/tse/controller/controller-generator.ts",
      ),
    ).toBe("no-js-equivalent");
    expect(
      classifyPair("server", "jsModName", undefined, undefined, "trailties commands/server.ts"),
    ).toBe("no-js-equivalent");
    expect(classifyPair("action", "underscore")).toBe("burndown");
  });

  it("names what the conventions table itself produces", () => {
    expect(classifyPair("primary_class?", "isPrimaryClass")).toBe("conventions-rename");
    expect(classifyPair("@callbacks", "_callbacks")).toBe("conventions-rename");
  });

  // The recorder normalizes Ruby `self` to `this` before it reaches the row.
  it("names the mixin receiver Ruby writes as self", () => {
    expect(classifyPair("self", "target")).toBe("module-mixin-receiver");
    expect(classifyPair("this", "target")).toBe("module-mixin-receiver");
    expect(classifyPair("options", "opts")).toBe("burndown");
  });

  // migration.rb:1422 `migration.migrate(@direction)` vs migration.ts:2575
  // `migrate(this._direction)`; attribute_methods.rb:47 `include
  // @generated_attribute_methods` vs attribute-methods.ts:285
  // `include(this, this._generatedAttributeMethods)`.
  it("reads a Ruby ivar's _ spelling as the conventions rename and a method's as debt", () => {
    expect(classifyPair("@direction", "_direction")).toBe("conventions-rename");
    expect(classifyPair("direction", "_direction")).toBe("ivar-underscore");
    expect(classifyPair("generated_attribute_methods", "_generatedAttributeMethods")).toBe(
      "ivar-underscore",
    );
    expect(classifyPair("direction", "_dir")).toBe("burndown");
  });

  // encrypted_configuration.rb:113 `deep_transform(config)` vs
  // encrypted-configuration.ts `deepTransform(this._config)`.
  it("reads a ratified awaited-memo peek as permanent only at its cited site", () => {
    expect(
      classifyPair(
        "config",
        "_config",
        undefined,
        undefined,
        "activesupport encrypted-configuration.ts",
      ),
    ).toBe("awaited-memo-peek");
    expect(classifyPair("config", "_config", undefined, undefined, "activesupport other.ts")).toBe(
      "ivar-underscore",
    );
  });

  // attribute.rb:56 `type.changed_in_place?(@value_for_database, value)` vs
  // attribute.ts `this.type!.isChangedInPlace(this.__valueForDatabase, this.value())`:
  // `_valueForDatabase` is the port of `_value_for_database` (attribute.rb:165).
  it("names an ivar whose underscore spelling is taken by a Rails _method", () => {
    expect(classifyPair("value_for_database", "__valueForDatabase")).toBe("ivar-method-collision");
    expect(classifyPair("valueForDatabase", "__valueForDatabase")).toBe("ivar-method-collision");
    expect(classifyPair("valueForDatabase", "__cachedValue")).toBe("burndown");
    // A doubled underscore alone proves no collision — the arm is scoped to the cited ivars.
    expect(classifyPair("direction", "__direction")).toBe("burndown");
  });

  // model_schema.rb:433 `columns_hash.values` vs model-schema.ts:775
  // `Object.values(columnsHash.call(this))`.
  it("names the mixin call the module-mixin idiom records as the outermost callee", () => {
    const thisTyped = new Set(["columnsHash", "viewPaths"]);
    expect(classifyPair("columns_hash", "call", thisTyped)).toBe("module-mixin-call");
    expect(classifyPair("_view_paths", "call", thisTyped)).toBe("module-mixin-call");
    // A TS `call` the Ruby name cannot account for stays convergeable: the class
    // is permanent, so an unqualified `ref:call` must never fall into it.
    expect(classifyPair("some_method", "call", thisTyped)).toBe("burndown");
    expect(classifyPair("columns_hash", "call")).toBe("burndown");
  });

  // belongs_to_association.rb:47 `writer(owner.instance_exec(&block))` vs
  // belongs-to-association.ts:76 `await this.writer(await block(this.owner))`.
  it("names the block idiom Ruby writes as instance_exec", () => {
    expect(classifyPair("instance_exec", "block")).toBe("block-idiom");
    expect(classifyPair("instanceExec", "block")).toBe("block-idiom");
    // Ruby reflection reaching another object's ivar: the TS side is the field
    // read itself (persistence.rb:491 `becoming.instance_variable_get(:@attributes)`
    // → `becoming._attributes`), so the class keys on the Ruby name alone.
    expect(classifyPair("instanceVariableGet", "_attributes")).toBe("ivar-reflection");
    expect(classifyPair("instance_variable_set", "_attributes")).toBe("ivar-reflection");
    // A Ruby block passed as a trailing `{ }` reaches TS as a callback
    // argument spelled `block` (locator.rb:223 `model_class.unscoped { yield }`
    // → `klass.unscoped(block)`), so the arm keys on the TS spelling alone.
    expect(classifyPair("modelClass", "block")).toBe("block-idiom");
    expect(classifyPair("instance_exec", "proc")).toBe("burndown");
    // A Ruby parameter that merely happens to be named `block` is ordinary
    // burndown — the arm is scoped to the cited Ruby call sites.
    expect(classifyPair("payload", "block")).toBe("burndown");
  });

  it("names Symbol#name as symbolToS at its cited site only", () => {
    const at = (site?: string) => classifyPair("name", "symbolToS", undefined, undefined, site);
    expect(at("arel select-manager.ts")).toBe("no-js-equivalent");
    expect(at("arel table.ts")).toBe("burndown");
    expect(at()).toBe("burndown");
  });

  // to_sql.rb:874 `quote_table_name(name)` with a composite-PK Array vs
  // to-sql.ts `quoteTableName(toS(name))`; postgresql_adapter.rb's remove_index
  // `quote_table_name(index_to_remove)` vs `.toString()` on the Name.
  it("names Ruby's implicit to_s where TS spells the conversion", () => {
    expect(classifyPair("name", "toS")).toBe("implicit-to-s");
    expect(classifyPair("indexToRemove", "toString")).toBe("implicit-to-s");
    expect(classifyPair("toS", "attrName")).toBe("implicit-to-s");
    // `inspect` → `toString` is unconvergeable for the stronger reason.
    expect(classifyPair("inspect", "toString")).toBe("no-js-equivalent");
  });

  // static.rb:145 `File.join(@root, path.b)` vs static.ts `File.join(this.root, path)`.
  it("names String#b dropped for the receiver as an encoding tag", () => {
    expect(classifyPair("b", "path")).toBe("encoding-tag");
    expect(classifyPair("b", "data")).toBe("burndown");
  });

  // deflater.rb:105-106 `gzip.write(part)` vs deflater.ts `gzip.write(Buffer.from(part, "binary"))`.
  it("names an ASCII-8BIT read handed to a byte sink as an encoding tag", () => {
    expect(classifyPair("part", "from")).toBe("encoding-tag");
    expect(classifyPair("part", "data")).toBe("burndown");
  });

  // Ruby builtins whose TS spelling is the free function or method doing the
  // same work: locator.rb:107 `compact`, base.rb:282 `File.read`,
  // flatten.rb:100 `gsub`, base.rb:269 `inspect`.
  it("names the Ruby builtins TS spells under another name", () => {
    expect(classifyPair("compact", "filter")).toBe("no-js-equivalent");
    expect(classifyPair("read", "readFile")).toBe("no-js-equivalent");
    expect(classifyPair("gsub", "replaceAll")).toBe("no-js-equivalent");
    expect(classifyPair("inspect", "inspectError")).toBe("no-js-equivalent");
    expect(classifyPair("strip", "trim")).toBe("no-js-equivalent");
  });
});

describe("classifyRow", () => {
  it("classifies the one pair that differs, ignoring matches and non-ref arguments", () => {
    expect(classifyRow(["ref:a", "const:Hash"], ["ref:a", "const:Hash"])).toBe("burndown");
    expect(classifyRow(["ref:a", "ref:inject"], ["ref:a", "ref:reduce"])).toBe("no-js-equivalent");
  });

  // associations/association.rb:250 `strict_loading_violation!(owner: owner.class, …)`.
  it("classifies a pair nested under the same kwarg key", () => {
    expect(
      classifyRow(
        ["kwargs{owner=ref:class,reflection=ref:reflection}"],
        ["kwargs{owner=ref:constructor,reflection=ref:reflection}"],
      ),
    ).toBe("js-reserved-word");
  });

  // A row is only closeable when EVERY identifier it differs on is, so one
  // convergeable pair keeps the whole row out of any baseline.
  it("reports a mixed row by its convergeable pair, never as permanent", () => {
    expect(classifyRow(["ref:inject", "ref:options"], ["ref:reduce", "ref:opts"])).toBe("burndown");
  });
});

describe("the taxonomy itself", () => {
  // The split IS the story: a permanent class earns one shared reviewed reason,
  // a convergeable one is never baselined (CLAUDE.md — converge, never ratify).
  it("gives every class a distinct name, a reviewed reason, and the right permanence", () => {
    expect(new Set(NAMING_CLASSES.map((c) => c.name)).size).toBe(NAMING_CLASSES.length);
    for (const c of NAMING_CLASSES) expect(c.reason.length).toBeGreaterThan(40);
    expect(NAMING_CLASSES.filter((c) => c.permanent).map((c) => c.name)).toEqual([
      "js-reserved-word",
      "no-js-equivalent",
      "conventions-rename",
      "ivar-method-collision",
      "module-mixin-call",
      "block-idiom",
      "ivar-reflection",
      "implicit-to-s",
      "encoding-tag",
      "awaited-load",
      "awaited-memo-peek",
    ]);
  });

  it("reads a bare ref name and leaves other argument forms alone", () => {
    expect(refName("ref:foo")).toBe("foo");
    expect(refName("const:Foo")).toBeUndefined();
    expect(JS_RESERVED_WORDS.has("default")).toBe(true);
  });
});

describe("differingRefPairs receiver-dropping conversions", () => {
  // sqlite3_adapter.rb:128-129 `@config.merge(database: @config[:database].to_s, …)`.
  it("does not file a nested to_s against the port's toString as a rename", () => {
    expect(
      differingRefPairs(
        ["ref:config", "kwargs{database=ref:toS,resultsAsHash=bool:true}"],
        ["ref:_config", "kwargs{database=ref:toString,resultsAsHash=bool:true}"],
      ),
    ).toEqual([["config", "_config"]]);
  });
});

describe("isEquivalentSpelling", () => {
  it("credits merge! as assign on a plain-object receiver, not a Hash-kind one", () => {
    expect(isEquivalentSpelling("merge!", "assign", undefined, "hash")).toBe(true);
    expect(isEquivalentSpelling("merge!", "assign", undefined, "local")).toBe(true);
    expect(isEquivalentSpelling("merge!", "assign", undefined, "const")).toBe(false);
    expect(isEquivalentSpelling("merge!", "assign", undefined, "self")).toBe(false);
    expect(isEquivalentSpelling("merge!", "assign")).toBe(false);
    expect(isEquivalentSpelling("merge!", "assign", undefined, "local", "other")).toBe(false);
    expect(isEquivalentSpelling("findAll", "filter", undefined, "array")).toBe(true);
    expect(isEquivalentSpelling("findAll", "filter", undefined, "hash")).toBe(false);
  });

  it("reads a JS builtin and a ruby-compat export as equal", () => {
    expect(isEquivalentSpelling("upcase", "toUpperCase")).toBe(true);
    expect(isEquivalentSpelling("array", "jsFArray")).toBe(true);
    expect(isEquivalentSpelling("@options", "_options")).toBe(true);
  });

  it("does not read a non-ivar foo as equal to _foo", () => {
    expect(isEquivalentSpelling("options", "_options")).toBe(false);
  });

  it("keeps cited one-off pairs and the classes with a real difference as rows", () => {
    expect(isEquivalentSpelling("count", "length")).toBe(false);
    expect(isEquivalentSpelling("function", "fn")).toBe(false);
    expect(isEquivalentSpelling("b", "path")).toBe(false);
    expect(isEquivalentSpelling("name", "toS")).toBe(false);
    expect(isEquivalentSpelling("options", "opts")).toBe(false);
  });
});

describe("public_send", () => {
  it("reads Kernel#public_send against rbFSend's recorded send as equal", () => {
    expect(isEquivalentSpelling("publicSend", "send")).toBe(true);
  });
});
