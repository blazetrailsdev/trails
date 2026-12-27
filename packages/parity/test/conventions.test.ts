import { describe, it, expect } from "vitest";
import { access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  snakeToCamel,
  rubyMethodToTs,
  rubyMethodToTsIgnoringSkip,
  SKIP_TS_MIRROR_IS_DRIFT,
  rubyFileToTs,
  RUBY_FILE_TS_OVERRIDES,
  hasRubyFileTsOverride,
  rubyFileTsOverride,
  SKIP,
  SKIP_GROUPS,
  ARITY_OVERRIDE_GROUPS,
  isArityOverridden,
  RUBY_ONLY_CLASSES,
  SCOPED_SKIP_GROUPS,
  scopedSkipMirrorCandidates,
  scopedSkipMirrorName,
  isRubyOnlyClass,
  INHERITANCE_SKIP_CLASSES,
  isInheritanceSkipClass,
  isScopedSkip,
  ALREADY_PREDICATE_PREFIXES,
  TOKEN_RENAMES,
  explainConventions,
  PROTOCOL_DEFINITION_NAMES,
  PROTOCOL_DEFINITION_ENROLLED_PACKAGES,
  PROTOCOL_CALL_ENROLLED_PACKAGES,
  HOOK_DEFINITION_ENROLLED_PACKAGES,
  HOOK_DEFINITION_NAMES,
  rubyCallToTs,
} from "../lib/conventions.js";

describe("snakeToCamel", () => {
  it("converts standard snake_case to camelCase", () => {
    expect(snakeToCamel("has_many")).toBe("hasMany");
    expect(snakeToCamel("dispatch_cache")).toBe("dispatchCache");
    expect(snakeToCamel("collect_optimizer_hints")).toBe("collectOptimizerHints");
  });

  it("preserves leading underscores", () => {
    expect(snakeToCamel("_load_from")).toBe("_loadFrom");
    expect(snakeToCamel("_extract")).toBe("_extract");
  });

  it("collapses underscore-before-Capital so Rails dot-notation names camelCase cleanly", () => {
    // Drives the parity:api bridge that lets `visit_Arel_Nodes_X` Ruby
    // methods match `visitArelNodesX` TS methods.
    expect(snakeToCamel("visit_Arel_Nodes_SelectStatement")).toBe("visitArelNodesSelectStatement");
    expect(snakeToCamel("visit_Arel_Table")).toBe("visitArelTable");
    expect(snakeToCamel("visit_Arel_Attributes_Attribute")).toBe("visitArelAttributesAttribute");
    expect(snakeToCamel("visit_ActiveModel_Attribute")).toBe("visitActiveModelAttribute");
  });

  it("collapses runs of underscores (Ruby private-alias-target convention)", () => {
    // `def visit__regexp` in Rails dot.rb is the private alias target for
    // `visit_Arel_Nodes_Regexp` and friends. The TS form is `visitRegexp`
    // — runs of underscores collapse the same as a single underscore.
    expect(snakeToCamel("visit__regexp")).toBe("visitRegexp");
    expect(snakeToCamel("visit__no_edges")).toBe("visitNoEdges");
    expect(snakeToCamel("visit__children")).toBe("visitChildren");
  });

  it("handles single-segment names unchanged", () => {
    expect(snakeToCamel("name")).toBe("name");
    expect(snakeToCamel("expr")).toBe("expr");
  });

  it("renames `erb` token to `tse` (trails uses .tse in place of .erb)", () => {
    expect(snakeToCamel("erb")).toBe("tse");
    expect(snakeToCamel("erb_handler")).toBe("tseHandler");
    expect(snakeToCamel("compile_erb")).toBe("compileTse");
    expect(snakeToCamel("compile_erb_template")).toBe("compileTseTemplate");
    expect(snakeToCamel("_erb_source")).toBe("_tseSource");
  });

  it("renames `ERB` and `Erb` constant-token casings (dot-notation names)", () => {
    // Mirrors the `visit_Arel_Nodes_X` dot-notation pattern: Ruby methods that
    // walk constants embed module names verbatim as snake segments. ERB-token
    // constants (both ALL-CAPS like `ERB` and PascalCase like `Erb`) must
    // rename the same way for parity:api to match the TS counterpart.
    expect(snakeToCamel("visit_ERB")).toBe("visitTSE");
    expect(snakeToCamel("visit_ERB_Template")).toBe("visitTSETemplate");
    expect(snakeToCamel("visit_Erb_Node")).toBe("visitTseNode");
  });

  it("renames `rb` token to `js` (a Ruby source file is a JS one)", () => {
    // I18n::Backend::Base#load_rb evaluates a locale file written as executable
    // source in the host language; its port loads a `.js` locale module, so
    // `load_rb` has to resolve to `loadJs` for parity:api to match it.
    expect(snakeToCamel("load_rb")).toBe("loadJs");
    expect(snakeToCamel("rb")).toBe("js");
    expect(snakeToCamel("rb_handler")).toBe("jsHandler");
  });

  it("renames an `ERB` token that ends at a CamelCase boundary, not just `_`", () => {
    // Ruby class names arrive as one unsplit segment (`ERBUtilTest`), so a
    // rename that only ended at `_` or end-of-name left them spelled `ERB`
    // while `erb_util` became `tseUtil`. The token ends at the next capital
    // too, so a constant fragment carries the rename.
    expect(snakeToCamel("ERBUtilTest")).toBe("TSEUtilTest");
    expect(snakeToCamel("ErbTracker")).toBe("TseTracker");
    expect(snakeToCamel("erbHandler")).toBe("tseHandler");
    expect(snakeToCamel("visit_ERBUtil")).toBe("visitTSEUtil");
  });

  it("does NOT rename a CamelCase word that merely starts with `erb`", () => {
    // The `[A-Z]` lookahead widened where a token may END; it did not widen
    // where one may START. `Herbert` fails on the `H` before `erb`, and
    // `VerbMatcher` on the `V` — both would be renamed by a bare substring
    // rule.
    expect(snakeToCamel("Herbert")).toBe("Herbert");
    expect(snakeToCamel("VerbMatcher")).toBe("VerbMatcher");
    expect(snakeToCamel("http_VerbList")).toBe("httpVerbList");
    expect(snakeToCamel("SuperbThing")).toBe("SuperbThing");
  });

  it("does NOT rename `erb` when it appears as a substring of another token", () => {
    // Guard: only standalone snake-case segments should be substituted,
    // not embedded substrings like `verb`, `verbatim`, `superb`, `reverb`.
    expect(snakeToCamel("verb")).toBe("verb");
    expect(snakeToCamel("verbatim_copy")).toBe("verbatimCopy");
    expect(snakeToCamel("http_verb")).toBe("httpVerb");
    expect(snakeToCamel("superb_thing")).toBe("superbThing");
    // `erb` must keep winning the alternation over the shorter `rb`.
    expect(snakeToCamel("compile_erb")).toBe("compileTse");
  });

  it("spells the Bundler phrases as install", () => {
    expect(snakeToCamel("run_bundle")).toBe("runInstall");
    expect(snakeToCamel("bundle_command")).toBe("installCommand");
    expect(snakeToCamel("bundle_install")).toBe("install");
    expect(snakeToCamel("skip_bundle")).toBe("skipInstall");
    expect(snakeToCamel("load_bundle")).toBe("loadBundle");
  });

  it("spells a `ruby` token as `Ruby`", () => {
    expect(snakeToCamel("load_ruby_config")).toBe("loadRubyConfig");
  });

  it("renames rails as a whole token only", () => {
    expect(snakeToCamel("rails_env")).toBe("trailsEnv");
    expect(snakeToCamel("from_rails_root")).toBe("fromTrailsRoot");
    expect(snakeToCamel("guardrails")).toBe("guardrails");
    expect(snakeToCamel("trails_env")).toBe("trailsEnv");
    expect(rubyFileToTs("rails/dom/testing.rb")).not.toContain("ttrails");
  });

  it("honors every TOKEN_RENAMES entry", () => {
    // The `rb: js` entry was dead code on main until #6043 — the table and the
    // substitution's alternation were two sources of truth and drifted. The
    // pattern is derived from the table now; this asserts every key is reachable
    // so a future entry cannot go unhonored while the generated conventions doc
    // advertises it as live.
    for (const [tok, renamed] of Object.entries(TOKEN_RENAMES)) {
      expect(snakeToCamel(tok)).toBe(renamed);
      expect(snakeToCamel(`load_${tok}`)).toBe(
        `load${renamed[0].toUpperCase()}${renamed.slice(1)}`,
      );
    }
  });

  it("honors every TOKEN_RENAMES entry in file paths too", () => {
    // The file-path substitution used to restate `erb` as a third hard-coded
    // spelling of the table, so a new entry reached method names and NOT paths
    // — the same dead-code shape the `rb` entry had. Both patterns derive from
    // the table now.
    for (const [tok, renamed] of Object.entries(TOKEN_RENAMES)) {
      expect(rubyFileToTs(`${tok}.rb`)).toBe(`${renamed}.ts`);
      expect(rubyFileToTs(`${tok}/util.rb`)).toBe(`${renamed}/util.ts`);
      expect(rubyFileToTs(`core_ext/${tok}_util.rb`)).toBe(`core-ext/${renamed}-util.ts`);
    }
  });

  it("renames the `rubocop` token to `eslint` (trails lints with ESLint)", () => {
    expect(rubyMethodToTs("apply_rubocop_autocorrect_after_generate!")).toContain(
      "applyEslintAutocorrectAfterGenerateBang",
    );
    expect(snakeToCamel("skip_rubocop")).toBe("skipEslint");
    expect(snakeToCamel("create_rubocop_file")).toBe("createEslintFile");
    expect(snakeToCamel("rubocop")).toBe("eslint");
    expect(snakeToCamel("RuboCop")).toBe("ESLint");
    expect(snakeToCamel("RuboCopConfig")).toBe("ESLintConfig");
    expect(snakeToCamel("Rubocop_Runner")).toBe("EslintRunner");
    expect(rubyFileToTs("templates/rubocop.yml.tt")).toBe("templates/eslint.yml.tt.ts");
    expect(rubyFileToTs("bin/rubocop.tt")).toBe("bin/eslint.tt.ts");
  });

  it("renames the `capybara` token to `vitest` (trails system tests run on Vitest)", () => {
    expect(snakeToCamel("capybara")).toBe("vitest");
    expect(snakeToCamel("Capybara")).toBe("Vitest");
  });

  it("does NOT rename `rubocop` inside another token", () => {
    expect(snakeToCamel("rubocops")).toBe("rubocops");
    expect(snakeToCamel("run_rubocopper")).toBe("runRubocopper");
    expect(snakeToCamel("NotRuboCop")).toBe("NotRuboCop");
    expect(rubyFileToTs("rubocopper.rb")).toBe("rubocopper.ts");
  });

  it("does NOT rename a file-path token that appears as a substring", () => {
    expect(rubyFileToTs("http_verb.rb")).toBe("http-verb.ts");
    expect(rubyFileToTs("superb/thing.rb")).toBe("superb/thing.ts");
  });
});

/**
 * The candidate list minus the trailing `_`-prefixed private-helper spellings,
 * which every Ruby name now also offers and which are asserted on their own
 * below — so the pairing tests here keep reading as the ordering contract they
 * were written as.
 */
const bareCandidates = (name: string, siblings?: ReadonlySet<string>): string[] | null =>
  rubyMethodToTs(name, siblings)?.filter((c) => !c.startsWith("_")) ?? null;

const bareCandidatesIgnoringSkip = (name: string): string[] | null =>
  rubyMethodToTsIgnoringSkip(name)?.filter((c) => !c.startsWith("_")) ?? null;

describe("freeze / initialize_clone / klasses are scored, not skipped", () => {
  it("maps each to its camelCase spelling", () => {
    expect(bareCandidates("freeze")).toEqual(["freeze"]);
    expect(bareCandidates("initialize_clone")).toEqual(["initializeClone"]);
    expect(bareCandidates("klasses")).toEqual(["klasses"]);
  });
});

describe("rubyMethodToTsIgnoringSkip", () => {
  it("maps SKIP names that rubyMethodToTs refuses", () => {
    expect(rubyMethodToTs("clone")).toBeNull();
    expect(bareCandidatesIgnoringSkip("clone")).toEqual(["clone"]);
    expect(bareCandidatesIgnoringSkip("lookup_cast_type")).toEqual(["lookupCastType"]);
    expect(bareCandidatesIgnoringSkip("pretty_print")).toEqual(["prettyPrint"]);
  });

  it("maps nil? as a predicate, with no SKIP gate", () => {
    expect(bareCandidates("nil?")).toEqual(["isNil", "nil"]);
  });

  it("still refuses operators", () => {
    expect(rubyMethodToTsIgnoringSkip("==")).toBeNull();
  });
});

describe("HOOK_DEFINITION_NAMES", () => {
  it("is scored per definition in an enrolled package only", () => {
    expect(HOOK_DEFINITION_ENROLLED_PACKAGES.has("trailties")).toBe(true);
    expect(HOOK_DEFINITION_ENROLLED_PACKAGES.has("activerecord")).toBe(false);
    for (const name of HOOK_DEFINITION_NAMES) {
      expect(SKIP.has(name)).toBe(true);
      expect(rubyMethodToTs(name)).toBeNull();
      expect(rubyMethodToTs(name, undefined, "activerecord")).toBeNull();
      expect(rubyMethodToTs(name, undefined, "trailties")).not.toBeNull();
    }
  });

  it("spells a module hook as its symbol-keyed member", () => {
    for (const hook of ["included", "extended", "inherited"]) {
      expect(rubyMethodToTs(hook, undefined, "trailties")).toEqual([`[${hook}]`]);
    }
    expect(rubyMethodToTs("method_missing", undefined, "trailties")).toContain("methodMissing");
  });
});

describe("PROTOCOL_DEFINITION_NAMES", () => {
  const enrolled = [...PROTOCOL_DEFINITION_ENROLLED_PACKAGES][0];

  it("is scored per definition in an enrolled package only", () => {
    expect(PROTOCOL_DEFINITION_ENROLLED_PACKAGES.has("website")).toBe(false);
    for (const name of PROTOCOL_DEFINITION_NAMES) {
      expect(rubyMethodToTs(name)).toBeNull();
      expect(rubyMethodToTs(name, undefined, "website")).toBeNull();
      expect(rubyMethodToTs(name, undefined, enrolled)).toEqual(rubyMethodToTsIgnoringSkip(name));
    }
    expect(rubyMethodToTs("clone", undefined, enrolled)).toBeNull();
    expect(rubyMethodToTs("object_id", undefined, enrolled)).toBeNull();
  });

  it("left SKIP_GROUPS[0] and sits in a group of its own", () => {
    for (const name of PROTOCOL_DEFINITION_NAMES) {
      expect(SKIP_GROUPS[0].names).not.toContain(name);
      expect(SKIP.has(name)).toBe(true);
    }
  });

  it("spells to_a as toArray too", () => {
    expect(bareCandidatesIgnoringSkip("to_a")).toEqual(["toA", "toArray"]);
  });

  it("satisfies a copy hook with either hook spelling or an own dup / clone", () => {
    expect(bareCandidatesIgnoringSkip("initialize_copy")).toEqual([
      "initializeCopy",
      "initializeDup",
      "dup",
      "clone",
    ]);
    expect(bareCandidatesIgnoringSkip("initialize_dup")).toEqual([
      "initializeDup",
      "initializeCopy",
      "dup",
    ]);
    expect(
      rubyMethodToTs("initialize_copy", new Set(["dup", "initialize_copy"]), enrolled)?.filter(
        (c) => !c.startsWith("_"),
      ),
    ).toEqual(["initializeCopy", "initializeDup", "clone"]);
  });
});

describe("rubyCallToTs", () => {
  it("maps a call to a protocol name in an enrolled package only", () => {
    expect(PROTOCOL_CALL_ENROLLED_PACKAGES.has("website")).toBe(false);
    for (const name of PROTOCOL_DEFINITION_NAMES) {
      expect(rubyCallToTs(name, undefined)).toBeNull();
      expect(rubyCallToTs(name, "website")).toBeNull();
      expect(rubyCallToTs(name, "arel")).toEqual(rubyMethodToTsIgnoringSkip(name));
    }
    expect(rubyCallToTs("clone", "arel")).toBeNull();
    expect(rubyCallToTs("to_s", "activerecord")).toEqual(rubyMethodToTs("to_s"));
  });
});

describe("SKIP_TS_MIRROR_IS_DRIFT", () => {
  it("covers the Ruby hook groups only", () => {
    expect([...SKIP_TS_MIRROR_IS_DRIFT].sort()).toEqual(
      [
        "append_features",
        "const_missing",
        "extended",
        "inherited",
        "included",
        "prepend_features",
        "singleton_method_added",
      ].sort(),
    );
  });
});

describe("rubyMethodToTs", () => {
  it("maps any new that is not a class's own to the constructor only away from initialize", () => {
    const beside = new Set(["new", "initialize"]);
    expect(rubyMethodToTs("new", beside)).toBeNull();
    expect(rubyMethodToTs("new")).toEqual(["constructor", "new"]);
  });

  it("special-cases the common Ruby → JS aliases", () => {
    expect(rubyMethodToTs("to_s")).toEqual(["toString"]);
    expect(rubyMethodToTs("to_str")).toEqual(["toString"]);
    expect(rubyMethodToTs("to_json")).toEqual(["toJSON"]);
    expect(rubyMethodToTs("to_sql")).toEqual(["toSql"]);
    expect(rubyMethodToTs("initialize")).toEqual(["constructor"]);
  });

  it("transforms bang methods to *Bang", () => {
    expect(bareCandidates("save!")).toEqual(["saveBang"]);
  });

  it("strips the trailing `=` from setter methods", () => {
    expect(bareCandidates("name=")).toEqual(["name", "setName"]);
    expect(bareCandidates("attribute=")).toEqual(["attribute", "setAttribute", "attribute="]);
  });

  it("orders the setX candidate after the bare accessor for setter methods", () => {
    expect(bareCandidates("table_name=")).toEqual(["tableName", "setTableName"]);
    // Underscore-prefixed storage slots get no `setX` candidate at all.
    expect(rubyMethodToTs("_load_from=")).toEqual(["_loadFrom"]);
  });

  it("offers setX first when the Ruby reader of the same base also exists", () => {
    const siblings = new Set(["beginning_of_week", "beginning_of_week="]);
    expect(bareCandidates("beginning_of_week=", siblings)).toEqual([
      "setBeginningOfWeek",
      "beginningOfWeek",
    ]);
    // No paired reader: the bare accessor still comes first.
    expect(bareCandidates("table_name=", new Set(["table_name="]))).toEqual([
      "tableName",
      "setTableName",
    ]);
    // A Ruby `set_#{base}` of its own already owns the `setX` spelling.
    expect(
      bareCandidates(
        "content_type=",
        new Set(["content_type", "content_type=", "set_content_type"]),
      ),
    ).toEqual(["contentType", "setContentType"]);
    // A paired reader does not conjure a `setX` for a storage slot.
    expect(rubyMethodToTs("_load_from=", new Set(["_load_from", "_load_from="]))).toEqual([
      "_loadFrom",
    ]);
  });

  it("camelCases capitalized snake-case visit method names", () => {
    expect(bareCandidates("visit_Arel_Nodes_SelectStatement")).toEqual([
      "visitArelNodesSelectStatement",
    ]);
    expect(bareCandidates("visit__no_edges")).toEqual(["visitNoEdges"]);
  });
});

describe("rubyMethodToTs private helpers", () => {
  it("offers the _-prefixed spelling last for every candidate", () => {
    // trails prefixes a private helper with `_` to keep it off the public
    // surface, so `ActionController::Parameters#convert_value_to_parameters`
    // (actionpack/lib/action_controller/metal/strong_parameters.rb:1157)
    // legitimately ports as `_convertValueToParameters`.
    expect(rubyMethodToTs("convert_value_to_parameters")).toEqual([
      "convertValueToParameters",
      "_convertValueToParameters",
    ]);
    expect(rubyMethodToTs("save!")).toEqual(["saveBang", "_saveBang"]);
    expect(rubyMethodToTs("blank?")).toEqual(["isBlank", "blank", "_isBlank", "_blank"]);
  });

  it("leaves the fixed JS spellings alone", () => {
    // `constructor` / `toString` / `toJSON` / `toSql` / `negate` are
    // language-mandated names, never private-helper names.
    expect(rubyMethodToTs("initialize")).toEqual(["constructor"]);
    expect(rubyMethodToTs("to_s")).toEqual(["toString"]);
    expect(rubyMethodToTs("to_json")).toEqual(["toJSON"]);
    expect(rubyMethodToTs("to_sql")).toEqual(["toSql"]);
    expect(rubyMethodToTs("-@")).toEqual(["negate"]);
  });

  it("does not double an underscore a Ruby name already carries", () => {
    expect(rubyMethodToTs("_load_from")).toEqual(["_loadFrom"]);
    expect(rubyMethodToTs("_load_from=")).toEqual(["_loadFrom"]);
  });
});

describe("rubyMethodToTs predicates", () => {
  it("strips the redundant is-prefix when the Ruby name already starts with is_", () => {
    // No `isPrefixed` fallback — that would let trails authors land
    // isIsNumber and still get parity:api credit, defeating the rule.
    expect(bareCandidates("is_number?")).toEqual(["isNumber"]);
    expect(bareCandidates("is_integer?")).toEqual(["isInteger"]);
    expect(bareCandidates("is_hexadecimal_literal?")).toEqual(["isHexadecimalLiteral"]);
  });

  it("keeps a private predicate's leading underscore in front of the is", () => {
    expect(rubyMethodToTs("_include_layout?")).toContain("_isIncludeLayout");
  });

  it("keeps prepending is for predicates that don't already start with one of the allowlisted prefixes", () => {
    expect(bareCandidates("number?")).toEqual(["isNumber", "number"]);
    expect(bareCandidates("blank?")).toEqual(["isBlank", "blank"]);
    expect(bareCandidates("present?")).toEqual(["isPresent", "present"]);
  });

  it("does NOT treat names that merely camelize to start with 'is' as the is_*? family", () => {
    // The is_*? guard tests the Ruby BASE NAME, not the camel form.
    // `isolation_level?` camelizes to `isolationLevel` (starts with
    // 'is'), but the Ruby base doesn't start with `is_` — keep both
    // candidates so trails methods named either way still match.
    expect(bareCandidates("isolation_level?")).toEqual(["isIsolationLevel", "isolationLevel"]);
    expect(bareCandidates("island?")).toEqual(["isIsland", "island"]);
  });

  it("keeps the existing has/supports/can/etc allowlist behavior intact (camel preferred, isPrefixed available as fallback)", () => {
    // Only the `is_*?` family loses the isPrefixed fallback. Other
    // Ruby predicate prefixes keep both candidates because trails
    // sometimes needs the disambiguating alias — Reflection exposes
    // `isHasOne()` alongside the `Model.hasOne` association
    // declaration, for example.
    expect(bareCandidates("has_attribute?")).toEqual(["hasAttribute", "isHasAttribute"]);
    expect(bareCandidates("supports_savepoints?")).toEqual([
      "supportsSavepoints",
      "isSupportsSavepoints",
    ]);
    expect(bareCandidates("can_load?")).toEqual(["canLoad", "isCanLoad"]);
    expect(bareCandidates("should_retry?")).toEqual(["shouldRetry", "isShouldRetry"]);
  });

  it("offers the native JS containment spelling for include?/member?/exclude?", () => {
    // A faithful `.includes()` port has neither camel candidate, so without
    // the third candidate every such port needs a bespoke ratchet exclude.
    expect(bareCandidates("include?")).toEqual(["isInclude", "include", "includes"]);
    expect(bareCandidates("member?")).toEqual(["isMember", "member", "includes"]);
    expect(bareCandidates("exclude?")).toEqual(["isExclude", "exclude", "excludes"]);
  });

  it("offers the quoted literal first when the Ruby file also defines the bare name", () => {
    // `Logger#debug?` (broadcast_logger.rb:167) sits next to `Logger#debug`,
    // so the camel candidate `debug` names the LOGGING method — the pairing
    // that reported BroadcastLogger's predicate bodies as call mismatches.
    // trails spells the predicate `get "debug?"`, which is what should win.
    expect(bareCandidates("debug?", new Set(["debug"]))).toEqual(["debug?", "isDebug", "debug"]);
    // No bare sibling — the candidate list is untouched.
    expect(bareCandidates("debug?", new Set())).toEqual(["isDebug", "debug"]);
  });

  it("offers the has* spelling only for predicates Rails aliases to a has_*? method", () => {
    // `alias value? has_value?` (strong_parameters.rb:1001), `alias :key? :has_key?`
    // (request/session.rb:138).
    expect(bareCandidates("value?")).toEqual(["isValue", "value", "hasValue"]);
    expect(bareCandidates("key?")).toEqual(["isKey", "key", "hasKey"]);
    // `class_attribute :encrypted_attributes` generates a public
    // `encrypted_attributes?`; a blanket has* would name the private
    // `has_encrypted_attributes?` (encryptable_record.rb:204).
    expect(bareCandidates("encrypted_attributes?")).not.toContain("hasEncryptedAttributes");
    expect(bareCandidates("blank?")).not.toContain("hasBlank");
  });

  it("appends has* for plural-noun predicates", () => {
    expect(bareCandidates("active_connections?")).toEqual([
      "isActiveConnections",
      "activeConnections",
      "hasActiveConnections",
    ]);
    expect(bareCandidates("prepared_statements?")).toEqual([
      "isPreparedStatements",
      "preparedStatements",
      "hasPreparedStatements",
    ]);
    expect(bareCandidates("primary_class?")).not.toContain("hasPrimaryClass");
  });

  it("never offers a Q-suffixed candidate for a predicate", () => {
    for (const name of [
      "active_connections?",
      "primary_class?",
      "is_number?",
      "has_attribute?",
      "include?",
      "debug?",
    ]) {
      const candidates = [
        ...(rubyMethodToTs(name) ?? []),
        ...(rubyMethodToTs(name, new Set([name.slice(0, -1)])) ?? []),
      ];
      expect(candidates.filter((c) => c.endsWith("Q"))).toEqual([]);
    }
  });

  it("keeps the containment spelling last so existing isInclude ports still match first", () => {
    // CollectionAssociation#isInclude and Clusivity#isInclude are live ports;
    // widening the candidate list must never displace them.
    expect(rubyMethodToTs("include?")?.[0]).toBe("isInclude");
  });
});

describe("rubyFileToTs", () => {
  it("snake-case → kebab-case .ts", () => {
    expect(rubyFileToTs("validations/numericality.rb")).toBe("validations/numericality.ts");
    expect(rubyFileToTs("connection_adapters/postgresql_adapter.rb")).toBe(
      "connection-adapters/postgresql-adapter.ts",
    );
  });

  it("flattens a nested rails/commands/<dir>/<dir>_command.rb onto commands/<dir>.ts", () => {
    expect(rubyFileToTs("commands/routes/routes_command.rb", "trailties")).toBe(
      "commands/routes.ts",
    );
    expect(rubyFileToTs("commands/unused_routes/unused_routes_command.rb", "trailties")).toBe(
      "commands/unused-routes.ts",
    );
  });

  it("leaves a commands/ path that is not the nested-and-suffixed shape alone", () => {
    expect(rubyFileToTs("commands/rake/rake_command.rb", "trailties")).toBe("commands/rake.ts");
    // Directory and stem disagree, so the flattening rule does not fire.
    expect(rubyFileToTs("commands/db/dbconsole_command.rb", "trailties")).toBe(
      "commands/db/dbconsole-command.ts",
    );
    expect(rubyFileToTs("commands/helper.rb", "trailties")).toBe("commands/helper.ts");
  });

  it("aliases `railtie` basename → `trailtie` across all framework source roots", () => {
    // The path-segment alias table applies globally — no per-package
    // override needed. Any framework's `railtie.rb` maps to `trailtie.ts`.
    expect(rubyFileToTs("railtie.rb", "activerecord")).toBe("trailtie.ts");
    expect(rubyFileToTs("railtie.rb", "actioncontroller")).toBe("trailtie.ts");
    expect(rubyFileToTs("railtie.rb", "trailties")).toBe("trailtie.ts");
  });

  it("maps a framework's railtie, recorded under trailties, onto its trailties file", () => {
    expect(rubyFileToTs("active_support/i18n_railtie.rb", "trailties")).toBe("trailties/i18n.ts");
    expect(rubyFileToTs("active_support/railtie.rb", "trailties")).toBe(
      "trailties/active-support.ts",
    );
    expect(rubyFileToTs("global_id/railtie.rb", "trailties")).toBe("trailties/global-id.ts");
    expect(rubyFileToTs("test_unit/railtie.rb", "trailties")).toBe("test-unit/trailtie.ts");
  });

  it("aliases `railties` directory segment → `trailties` across all framework source roots", () => {
    expect(rubyFileToTs("railties/helpers.rb", "actioncontroller")).toBe("trailties/helpers.ts");
    expect(rubyFileToTs("railties/asset_paths.rb", "actioncontroller")).toBe(
      "trailties/asset-paths.ts",
    );
    expect(rubyFileToTs("railties/routes_helpers.rb", "abstractcontroller")).toBe(
      "trailties/routes-helpers.ts",
    );
    // The alias is global, not per-package — any framework's railties/
    // subdir maps to trailties/ uniformly.
    expect(rubyFileToTs("railties/some_file.rb", "actiondispatch")).toBe("trailties/some-file.ts");
  });

  it("prefers an explicit per-package override over the kebab-case rule", () => {
    // Rails splits the Inflector across inflector/methods.rb and the String
    // delegators; trails ports both onto the one inflector.ts.
    expect(rubyFileToTs("inflector/methods.rb", "activesupport")).toBe("inflector.ts");
    expect(rubyFileToTs("core_ext/string/inflections.rb", "activesupport")).toBe("inflector.ts");
  });

  it("scopes overrides to their package", () => {
    expect(rubyFileToTs("inflector/methods.rb", "activerecord")).toBe("inflector/methods.ts");
    expect(rubyFileToTs("inflector/methods.rb")).toBe("inflector/methods.ts");
  });
});

describe("RUBY_FILE_TS_OVERRIDES", () => {
  it("keys every entry as <package>:<ruby path> and maps to a .ts file", () => {
    for (const [key, value] of Object.entries(RUBY_FILE_TS_OVERRIDES)) {
      expect(key).toMatch(/^[a-z0-9-]+:.+\.rb$/);
      expect(value).toMatch(/\.ts$/);
    }
  });

  it("reports override membership only for the owning package", () => {
    expect(hasRubyFileTsOverride("inflector/methods.rb", "activesupport")).toBe(true);
    expect(hasRubyFileTsOverride("inflector/methods.rb", "activerecord")).toBe(false);
    expect(hasRubyFileTsOverride("inflector/methods.rb")).toBe(false);
    expect(hasRubyFileTsOverride("inflector/inflections.rb", "activesupport")).toBe(false);
  });

  it("returns the mapped TS file, or undefined when unmapped", () => {
    expect(rubyFileTsOverride("inflector/methods.rb", "activesupport")).toBe("inflector.ts");
    expect(rubyFileTsOverride("inflector/inflections.rb", "activesupport")).toBeUndefined();
  });

  it("pins the Integer core_ext bucket to the package barrel", () => {
    expect(rubyFileTsOverride("core_ext/integer/inflections.rb", "activesupport")).toBe("index.ts");
  });

  it("maps i18n's umbrella and interpolate files into packages/i18n/src", () => {
    // `lib/i18n.rb` is scanned one level above libPath, so the default rule
    // would place it at `../i18n.ts`, outside src. `interpolate/ruby.rb`
    // reopens `module I18n` — whose bucket `backend/cache.rb` owns — so
    // without an override its methods are measured against an unported file.
    expect(rubyFileToTs("../i18n.rb", "i18n")).toBe("i18n.ts");
    expect(rubyFileToTs("interpolate/ruby.rb", "i18n")).toBe("interpolate/ruby.ts");
  });

  it("maps the activesupport calculations.rb reopenings onto their receiver's file", () => {
    // `Time`, `Date` and `DateTime` are each first reopened elsewhere
    // (object/blank.rb:186, date/acts_like.rb:5, date_time/acts_like.rb:6), so
    // without these the 129 methods the calculations.rb files add are measured
    // against files that define none of them. `Date` is its own receiver: its
    // calculations widen through `in_time_zone` (date/calculations.rb:55-87)
    // rather than operating on an instant. `DateTime` is its own receiver too:
    // its calculations answer a civil date at an offset rather than an instant.
    // `Time`'s reopening is ported onto trails' `Time` itself. All three files
    // sit at the Rails path the default rule already produces; the entries are
    // what split the buckets off `object/blank.rb`, `date/acts_like.rb` and
    // `date_time/acts_like.rb`, those three classes' first reopenings.
    expect(rubyFileToTs("core_ext/time/calculations.rb", "activesupport")).toBe(
      "core-ext/time/calculations.ts",
    );
    expect(rubyFileToTs("core_ext/date/calculations.rb", "activesupport")).toBe(
      "core-ext/date/calculations.ts",
    );
    expect(rubyFileToTs("core_ext/date_time/calculations.rb", "activesupport")).toBe(
      "core-ext/date-time/calculations.ts",
    );
    expect(rubyFileToTs("core_ext/date_time/conversions.rb", "activesupport")).toBe(
      "core-ext/date-time/conversions.ts",
    );
  });

  it("gives core_ext/object/json.rb its own bucket", () => {
    // `Object`, `Time`, `Hash` and the rest are each first opened by another
    // core_ext file, so without the entry their `as_json` buckets there —
    // `Object#as_json` under `object/acts_like.rb`, whose expected TS file does
    // not exist, so the misplaced-file cluster landed it on the `index.ts`
    // barrel and paired it with `TimeWithZone#asJson`.
    expect(hasRubyFileTsOverride("core_ext/object/json.rb", "activesupport")).toBe(true);
    expect(rubyFileToTs("core_ext/object/json.rb", "activesupport")).toBe(
      "core-ext/object/json.ts",
    );
  });

  it("leaves date/acts_like.rb on the default kebab-case rule", () => {
    expect(hasRubyFileTsOverride("core_ext/date/acts_like.rb", "activesupport")).toBe(false);
  });

  it("buckets core_ext/date_time/acts_like.rb onto the Compatibility module", () => {
    // It is DateTime's FIRST reopening, so
    // `utc_to_local_returns_utc_offset_times` — mixed in from
    // `date_and_time/compatibility.rb` — is stamped with a file that does not
    // define it. trails carries it on the one Compatibility module.
    expect(hasRubyFileTsOverride("core_ext/date_time/acts_like.rb", "activesupport")).toBe(true);
    expect(rubyFileToTs("core_ext/date_time/acts_like.rb", "activesupport")).toBe(
      "core-ext/date-and-time/compatibility.ts",
    );
  });
});

describe("SKIP_GROUPS", () => {
  it("has no duplicate names across groups", () => {
    const all = SKIP_GROUPS.flatMap((g) => g.names);
    expect(all.length).toBe(new Set(all).size);
  });

  it("requires a non-empty reason for every group", () => {
    for (const g of SKIP_GROUPS) {
      expect(g.reason.trim().length).toBeGreaterThan(0);
      expect(g.names.length).toBeGreaterThan(0);
    }
  });

  it("makes rubyMethodToTs skip every grouped name", () => {
    for (const name of SKIP) {
      expect(rubyMethodToTs(name)).toBeNull();
    }
  });
});

describe("RUBY_ONLY_CLASSES", () => {
  it("requires a fully-qualified name and a non-empty reason per entry", () => {
    for (const c of RUBY_ONLY_CLASSES) {
      expect(c.fqn).toContain("::");
      expect(c.reason.trim().length).toBeGreaterThan(0);
    }
  });

  it("recognises only the listed classes", () => {
    for (const c of RUBY_ONLY_CLASSES) expect(isRubyOnlyClass(c.fqn)).toBe(true);
    expect(isRubyOnlyClass("I18n::Backend::KeyValue")).toBe(false);
  });
});

describe("INHERITANCE_SKIP_CLASSES", () => {
  it("requires a fully-qualified name and a non-empty reason per entry", () => {
    for (const c of INHERITANCE_SKIP_CLASSES) {
      expect(c.fqn).toMatch(/^[A-Z]\w*(::[A-Z]\w*)*$/);
      expect(c.reason.trim().length).toBeGreaterThan(0);
    }
  });

  it("recognises only the listed classes and never a RUBY_ONLY_CLASSES entry", () => {
    for (const c of INHERITANCE_SKIP_CLASSES) {
      expect(isInheritanceSkipClass(c.fqn)).toBe(true);
      expect(isRubyOnlyClass(c.fqn)).toBe(false);
    }
    expect(isInheritanceSkipClass("ActionView::DependencyTracker::ERBTracker")).toBe(false);
  });
});

describe("SCOPED_SKIP_GROUPS", () => {
  it("requires a non-empty reason, name, and file scope per group", () => {
    for (const g of SCOPED_SKIP_GROUPS) {
      expect(g.reason.trim().length).toBeGreaterThan(0);
      expect(g.names.length).toBeGreaterThan(0);
      expect(g.rubyFiles.length).toBeGreaterThan(0);
    }
  });

  it("never overlaps the global SKIP set (scoped names stay file-local)", () => {
    for (const g of SCOPED_SKIP_GROUPS.filter((g) => g.tsMirrorName === undefined)) {
      for (const name of g.names) expect(SKIP.has(name)).toBe(false);
    }
  });

  it("skips each name only in its scoped Ruby files, never globally", () => {
    for (const g of SCOPED_SKIP_GROUPS) {
      for (const name of g.names) {
        for (const file of g.rubyFiles) expect(isScopedSkip(name, file)).toBe(true);
        expect(isScopedSkip(name, "some/other/unrelated.rb")).toBe(false);
      }
    }
  });

  it("cites only trails paths that exist (a reason naming a moved file is stale)", async () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    for (const g of SCOPED_SKIP_GROUPS) {
      for (const cited of g.reason.match(/packages\/[a-z-]+\/src\/[A-Za-z0-9/_.-]+\.ts/g) ?? []) {
        await expect(
          access(join(root, cited)),
          `${cited} (${g.rubyFiles[0]})`,
        ).resolves.toBeUndefined();
      }
    }
  });

  it("names the faithful TS spelling only where the scoped skip declares one", () => {
    expect(scopedSkipMirrorName("initialize", "messages/message_verifier.rb")).toBeNull();
    expect(
      scopedSkipMirrorName("lookup_cast_type", "connection_adapters/postgresql/quoting.rb"),
    ).toBeNull();
  });

  it("scores then by name and skips it only in relation.rb", () => {
    expect(rubyMethodToTs("then")).toEqual(["then", "_then"]);
    expect(isScopedSkip("then", "relation.rb")).toBe(true);
    expect(isScopedSkip("then", "nodes/case.rb")).toBe(false);
    expect(isScopedSkip("then", "future_result.rb")).toBe(false);
    expect(rubyMethodToTs("to_ary")).toEqual(["toAry", "_toAry"]);
    expect(isScopedSkip("to_ary", "core.rb")).toBe(true);
    expect(isScopedSkip("to_ary", "result.rb")).toBe(false);
  });

  it("names every spelling of a port spread over several TS declarations", () => {
    expect(
      scopedSkipMirrorName("attr_internal_naming_format", "core_ext/module/attr_internal.rb"),
    ).toEqual(["getAttrInternalNamingFormat", "setAttrInternalNamingFormat"]);
    expect(
      scopedSkipMirrorName("attr_internal_define", "core_ext/module/attr_internal.rb"),
    ).toBeNull();
    expect(isScopedSkip("attr_internal_define", "core_ext/module/attr_internal.rb")).toBe(true);
  });

  describe("scopedSkipMirrorCandidates", () => {
    const names = ["getAttrInternalNamingFormat", "setAttrInternalNamingFormat"];

    it("credits a multi-name port only when every spelling is declared", () => {
      expect(scopedSkipMirrorCandidates(names, new Set(names))).toEqual(names);
    });

    it("reports the undeclared spelling when the names only partially match", () => {
      const candidates = scopedSkipMirrorCandidates(
        names,
        new Set(["setAttrInternalNamingFormat"]),
      );
      expect(candidates).toEqual(["getAttrInternalNamingFormat"]);
    });
  });

  it("does not scope-skip `-@` (Deduplicable#-@ is ported as `negate`)", () => {
    expect(isScopedSkip("-@", "connection_adapters/deduplicable.rb")).toBe(false);
    expect(isScopedSkip("-@", "duration.rb")).toBe(false);
  });

  it("maps Ruby `-@` to `negate` globally", () => {
    expect(rubyMethodToTs("-@")).toEqual(["negate"]);
  });
});

describe("ARITY_OVERRIDE_GROUPS", () => {
  it("has no duplicate names across groups", () => {
    const all = ARITY_OVERRIDE_GROUPS.flatMap((g) => g.names);
    expect(all.length).toBe(new Set(all).size);
  });

  it("requires a non-empty reason, name, and file scope per group", () => {
    for (const g of ARITY_OVERRIDE_GROUPS) {
      expect(g.reason.trim().length).toBeGreaterThan(0);
      expect(g.names.length).toBeGreaterThan(0);
      expect(g.rubyFiles.length).toBeGreaterThan(0);
    }
  });

  it("suppresses each name only in its scoped Ruby files, never globally", () => {
    for (const g of ARITY_OVERRIDE_GROUPS) {
      for (const name of g.names) {
        for (const file of g.rubyFiles) expect(isArityOverridden(name, file)).toBe(true);
        // A name scoped to specific files is NOT overridden in an unrelated file.
        expect(isArityOverridden(name, "some/other/unrelated.rb")).toBe(false);
      }
    }
  });
});

describe("ALREADY_PREDICATE_PREFIXES", () => {
  it("drives the matcher: every prefix keeps the camel form + is* fallback", () => {
    for (const prefix of ALREADY_PREDICATE_PREFIXES) {
      // `<prefix>_thing?` → [camel, isPrefixed], camel first.
      const camel = snakeToCamel(`${prefix}_thing`);
      const isPrefixed = "is" + camel.replace(/^./, (c) => c.toUpperCase());
      expect(bareCandidates(`${prefix}_thing?`)).toEqual([camel, isPrefixed]);
    }
  });

  it("is enumerated in full by the generated doc (not a hand-picked subset)", () => {
    const md = explainConventions();
    for (const prefix of ALREADY_PREDICATE_PREFIXES) {
      expect(md).toContain(`\`${prefix}_*?\``);
    }
  });
});

describe("explainConventions", () => {
  it("renders worked examples from the live rules and lists every skip reason", () => {
    const md = explainConventions();
    expect(md).toContain("`valid?` → `isValid` or `valid`");
    expect(md).toContain("`save!` → `saveBang`");
    // setter renders as a bare symbol name, never `tableName()`
    expect(md).toContain("`table_name=` → `tableName`");
    expect(md).not.toContain("`tableName()`");
    for (const g of SKIP_GROUPS) {
      expect(md).toContain(g.reason);
    }
    for (const g of ARITY_OVERRIDE_GROUPS) {
      expect(md).toContain(g.reason);
    }
    for (const g of SCOPED_SKIP_GROUPS) {
      expect(md).toContain(g.reason);
    }
  });
});
