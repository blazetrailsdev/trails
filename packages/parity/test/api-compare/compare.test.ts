import { describe, it, expect } from "vitest";
import {
  augmentsForeignClass,
  importsForeignClass,
  ownerLacksPort,
  ownerRecordsNothing,
  skeletonIsAnotherOwners,
  skeletonsOfOwner,
  skeletonsByOwner,
  recordSkeletonBody,
  type SkeletonBodies,
  nameMatches,
  superclassesMatch,
  primaryClassesPerFile,
  collectRubyEntities,
  resolveTsClassForRuby,
  methodInMode,
  tsShouldIncludeInIndex,
  flattenIncludedMethodInfos,
  bodyInDefiningFile,
  crossFileCredit,
  includeCreditPairsAnOverride,
  mixinMethodCreditedToOwnFile,
  underscoredHostHomonym,
  moduleInitializeCandidates,
  reopeningMethodCreditedToOwnFile,
  resolveModuleName,
  buildModuleIncluderFqns,
  betterClaim,
  TsMemberClaims,
  isGeneratedEntry,
  type TsMemberClaim,
  dedupeRubyMethodInto,
  rubyLevelKey,
  tsDeclaresOnLevel,
  tsOwnerOnBothSeats,
  includerAdmitsOnLevel,
  rubyBodyKey,
  type SeenRubyMethod,
  NAME_COLLISION_CLUSTERS,
  selectMisplacedFile,
  rubyFileHasTsCounterpart,
  MISPLACED_MIN_HITS,
  blazetrailsDepKeys,
  buildEntitiesByName,
  resolveEntityByDeclaringFile,
  missingSelfPredicates,
  significantMissingCalls,
  suppressedCallClaims,
  invokeForms,
  invokedNames,
  narrowPredicateCandidates,
  ambiguousTsNames,
  reorderedCalls,
  ORDER_PREFIX,
  resolvePortedWithArgsSigs,
  newTsPortedWithArgsMaps,
  recordTsPortedWithArgs,
  optionKeyPair,
  jsEnumerableAliases,
  JS_ENUMERABLE_ALIASES,
  NEGATED_ALIASES,
  partitionNegatedCalls,
  SIGNIFICANT_CALLS,
  significantCallsForReceivers,
  dropWeakCalls,
  NO_JS_CALL_FORM,
  isDelegatingWrapper,
  effectiveTsCalls,
  reachedSameFileMethods,
  SAME_FILE_CLOSURE_DEPTH,
  callTagKey,
  splitOverriddenFileBuckets,
  resolveTsOwner,
  declFileFor,
  ownerCallArgSites,
  ambiguousTsOwner,
  ownersWithBodies,
  ambiguousRubyOwner,
  countsAsRubyOwner,
  rubyOwnerSeat,
  tsMemberStatesSeat,
  recordTsSeatOwners,
  rubyModuleInstanceNamesByTsFile,
  tsOwnerSeat,
  crossPackageIncludedMethodNames,
  predicatePairedWithBareTwin,
  predicateKindMismatch,
  rubyDefinitionBreakdown,
  writerPairedWithReader,
  staleCallTags,
  seedComparedTagKey,
  applyCallTags,
  suppressTaggedCalls,
  tagsForOwner,
  recordTaggedCalls,
  memberNamesOf,
  declarationOnlyInFile,
  misplacedClusterVerdict,
  rubyMethodToTsForFqn,
  copyHookClaimed,
  rubyCallToTsForReceivers,
  unreachableSingletonCallsDropped,
} from "../../lib/api-compare/compare.js";
import { matchOptionKeysAgainst } from "../../lib/api-compare/options-keys.js";
import {
  COPY_HOOKS,
  PROTOCOL_DEFINITION_ENROLLED_PACKAGES,
  SCOPED_SKIP_GROUPS,
  SKIP,
  rubyMethodToTs,
} from "@blazetrails/parity/conventions";
import type {
  ApiManifest,
  ClassInfo,
  MethodInfo,
  PackageInfo,
  ParamInfo,
} from "@blazetrails/parity/types";

function cls(file: string, name: string, superclass?: string): ClassInfo {
  return {
    file,
    name,
    superclass,
    includes: [],
    extends: [],
    instanceMethods: [],
    classMethods: [],
  };
}

function method(name: string): MethodInfo {
  return { name, visibility: "public", params: [] };
}

function makeManifest(
  packages: Record<
    string,
    { classes?: Record<string, ClassInfo>; modules?: Record<string, ClassInfo> }
  >,
): ApiManifest {
  const result: ApiManifest = { source: "typescript", generatedAt: "", packages: {} };
  for (const [pkg, p] of Object.entries(packages)) {
    result.packages[pkg] = { classes: p.classes ?? {}, modules: p.modules ?? {} };
  }
  return result;
}

describe("resolvePortedWithArgsSigs", () => {
  const sig = (n: number): ParamInfo[] =>
    Array.from({ length: n }, (_, i) => ({ name: `a${i}`, kind: "required" }));
  const byFileName = new Map([
    ["arel/nodes.ts", new Map([["first", [sig(0)]]])],
    ["relation.ts", new Map([["first", [sig(1)]]])],
  ]);
  const byNameInPkg = new Map([["first", [sig(0), sig(1)]]]);

  it("prefers the same file's signatures over the package pool", () => {
    expect(resolvePortedWithArgsSigs(byFileName, byNameInPkg, "arel/nodes.ts", "first")).toEqual([
      sig(0),
    ]);
  });

  it("falls back to the package pool when the file does not define the name", () => {
    expect(resolvePortedWithArgsSigs(byFileName, byNameInPkg, "other.ts", "first")).toEqual([
      sig(0),
      sig(1),
    ]);
  });

  it("returns nothing for a name absent from the package (dep-only methods)", () => {
    expect(resolvePortedWithArgsSigs(byFileName, byNameInPkg, "relation.ts", "presence")).toEqual(
      [],
    );
  });

  it("drops a set accessor's signature, so a get/set pair reads as a zero-arg reader", () => {
    const writerSig = sig(1);
    const pairByFileName = new Map([
      ["relation.ts", new Map([["whereClause", [sig(0), writerSig]]])],
    ]);
    const pairByNameInPkg = new Map([["whereClause", [sig(0), writerSig]]]);
    const writerSigs = new Set<readonly ParamInfo[]>([writerSig]);
    expect(
      resolvePortedWithArgsSigs(
        pairByFileName,
        pairByNameInPkg,
        "relation.ts",
        "whereClause",
        writerSigs,
      ),
    ).toEqual([sig(0)]);
    expect(
      resolvePortedWithArgsSigs(
        pairByFileName,
        pairByNameInPkg,
        "other.ts",
        "whereClause",
        writerSigs,
      ),
    ).toEqual([sig(0)]);
  });
});

it("tells the owner of a shared name that lacks it from the one that has it", () => {
  const cls = (name: string, names: string[], more: Partial<ClassInfo> = {}): ClassInfo => ({
    ...{ name, includes: [], extends: [], classMethods: [], ...more },
    instanceMethods: names.map((n) => ({ name: n }) as MethodInfo),
  });
  const Callback = cls("Callback", ["compile"]);
  const entities = [cls("Before", ["apply"]), Callback, cls("Sub", [], { superclass: "Before" })];
  const lacks = (
    owner: string,
    more: ClassInfo[] = [],
    names = ["apply"],
    fns: MethodInfo[] = [],
  ) => {
    const all = [...entities, ...more];
    const resolve = (name: string) => all.filter((e) => e.name === name);
    return ownerLacksPort(owner, "instance", names, all, fns, resolve);
  };
  expect(lacks("Callbacks::Callback")).toBe(true);
  expect(lacks("Callbacks::Before")).toBe(false);
  expect(lacks("Callbacks::Sub")).toBe(false);
  expect(lacks("Callbacks::NoSuchClass")).toBe(false);
  expect(lacks("Far", [cls("Far", [], { superclass: "Elsewhere" })])).toBe(false);
  expect(lacks("Far", [cls("Far", [], { extends: ["Elsewhere"] })])).toBe(false);
  expect(lacks("Far", [cls("Far", [], { includes: ["Shape"] })])).toBe(true);
  expect(lacks("Callback", [cls("Callback", ["apply"], { isInterface: true })])).toBe(false);
  expect(lacks("Callback", [cls("host", ["apply"], { synthesizedMixin: true })])).toBe(false);
  expect(lacks("Callback", [], ["constructor"])).toBe(false);
  expect(lacks("Callback", [], ["apply"], Callback.instanceMethods)).toBe(true);
  expect(lacks("Callback", [], ["apply"], entities[0].instanceMethods)).toBe(false);
  const onClass = cls("Seat", [], { classMethods: entities[0].instanceMethods });
  expect(ownerLacksPort("Seat", "class", ["apply"], [onClass])).toBe(false);
  expect(ownerLacksPort("Seat", "instance", ["apply"], [onClass])).toBe(true);
});

it("follows an owner's ancestors in other files and packages", () => {
  const apply = [{ name: "apply" } as MethodInfo];
  const cls = (name: string, file: string, more: Partial<ClassInfo> = {}): ClassInfo => ({
    ...{ name, file, includes: [], extends: [], classMethods: [], instanceMethods: [], ...more },
  });
  const files: Record<string, ClassInfo> = {
    "base.ts": cls("Base", "base.ts", { superclass: "Root", superclassFile: "pkg:dep:root.ts" }),
    "pkg:dep:root.ts": cls("Root", "root.ts"),
    "full.ts": cls("Full", "full.ts", { instanceMethods: apply }),
    "mixin.ts": cls("Mixin", "mixin.ts", { isInterface: true }),
    "class-methods.ts": cls("ClassMethods", "class-methods.ts", { classMethods: apply }),
  };
  const resolve = (_: string, child: ClassInfo, declFile = "") => {
    expect(["owner.ts", "base.ts"]).toContain(child.file);
    return Object.hasOwn(files, declFile) ? [files[declFile]] : [];
  };
  const lacks = (more: Partial<ClassInfo>) =>
    ownerLacksPort(
      "M::Owner",
      "instance",
      ["apply"],
      [cls("Owner", "owner.ts", more)],
      [],
      resolve,
    );
  const mixing = (name: string, file: string) => ({
    extends: [name],
    extendsFiles: { [name]: file },
  });
  expect(lacks({ superclass: "Base", superclassFile: "base.ts" })).toBe(true);
  expect(lacks({ superclass: "M.Base", superclassFile: "base.ts" })).toBe(true);
  expect(lacks({ superclass: "Full", superclassFile: "full.ts" })).toBe(false);
  expect(lacks({ superclass: "Gone", superclassFile: "gone.ts" })).toBe(false);
  expect(lacks(mixing("Mixin", "mixin.ts"))).toBe(true);
  expect(lacks(mixing("ClassMethods", "class-methods.ts"))).toBe(false);
  expect(lacks(mixing("Gone", "external:"))).toBe(false);
  const both = { superclass: "Base", superclassFile: "base.ts", ...mixing("Full", "full.ts") };
  expect(lacks(both)).toBe(false);
});

describe("missingSelfPredicates", () => {
  const isDefined = (rc: string) => rc === "using_node?";
  const run = (
    rubyCalls: string[],
    tsCalls: string[],
    receivers?: Record<string, string[]>,
    ported = ["usingNode"],
  ) =>
    missingSelfPredicates(
      "node_version",
      rubyCalls,
      new Set(tsCalls),
      receivers,
      isDefined,
      (c) => ported.includes(c),
      (rc) => rubyMethodToTs(rc),
    );
  const row = ["using_node? → isUsingNode|usingNode|_isUsingNode|_usingNode"];

  it("flags a guard the TS body drops, though its port takes no arguments", () => {
    expect(run(["using_node?", "fetch"], ["fetch"])).toEqual(row);
  });

  it("credits the guard under either spelling", () => {
    expect(run(["using_node?"], ["usingNode"])).toEqual([]);
    expect(run(["using_node?"], ["isUsingNode"])).toEqual([]);
  });

  it("flags one the body calls both on itself and on a receiver", () => {
    expect(run(["using_node?"], [], { "using_node?": ["local", "self"] })).toEqual(row);
  });

  it("ignores one called only on a receiver, one no Ruby `def` spells, and one with no port", () => {
    expect(run(["using_node?"], [], { "using_node?": ["local"] })).toEqual([]);
    expect(run(["batch_id?"], [], undefined, ["batchId"])).toEqual([]);
    expect(run(["using_node?"], [], undefined, [])).toEqual([]);
  });

  it("does not read the method's own name, or the plain call's port, as the guard", () => {
    expect(
      run(["using_node?", "using_node"], ["usingNode"], undefined, ["usingNode", "isUsingNode"]),
    ).toHaveLength(1);
    expect(run(["using_node"], [])).toEqual([]);
  });
});

describe("significantMissingCalls", () => {
  // mapCall: snake → camel for the cases we test; withArgs: every ported name.
  const map = (rc: string): string[] | null => {
    const camel = rc.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()).replace(/!$/, "Bang");
    return [camel];
  };
  const sig = new Set(["run_callbacks", "save", "transaction"]);

  it("flags a significant Ruby call the TS body omits", () => {
    const missing = significantMissingCalls(
      "update",
      ["save", "assign_attributes"],
      new Set(["assignAttributes"]),
      () => true,
      map,
      sig,
    );
    expect(missing).toEqual(["save → save"]);
  });

  it("credits a Ruby call ported as the ruby-compat export it maps to", () => {
    const receivers: Record<string, string[]> = { delete: ["expr"], "include?": ["expr"] };
    const alias = (rc: string) => jsEnumerableAliases(rc, receivers[rc]);
    const withDelete = new Set(["delete", "include?", "key?"]);
    const run = (tsCalls: string[]) =>
      significantMissingCalls(
        "access_fixture",
        ["delete"],
        new Set(tsCalls),
        () => true,
        map,
        withDelete,
        alias,
      );
    expect(run(["hashDelete"])).toEqual([]);
    expect(run(["stringDelete"])).toEqual([]);
    expect(run(["hasKey"])).toEqual(["delete → delete"]);
    expect(
      significantMissingCalls(
        "x",
        ["include?", "key?"],
        new Set(["hasKey"]),
        () => true,
        map,
        withDelete,
        alias,
      ),
    ).toEqual(["include? → include?"]);
  });

  it("ignores idiom calls outside the allowlist (the noise the gate exists for)", () => {
    const missing = significantMissingCalls(
      "build",
      ["each", "map", "new", "to_s"],
      new Set(),
      () => true,
      map,
      sig,
    );
    expect(missing).toEqual([]);
  });

  it("does not flag when the TS body already makes the call", () => {
    const missing = significantMissingCalls(
      "save",
      ["run_callbacks"],
      new Set(["runCallbacks"]),
      () => true,
      map,
      sig,
    );
    expect(missing).toEqual([]);
  });

  it("does not let a sibling call claim a suppressed call's TS spelling", () => {
    const missing = significantMissingCalls(
      "generate_method",
      ["method_defined?", "include?"],
      new Set(["has"]),
      (ts) => ts === "include",
      (rc) => (rc === "method_defined?" ? ["methodDefined"] : ["include"]),
      new Set(["method_defined?", "include?"]),
    );
    expect(missing).toEqual(["include? → include"]);
  });

  it("skips zero-arg readers (callee not a ported method with args)", () => {
    const missing = significantMissingCalls(
      "save",
      ["run_callbacks"],
      new Set(),
      () => false,
      map,
      sig,
    );
    expect(missing).toEqual([]);
  });

  it("skips self/recursive calls", () => {
    const missing = significantMissingCalls("save", ["save"], new Set(), () => true, map, sig);
    expect(missing).toEqual([]);
  });

  it("flags a dropped super-chain, bypassing the ported-with-args gate", () => {
    const sigSuper = new Set(["super"]);
    // isPortedWithArgs always false: super still flags because it bypasses the gate.
    const missing = significantMissingCalls(
      "save",
      ["super"],
      new Set(),
      () => false,
      map,
      sigSuper,
    );
    expect(missing).toEqual(["super → super|save"]);
  });

  it("does not flag super when the TS body chains bare super(...)", () => {
    const sigSuper = new Set(["super"]);
    const missing = significantMissingCalls(
      "save",
      ["super"],
      new Set(["super"]),
      () => false,
      map,
      sigSuper,
    );
    expect(missing).toEqual([]);
  });

  it("does not flag super when the TS body chains super.<sameMethod>()", () => {
    // Ruby bare `super` in `save` ≡ TS `super.save()`, which the extractor
    // records as the method name "save", not "super".
    const sigSuper = new Set(["super"]);
    const missing = significantMissingCalls(
      "save",
      ["super"],
      new Set(["save"]),
      () => false,
      map,
      sigSuper,
    );
    expect(missing).toEqual([]);
  });

  it("wide significant predicate admits every call name except super", () => {
    // RFC 0047 SIGNIFICANT_CALLS shape: `{ has: k => k !== "super" }`.
    const wide = { has: (k: string) => k !== "super" };
    const missing = significantMissingCalls(
      "update",
      ["assign_attributes", "super"],
      new Set(),
      () => true,
      map,
      wide,
    );
    // assign_attributes is flagged (wide admits it though it's outside `sig`);
    // super is structurally excluded even by the wide predicate.
    expect(missing).toEqual(["assign_attributes → assignAttributes"]);
  });

  it("wide predicate suppresses calls whose faithful JS port emits no call", () => {
    // These port to non-call constructs (template literal, for-of, index,
    // property access, truthiness), so no alias can ever match — suppressing
    // them keeps the ratchet from baselining them forever.
    for (const call of NO_JS_CALL_FORM) {
      expect(SIGNIFICANT_CALLS.has(call)).toBe(false);
    }
    expect(SIGNIFICANT_CALLS.has("super")).toBe(false);
    // Every Ruby `synchronize` is a mutex acquisition, and JS has no mutex: the
    // faithful port runs the guarded body with no callee, so no TS body could
    // ever satisfy the call.
    expect(SIGNIFICANT_CALLS.has("synchronize")).toBe(false);
    // RFC 0149: an option hash is bare-keyed, so `symbolize_keys` is omitted.
    expect(SIGNIFICANT_CALLS.has("symbolize_keys")).toBe(false);
    expect(SIGNIFICANT_CALLS.has("symbolize_keys!")).toBe(false);
    // Names with a real JS call form must stay significant — suppressing them
    // would hide a genuinely dropped call. `size`/`empty?`/`first`/`last` look
    // like plain Array/property idioms but on a Relation receiver are real
    // query-triggering methods (count/exists?/performFirst/performLast), so the
    // gate must keep watching them.
    for (const call of [
      "delete",
      "merge",
      "fetch",
      "assign_attributes",
      "size",
      "empty?",
      "first",
      "last",
    ]) {
      expect(SIGNIFICANT_CALLS.has(call)).toBe(true);
    }
  });

  it("drops nil?, which ports as `x == null` on a receiver that may be nil and so emits no callee", () => {
    expect(SIGNIFICANT_CALLS.has("nil?")).toBe(false);
    expect(
      significantMissingCalls("translate", ["nil?", "lookup"], new Set(["lookup"]), () => true),
    ).toEqual([]);
  });

  it("significantCallsForReceivers drops a positional-array name only when EVERY site of THIS row proved array", () => {
    const sig = significantCallsForReceivers({ first: ["array"], last: ["array", "expr"] });
    // Every site proven array: dropped.
    expect(sig.has("first")).toBe(false);
    // One unproven site alongside a proven one: still flags — the row might
    // be a real Relation query trigger at that site.
    expect(sig.has("last")).toBe(true);
  });

  it("significantCallsForReceivers credits empty?/size on a proven string or hash, never first/last", () => {
    const sig = significantCallsForReceivers({
      "empty?": ["string"],
      size: ["hash", "array"],
      first: ["string"],
    });
    expect(sig.has("empty?")).toBe(false);
    expect(sig.has("size")).toBe(false);
    expect(sig.has("first")).toBe(true);
    const local = significantCallsForReceivers({ "empty?": ["string", "local"] });
    expect(local.has("empty?")).toBe(true);
  });

  it("significantCallsForReceivers credits empty?/except on an unproven receiver the TS checker typed", () => {
    const receivers = { "empty?": ["ivar"], except: ["expr"], size: ["self"] };
    const typed = new Set(["length@typed", "except@typed"]);
    const sig = significantCallsForReceivers(receivers, undefined, typed);
    expect(sig.has("empty?")).toBe(false);
    expect(sig.has("except")).toBe(false);
    expect(sig.has("size")).toBe(true);
    expect(significantCallsForReceivers(receivers).has("empty?")).toBe(true);
  });

  it("significantCallsForReceivers credits first/last/take/drop/values_at/transform_values the TS checker typed", () => {
    const receivers = {
      first: ["ivar"],
      last: ["expr"],
      take: ["local"],
      drop: ["self"],
      values_at: ["expr"],
      transform_values: ["ivar"],
    };
    const typed = new Set([
      "first@typed",
      "last@typed",
      "take@typed",
      "drop@typed",
      "values_at@typed",
      "transform_values@typed",
    ]);
    const sig = significantCallsForReceivers(receivers, undefined, typed);
    expect(sig.has("first")).toBe(false);
    expect(sig.has("last")).toBe(false);
    expect(sig.has("take")).toBe(false);
    expect(sig.has("drop")).toBe(true);
    expect(sig.has("values_at")).toBe(false);
    expect(sig.has("transform_values")).toBe(false);
    expect(significantCallsForReceivers(receivers).has("first")).toBe(true);
  });

  it("significantCallsForReceivers credits count/compact/merge/merge! the TS checker typed", () => {
    const receivers = { count: ["expr"], compact: ["ivar"], merge: ["const"], "merge!": ["expr"] };
    const typed = new Set(["count@typed", "compact@typed", "merge@typed", "merge!@typed"]);
    const sig = significantCallsForReceivers(receivers, undefined, typed);
    expect(["count", "compact", "merge", "merge!"].filter((c) => sig.has(c))).toEqual([]);
    expect(significantCallsForReceivers(receivers).has("count")).toBe(true);
  });

  it("significantCallsForReceivers credits a fetch the TS checker typed", () => {
    const receivers = { fetch: ["ivar"] };
    const sig = significantCallsForReceivers(receivers, undefined, new Set(["fetch@typed"]));
    expect(sig.has("fetch")).toBe(false);
    expect(significantCallsForReceivers(receivers).has("fetch")).toBe(true);
  });

  it("significantCallsForReceivers still flags a positional-array name with no receiver proof at all", () => {
    const sig = significantCallsForReceivers({});
    expect(sig.has("first")).toBe(true);
    expect(sig.has("any?")).toBe(true);
    const noProof = significantCallsForReceivers(undefined);
    expect(noProof.has("size")).toBe(true);
  });

  it("significantCallsForReceivers never touches a name outside the positional-array set", () => {
    // Even a fully `array`-proven `fetch`/`merge` site must still flag — this
    // mechanism is scoped to first/last/any?/size/empty? only, never widening
    // into the call-alias names RECEIVER_KEYED_RUBY_COMPAT_EXPORTS already owns.
    const sig = significantCallsForReceivers({ fetch: ["array"] });
    expect(sig.has("fetch")).toBe(true);
  });

  it("significantCallsForReceivers drops size and length for a TS body that reads .length", () => {
    const sig = significantCallsForReceivers(
      { size: ["expr", "local"], length: ["array", "expr"] },
      undefined,
      new Set(["length", "length:selectRows", "length:notFoundIds", "length:columns"]),
      { size: ["not_found_ids", "select_rows"], length: ["columns"] },
    );
    expect(sig.has("size")).toBe(false);
    expect(sig.has("length")).toBe(false);
    expect(sig.has("first")).toBe(true);
  });

  it("significantCallsForReceivers still flags size when no .length read is off the Ruby receiver's name", () => {
    const sig = significantCallsForReceivers(
      { size: ["expr", "local"] },
      undefined,
      new Set(["length", "length:s", "length:cursor"]),
      { size: ["cursor", "records"] },
    );
    expect(sig.has("size")).toBe(true);
    const unnamed = significantCallsForReceivers(
      { size: ["expr"] },
      undefined,
      new Set(["length", "length:s"]),
      { size: ["?"] },
    );
    expect(unnamed.has("size")).toBe(true);
  });

  it("significantCallsForReceivers credits two-argument fetch on a proven hash only", () => {
    const sig = (kinds: string[], names: string[], forms = ["fetch", "fetch:options"]) =>
      significantCallsForReceivers({ fetch: kinds }, undefined, new Set(forms), {
        fetch: names,
      }).has("fetch");
    expect(sig(["hash"], ["options"])).toBe(false);
    expect(sig(["hash"], ["options"], [])).toBe(true);
    expect(sig(["local"], ["options"])).toBe(true);
    expect(sig(["hash"], ["other"])).toBe(true);
  });

  it("significantCallsForReceivers keeps the KeyError and block arms of fetch helper-only", () => {
    const forms = new Set(["fetch", "fetch:options"]);
    expect(
      significantCallsForReceivers({ fetch: ["hash"] }, undefined, forms, { fetch: ["?"] }).has(
        "fetch",
      ),
    ).toBe(true);
    expect(
      significantCallsForReceivers({ fetch: ["hash"] }, undefined, forms, {
        fetch: ["options", "?"],
      }).has("fetch"),
    ).toBe(true);
  });

  it("significantCallsForReceivers drops key? off a SCREAMING_CASE constant only for that constant's in form", () => {
    const credited = significantCallsForReceivers(
      { "key?": ["const"] },
      undefined,
      new Set(["in", "in:STATUS_WITH_NO_ENTITY_BODY"]),
      { "key?": ["STATUS_WITH_NO_ENTITY_BODY"] },
    );
    expect(credited.has("key?")).toBe(false);
    const other = significantCallsForReceivers(
      { "key?": ["const"] },
      undefined,
      new Set(["in", "in:HEADERS"]),
      { "key?": ["STATUS_WITH_NO_ENTITY_BODY"] },
    );
    expect(other.has("key?")).toBe(true);
  });

  it("significantCallsForReceivers drops new when every site is an argument-less Hash.new / Array.new", () => {
    expect(significantCallsForReceivers({ new: ["literal-new"] }).has("new")).toBe(false);
    expect(significantCallsForReceivers({ new: ["const"] }).has("new")).toBe(true);
    expect(significantCallsForReceivers({ new: ["const", "literal-new"] }).has("new")).toBe(true);
    expect(significantCallsForReceivers({}).has("new")).toBe(true);
    expect(significantCallsForReceivers(undefined).has("new")).toBe(true);
  });

  it("significantCallsForReceivers credits HashWithIndifferentAccess.new and with_indifferent_access only to a plain-object construction", () => {
    const object = new Set(["object"]);
    expect(significantCallsForReceivers({ new: ["hwia-new"] }, undefined, object).has("new")).toBe(
      false,
    );
    expect(significantCallsForReceivers({ new: ["hwia-new"] }).has("new")).toBe(true);
    expect(
      significantCallsForReceivers({ new: ["const", "hwia-new"] }, undefined, object).has("new"),
    ).toBe(true);
    expect(significantCallsForReceivers({ new: ["const"] }, undefined, object).has("new")).toBe(
      true,
    );
    expect(significantCallsForReceivers({}, undefined, object).has("with_indifferent_access")).toBe(
      false,
    );
    expect(significantCallsForReceivers({}).has("with_indifferent_access")).toBe(true);
  });

  it("significantCallsForReceivers credits String.new to a TS body with no new expression", () => {
    expect(significantCallsForReceivers({ new: ["string-new"] }).has("new")).toBe(false);
    expect(significantCallsForReceivers({ new: ["const", "string-new"] }).has("new")).toBe(true);
  });

  it("significantCallsForReceivers still flags size for a TS body with no .length read", () => {
    expect(significantCallsForReceivers({ size: ["expr"] }).has("size")).toBe(true);
    expect(significantCallsForReceivers({ size: ["expr"] }, undefined, new Set()).has("size")).toBe(
      true,
    );
  });

  it("significantCallsForReceivers still flags an ivar or implicit-self size beside an unrelated .length read", () => {
    const lengthRead = new Set(["length"]);
    expect(
      significantCallsForReceivers({ size: ["ivar"] }, undefined, lengthRead).has("size"),
    ).toBe(true);
    expect(
      significantCallsForReceivers({ size: ["local", "self"] }, undefined, lengthRead).has("size"),
    ).toBe(true);
    expect(significantCallsForReceivers({}, undefined, lengthRead).has("size")).toBe(true);
    expect(
      significantCallsForReceivers({ length: ["const"] }, undefined, lengthRead).has("length"),
    ).toBe(true);
  });

  it("significantCallsForReceivers drops Array#prepend for a TS body with an unshift() call", () => {
    const unshifted = new Set(["unshift"]);
    expect(
      significantCallsForReceivers({ prepend: ["array"] }, undefined, unshifted).has("prepend"),
    ).toBe(false);
    expect(significantCallsForReceivers({ prepend: ["array"] }).has("prepend")).toBe(true);
    expect(significantCallsForReceivers({}, undefined, unshifted).has("prepend")).toBe(true);
    for (const kind of ["self", "const", "local", "ivar", "expr"]) {
      expect(
        significantCallsForReceivers({ prepend: ["array", kind] }, undefined, unshifted).has(
          "prepend",
        ),
      ).toBe(true);
    }
  });

  it("significantCallsForReceivers drops an implicit-self load for a TS body with a computed import()", () => {
    const imported = new Set(["import"]);
    expect(significantCallsForReceivers({}, undefined, imported).has("load")).toBe(false);
    expect(significantCallsForReceivers({ load: ["expr"] }, undefined, imported).has("load")).toBe(
      true,
    );
    expect(
      significantCallsForReceivers({ load: ["expr", "self"] }, undefined, imported).has("load"),
    ).toBe(true);
    expect(significantCallsForReceivers({}).has("load")).toBe(true);
  });

  it("significantCallsForReceivers drops an implicit-self sleep for a TS body with a setTimeout", () => {
    const timer = new Set(["timer"]);
    expect(significantCallsForReceivers({}, undefined, timer).has("sleep")).toBe(false);
    expect(significantCallsForReceivers({ sleep: ["expr"] }, undefined, timer).has("sleep")).toBe(
      true,
    );
    expect(significantCallsForReceivers({}).has("sleep")).toBe(true);
    expect(significantCallsForReceivers({}, undefined, new Set(["setInterval"])).has("sleep")).toBe(
      true,
    );
  });

  it("significantCallsForReceivers drops Proc#call for a TS body that invokes the receiver", () => {
    const resolver = new Set(invokeForms(["tableNameResolver"]));
    expect(
      significantCallsForReceivers({ call: ["expr"] }, undefined, resolver, {
        call: ["table_name_resolver"],
      }).has("call"),
    ).toBe(false);
    expect(
      significantCallsForReceivers({ call: ["expr", "self"] }, undefined, resolver, {
        call: ["table_name_resolver"],
      }).has("call"),
    ).toBe(true);
    expect(
      significantCallsForReceivers({ call: ["expr"] }, undefined, resolver, {}).has("call"),
    ).toBe(true);
    expect(
      significantCallsForReceivers(
        { call: ["ivar"] },
        undefined,
        new Set(invokeForms(["_block"])),
        {
          call: ["@block"],
        },
      ).has("call"),
    ).toBe(false);
  });

  it("significantCallsForReceivers keeps Proc#call when the TS body drops the invocation", () => {
    expect(
      significantCallsForReceivers({ call: ["expr"] }, undefined, new Set(invokeForms(["other"])), {
        call: ["table_name_resolver"],
      }).has("call"),
    ).toBe(true);
    expect(
      significantCallsForReceivers({ call: ["expr"] }, undefined, new Set(invokeForms(["x"])), {
        call: ["?"],
      }).has("call"),
    ).toBe(true);
  });

  it("significantCallsForReceivers drops Proc#call on a constant the TS body invokes", () => {
    const names = { call: ["DEFAULT_ENV"] };
    expect(
      significantCallsForReceivers(
        { call: ["const"] },
        undefined,
        new Set(invokeForms(["DEFAULT_ENV"])),
        names,
      ).has("call"),
    ).toBe(false);
    expect(
      significantCallsForReceivers(
        { call: ["const"] },
        undefined,
        new Set(invokeForms(["env"])),
        names,
      ).has("call"),
    ).toBe(true);
  });

  it("significantCallsForReceivers drops Proc#call on an || receiver when the TS body invokes an operand", () => {
    const names = { call: ["callable|block"] };
    for (const operand of ["callable", "block"]) {
      expect(
        significantCallsForReceivers(
          { call: ["expr"] },
          undefined,
          new Set(invokeForms([operand])),
          names,
        ).has("call"),
      ).toBe(false);
    }
    expect(
      significantCallsForReceivers(
        { call: ["expr"] },
        undefined,
        new Set(invokeForms(["build"])),
        names,
      ).has("call"),
    ).toBe(true);
  });

  it("invokedNames reads only the callee names the extractor marked as invoked", () => {
    expect(invokedNames(["length", "length:ns", "invoked:ns", "invoked:DEFAULT_ENV"])).toEqual([
      "ns",
      "DEFAULT_ENV",
    ]);
    const forms = new Set(invokeForms(invokedNames(["invoked:ns"])));
    expect(
      significantCallsForReceivers({ call: ["expr"] }, undefined, forms, {
        call: ["namespace"],
      }).has("call"),
    ).toBe(true);
  });

  it("significantCallsForReceivers matches a raw constant name for call only", () => {
    expect(
      significantCallsForReceivers(
        { size: ["expr"] },
        undefined,
        new Set(["length", "length:MAX_ROWS"]),
        { size: ["MAX_ROWS"] },
      ).has("size"),
    ).toBe(true);
  });

  it("significantCallsForReceivers credits a native value form only on its proven receiver kind", () => {
    const rows: [string, string, string][] = [
      ["compact", "compact", "array"],
      ["uniq", "uniq", "array"],
      ["union", "union", "array"],
      ["take", "take", "array"],
      ["drop", "drop", "array"],
      ["count", "count", "array"],
      ["to_h", "toH", "array"],
      ["to_a", "toA", "array"],
      ["to_a", "toA", "const"],
      ["zip", "zip", "array"],
      ["keys", "keys", "hash"],
      ["values", "values", "hash"],
      ["transform_values", "transformValues", "hash"],
      ["each_value", "eachValue", "hash"],
      ["values_at", "valuesAt", "hash"],
      ["dup", "dup", "hash"],
      ["except", "except", "hash"],
      ["to_i", "toI", "string"],
      ["to_f", "toF", "string"],
      ["round", "round", "numeric"],
      ["nan?", "isNaN", "numeric"],
      ["strip", "trim", "string"],
      ["rstrip", "trimEnd", "string"],
      ["chomp", "chomp", "string"],
    ];
    for (const [name, form, kind] of rows) {
      const base = new Set([name]);
      const forms = new Set([form]);
      const sig = (kinds: string[], f: Set<string> = forms) =>
        significantCallsForReceivers({ [name]: kinds }, base, f).has(name);
      expect(sig([kind])).toBe(false);
      expect(sig([kind], new Set())).toBe(true);
      expect(sig(["ivar"])).toBe(true);
      expect(sig([kind, "local"])).toBe(true);
      expect(sig(["formless"])).toBe(true);
      expect(significantCallsForReceivers({}, base, forms).has(name)).toBe(true);
    }
  });

  it("significantCallsForReceivers never credits Array#sort or a numeric to_i", () => {
    const sig = (name: string, kind: string, form: string) =>
      significantCallsForReceivers({ [name]: [kind] }, new Set([name]), new Set([form])).has(name);
    expect(sig("sort", "array", "sort")).toBe(true);
    expect(sig("to_i", "numeric", "toI")).toBe(true);
  });

  it("significantCallsForReceivers credits a value form anywhere in the body, not on one receiver", () => {
    const sig = significantCallsForReceivers(
      { drop: ["array"] },
      new Set(["drop"]),
      new Set(["drop"]),
    );
    expect(sig.has("drop")).toBe(false);
  });

  it("significantCallsForReceivers never credits Hash#slice to a destructure or an object literal", () => {
    const forms = new Set(["except", "dup", "spread"]);
    expect(
      significantCallsForReceivers({ slice: ["hash"] }, new Set(["slice"]), forms).has("slice"),
    ).toBe(true);
  });

  it("significantCallsForReceivers keeps a ported call on another receiver", () => {
    const forms = new Set(invokeForms(["records"]));
    expect(
      significantCallsForReceivers({ call: ["local"] }, undefined, forms, {
        call: ["preloader"],
      }).has("call"),
    ).toBe(true);
    expect(
      significantMissingCalls(
        "preload",
        ["call"],
        new Set(["records"]),
        () => true,
        () => ["call"],
        significantCallsForReceivers({ call: ["local"] }, new Set(["call"]), forms, {
          call: ["preloader"],
        }),
      ),
    ).toEqual(["call → call"]);
  });

  it("does not flag an omitted symbolize_keys even where symbolizeKeys is ported with args", () => {
    expect(
      significantMissingCalls(
        "build_db_config_from_raw_config",
        ["symbolize_keys", "symbolize_keys!", "build_db_config_from_hash"],
        new Set(["buildDbConfigFromHash"]),
        () => true,
      ),
    ).toEqual([]);
    expect(
      significantMissingCalls(
        "build_db_config_from_raw_config",
        ["build_db_config_from_hash"],
        new Set(),
        () => true,
      ),
    ).toEqual(["build_db_config_from_hash → buildDbConfigFromHash|_buildDbConfigFromHash"]);
  });

  it("significantCallsForReceivers still respects the base predicate (super, NO_JS_CALL_FORM)", () => {
    const sig = significantCallsForReceivers({ first: ["array"] });
    expect(sig.has("super")).toBe(false);
    expect(sig.has("to_s")).toBe(false);
  });

  it("drops inert-receiver call names", () => {
    // RFC 0083: `xs.first` / `opts.fetch` say nothing about the port, so the
    // gate drops them.
    const calls = ["first", "fetch", "save"];
    const weak = ["first", "fetch"];
    expect(dropWeakCalls(calls, weak)).toEqual(["save"]);
    expect(dropWeakCalls(calls, undefined)).toEqual(calls);
    expect(dropWeakCalls(undefined, weak)).toEqual([]);
  });

  it("compares a fully-weak Ruby body clean instead of dropping it", () => {
    // RFC 0108: every call weak leaves `dropWeakCalls` empty, and checkCalls no
    // longer returns before counting the pair — significantMissingCalls says
    // "nothing missing" for that set, so the pair stays in the population.
    const calls = ["first", "fetch"];
    const rubyCalls = dropWeakCalls(calls, calls);
    expect(rubyCalls).toEqual([]);
    expect(significantMissingCalls("parse", rubyCalls, new Set(), () => true, map, sig)).toEqual(
      [],
    );
  });

  it("no longer suppresses key?/has_key? — ruby-compat's hasKey is their call form", () => {
    // RFC 0129 gave `rb_hash_has_key` a callable TS spelling, so an options-hash
    // port discharges the flag by calling it; only `to_str`, which becomes an
    // implicit String coercion with no callee at all, stays suppressed.
    const missing = significantMissingCalls(
      "_extract_redirect_to_status",
      ["key?", "has_key?", "to_str"],
      new Set(),
      () => true,
      map,
      SIGNIFICANT_CALLS,
    );
    expect(missing).toEqual(["key? → key?", "has_key? → hasKey?"]);
  });

  describe("same-file helper extraction", () => {
    // `indexes` factors its work into helpers that live in the same TS file.
    const file = new Map<string, string[]>([
      ["indexes", ["schemaQuery", "buildIndexRows"]],
      ["buildIndexRows", ["map", "indexRowToDefinition"]],
      ["indexRowToDefinition", ["columnNamesFromColumnNumbers"]],
    ]);
    const sameFileCalls = (n: string) => file.get(n);

    it("compares a body against the calls of the helpers it extracted", () => {
      const own = new Set(file.get("indexes"));
      const merged = effectiveTsCalls("indexes", own, () => undefined, sameFileCalls);
      expect(merged).toEqual(
        new Set([
          "schemaQuery",
          "buildIndexRows",
          "map",
          "indexRowToDefinition",
          "columnNamesFromColumnNumbers",
        ]),
      );
    });

    it("does not follow a callee defined in another file", () => {
      const own = new Set(["pgSchemaStatements", "split"]);
      expect(effectiveTsCalls("indexes", own, () => ["neverReached"], sameFileCalls)).toBe(own);
    });

    it("never reaches the package-wide delegate map for a non-wrapper body", () => {
      // The delegate map is unioned by NAME across the whole package, so an
      // unrelated same-named method can satisfy a call. That imprecision is
      // only sound for the forwarder case; a body doing its own work must be
      // held to its own file.
      const own = new Set(file.get("indexes"));
      const merged = effectiveTsCalls("indexes", own, () => ["fromAnotherClass"], sameFileCalls);
      expect(merged.has("fromAnotherClass")).toBe(false);
    });

    it("stops at the closure depth limit", () => {
      const chain = new Map<string, string[]>([
        ["a", ["b"]],
        ["b", ["c"]],
        ["c", ["d"]],
        ["d", ["e"]],
      ]);
      const reached = reachedSameFileMethods("a", ["b"], (n) => chain.get(n));
      expect(reached).toEqual(new Set(["b", "c", "d"]));
    });

    it("terminates on a cycle", () => {
      const cycle = new Map<string, string[]>([
        ["a", ["b"]],
        ["b", ["a", "c"]],
        ["c", ["b"]],
      ]);
      expect(reachedSameFileMethods("a", ["b"], (n) => cycle.get(n))).toEqual(new Set(["b", "c"]));
    });

    it("does not walk into a same-file `constructor` a `new X()` recorded", () => {
      const sameFile = new Map<string, string[]>([
        ["constructor", ["initializeDetails", "buildViewPaths", "detailsKey"]],
        ["detailsKey", ["detailsCacheKey"]],
      ]);
      const own = new Set(["_detailArgsForAny", "_detailsCache", "constructor"]);
      const calls = (n: string) => sameFile.get(n);
      expect(reachedSameFileMethods("detailArgsForAny", own, calls)).toEqual(new Set());
      const tsCalls = effectiveTsCalls("detailArgsForAny", own, () => undefined, calls);
      const missing = significantMissingCalls(
        "detail_args_for_any",
        ["details_cache_key"],
        tsCalls,
        () => true,
        (rc) => (rc === "details_cache_key" ? ["detailsCacheKey"] : null),
        new Set(["details_cache_key"]),
      );
      expect(missing).toEqual(["details_cache_key → detailsCacheKey"]);
    });

    it("does not walk into a same-file `length` an `xs.length` read recorded", () => {
      // relation.ts: `_buildEagerOperandManager` reads `xs.length`, which the
      // extractor records as a call named `length`; resolving it bridged
      // `to_sql` into `Relation#length` (relation/delegation.rb:101) and on to
      // `toArray`'s `withConnection`. Moving `length` to DelegationMethods —
      // RFC 0107 — then reddened `to_sql`, `create_or_find_by` and
      // `apply_join_dependency` with no edit to any of their bodies.
      const sameFile = new Map<string, string[]>([
        ["_buildEagerOperandManager", ["length", "arel"]],
        ["length", ["toArray"]],
        ["toArray", ["withConnection", "execQueries"]],
      ]);
      const own = new Set(["_buildEagerOperandManager", "_conn", "arel"]);
      const calls = (n: string) => sameFile.get(n);
      // `xs` is a local, so the extractor marks the read foreign for the owner
      // that made it — which is what stops the walk, no name-list needed.
      const foreign = (owner: string) =>
        owner === "_buildEagerOperandManager" ? ["length"] : undefined;
      const reached = reachedSameFileMethods("toSql", own, calls, SAME_FILE_CLOSURE_DEPTH, foreign);
      expect(reached).toEqual(new Set(["_buildEagerOperandManager"]));
      const tsCalls = effectiveTsCalls("toSql", own, () => undefined, calls, reached);
      expect(tsCalls.has("withConnection")).toBe(false);
      // …and the same body reads identically once `length` leaves the file.
      const moved = (n: string) => (n === "length" ? undefined : sameFile.get(n));
      const movedReached = reachedSameFileMethods(
        "toSql",
        own,
        moved,
        SAME_FILE_CLOSURE_DEPTH,
        foreign,
      );
      expect(effectiveTsCalls("toSql", own, () => undefined, moved, movedReached)).toEqual(tsCalls);
    });

    it("does not walk into a same-file method a `obj.foo` property read recorded", () => {
      const sameFile = new Map<string, string[]>([
        ["locale", ["detailsCacheKey"]],
        ["detailArgsForAny", ["locale", "formats"]],
      ]);
      const own = new Set(["locale", "formats"]);
      const calls = (n: string) => sameFile.get(n);
      const foreign = new Map<string, string[]>([["detailArgsForAny", ["locale", "formats"]]]);
      expect(
        reachedSameFileMethods("detailArgsForAny", own, calls, SAME_FILE_CLOSURE_DEPTH, (owner) =>
          foreign.get(owner),
        ),
      ).toEqual(new Set());
      // The same name called on `this` in the SAME body is the body's own again,
      // so the extractor never marks it and the closure resolves it as before.
      expect(reachedSameFileMethods("detailArgsForAny", own, calls)).toEqual(new Set(["locale"]));
    });

    it("still flags a call no helper in the chain makes", () => {
      const own = new Set(file.get("indexes"));
      const tsCalls = effectiveTsCalls("indexes", own, () => undefined, sameFileCalls);
      const missing = significantMissingCalls(
        "indexes",
        ["unquote_identifier"],
        tsCalls,
        () => true,
        map,
        SIGNIFICANT_CALLS,
      );
      expect(missing).toEqual(["unquote_identifier → unquoteIdentifier"]);
    });
  });

  describe("delegation transparency", () => {
    // PostgreSQLAdapter#indexes is `return this.pgSchemaStatements().indexes(t)`.
    const wrapper = new Set(["indexes", "pgSchemaStatements"]);
    // The real port, in the collaborator the wrapper forwards to.
    const delegate = ["schemaQuery", "map", "join", "columnNamesFromColumnNumbers"];

    it("reads a one-line forwarder as a delegating wrapper", () => {
      expect(isDelegatingWrapper("indexes", wrapper)).toBe(true);
    });

    it("does not read a body doing its own work as a delegating wrapper", () => {
      // A self-named call inside a real body (recursion, or a same-named call on
      // a collected object) must not buy transparency for the rest of the body.
      const own = new Set(["indexes", "schemaQuery", "map", "split", "join"]);
      expect(isDelegatingWrapper("indexes", own)).toBe(false);
    });

    it("does not read a body without a self-named call as a delegating wrapper", () => {
      expect(isDelegatingWrapper("indexes", new Set(["pgSchemaStatements"]))).toBe(false);
    });

    it("stops reading a body as a wrapper past the call-count threshold", () => {
      // The threshold is the whole safety mechanism: it is what keeps a real body
      // that happens to call its own name from buying transparency. Pin both
      // sides of the boundary so widening it is a deliberate edit.
      const atLimit = new Set(["indexes", "pgSchemaStatements", "clearDataSourceCacheBang"]);
      expect(isDelegatingWrapper("indexes", atLimit)).toBe(true);
      expect(isDelegatingWrapper("indexes", new Set([...atLimit, "schemaQuery"]))).toBe(false);
    });

    it("compares a wrapper against the delegate's call-set", () => {
      const merged = effectiveTsCalls("indexes", wrapper, () => delegate);
      // The wrapper's own calls survive; the delegate's are added.
      expect(merged).toEqual(new Set([...wrapper, ...delegate]));
    });

    it("leaves a non-wrapper body's call-set untouched", () => {
      const own = new Set(["indexes", "schemaQuery", "map", "split", "join"]);
      expect(effectiveTsCalls("indexes", own, () => delegate)).toBe(own);
    });

    it("discharges a mixin flag the wrapper drops but the delegate makes", () => {
      // Rails' PostgreSQL::SchemaStatements#indexes is attributed to the
      // INCLUDING class's file, so the gate matches it against the adapter's
      // forwarder. Charging that `return` with the mixin's call set was the bulk
      // of the ratchet expansion #5334's include resolution produced.
      const tsCalls = effectiveTsCalls("indexes", wrapper, () => delegate);
      const missing = significantMissingCalls(
        "indexes",
        ["column_names_from_column_numbers"],
        tsCalls,
        () => true,
        map,
        SIGNIFICANT_CALLS,
      );
      expect(missing).toEqual([]);
    });

    it("still flags a call the delegate omits too", () => {
      // Transparency, not suppression: the delegate is the port, so its own
      // omissions remain the gate's business.
      const tsCalls = effectiveTsCalls("indexes", wrapper, () => delegate);
      const missing = significantMissingCalls(
        "indexes",
        ["unquote_identifier"],
        tsCalls,
        () => true,
        map,
        SIGNIFICANT_CALLS,
      );
      expect(missing).toEqual(["unquote_identifier → unquoteIdentifier"]);
    });
  });

  it("does not flag each — its faithful port is a for-of loop, not a callee", () => {
    // Rails Arel InsertManager#insert iterates with `each`; the trails port
    // uses `for (const x of xs)`, which records no call.
    const missing = significantMissingCalls(
      "insert",
      ["each"],
      new Set(),
      () => true,
      map,
      SIGNIFICANT_CALLS,
    );
    expect(missing).toEqual([]);
  });

  describe("JS enumerable aliases", () => {
    const wide = { has: (k: string) => k !== "super" };

    it("does not flag any? when the TS body calls some", () => {
      // Rails ConnectionPool#connected? → `@connections.any?(&:connected?)`;
      // trails ports it as `_connections.some((c) => c.isConnected())`.
      const missing = significantMissingCalls(
        "connected?",
        ["any?"],
        new Set(["some", "isConnected"]),
        () => true,
        rubyMethodToTs,
        wide,
      );
      expect(missing).toEqual([]);
    });

    it("does not flag all?/include?/select when the TS body uses the JS analogue", () => {
      const missing = significantMissingCalls(
        "check",
        ["all?", "include?", "select"],
        new Set(["every", "includes", "filter"]),
        () => true,
        rubyMethodToTs,
        wide,
      );
      expect(missing).toEqual([]);
    });

    it("does not flag match? when the TS body uses RegExp#test", () => {
      const missing = significantMissingCalls(
        "isBigint",
        ["match?"],
        new Set(["test"]),
        () => true,
        rubyMethodToTs,
        wide,
      );
      expect(missing).toEqual([]);
    });

    it("still flags match? when the TS body makes no matching call", () => {
      const missing = significantMissingCalls(
        "isBigint",
        ["match?"],
        new Set(["includes"]),
        () => true,
        rubyMethodToTs,
        wide,
      );
      expect(missing).toEqual(["match? → isMatch|match|_isMatch|_match"]);
    });

    it("still flags an enumerable call the TS body makes in no form", () => {
      const missing = significantMissingCalls(
        "check",
        ["any?"],
        new Set(["every"]),
        () => true,
        rubyMethodToTs,
        wide,
      );
      expect(missing).toEqual(["any? → isAny|any|_isAny|_any"]);
    });

    it("does not flag exclude?/none? when the TS body negates the analogue", () => {
      // ActiveSupport's `exclude?` is `!include?` and `none?` is `!any?`, so
      // the faithful port is the NEGATED call — the form the extractor records
      // with the `!` marker.
      const missing = significantMissingCalls(
        "check",
        ["exclude?", "none?"],
        new Set(["includes", "some"]),
        () => true,
        rubyMethodToTs,
        wide,
        jsEnumerableAliases,
        new Set(["includes", "some"]),
      );
      expect(missing).toEqual([]);
    });

    it("flags exclude?/none? when the TS body makes the analogue UNnegated", () => {
      // The inverted condition: `xs.includes(y)` where Rails wrote `exclude?`.
      const missing = significantMissingCalls(
        "check",
        ["exclude?", "none?"],
        new Set(["includes", "some"]),
        () => true,
        rubyMethodToTs,
        wide,
      );
      expect(missing).toEqual([
        "exclude? → isExclude|exclude|excludes|_isExclude|_exclude|_excludes",
        "none? → isNone|none|_isNone|_none",
      ]);
    });

    it("marks only aliases the alias table itself lists", () => {
      for (const [rubyCall, negated] of NEGATED_ALIASES) {
        const aliases = JS_ENUMERABLE_ALIASES.get(rubyCall) ?? [];
        expect({ rubyCall, unknown: [...negated].filter((a) => !aliases.includes(a)) }).toEqual({
          rubyCall,
          unknown: [],
        });
      }
    });

    it("partitions the extractor's negation markers out of the plain call-set", () => {
      const { calls, negated } = partitionNegatedCalls(["includes", "!includes", "map"]);
      expect([...calls].sort()).toEqual(["includes", "map"]);
      expect([...negated]).toEqual(["includes"]);
    });

    it("aliases never widen which calls are considered ported", () => {
      // Gate 2 (isPortedWithArgs) sees only the naming-convention candidates,
      // so an alias can never introduce a mismatch that did not exist before.
      const missing = significantMissingCalls(
        "check",
        ["any?"],
        new Set(),
        (c) => c === "some",
        rubyMethodToTs,
        wide,
      );
      expect(missing).toEqual([]);
    });
  });
});

describe("jsEnumerableAliases", () => {
  it("maps the core Ruby Enumerable names to their JS analogues", () => {
    expect(jsEnumerableAliases("any?")).toContain("some");
    expect(jsEnumerableAliases("all?")).toContain("every");
    expect(jsEnumerableAliases("include?")).toContain("has");
    expect(jsEnumerableAliases("select")).toContain("filter");
  });

  it("treats a negated containment call as exclude?'s analogue", () => {
    // ActiveSupport's `exclude?` is `!include?`; ports spell it
    // `!xs.includes(y)` (query-methods.ts) or `!set.has(y)`.
    expect(jsEnumerableAliases("exclude?")).toEqual(["includes", "has"]);
  });

  it("credits the regexpEscape helper for a Ruby Regexp.escape call", () => {
    expect(jsEnumerableAliases("escape")).toEqual(["regexpEscape"]);
    expect(
      significantMissingCalls("key_matcher", ["escape"], new Set(["regexpEscape"]), () => true),
    ).toEqual([]);
  });

  it("still flags a Regexp.escape call the TS body escapes under another name", () => {
    expect(
      significantMissingCalls("key_matcher", ["escape"], new Set(["escapeRegExp"]), () => true),
    ).toEqual(["escape → escape|_escape"]);
  });

  it("returns an empty list for a name with no JS analogue", () => {
    expect(jsEnumerableAliases("run_callbacks")).toEqual([]);
  });

  it("lists no alias that rubyMethodToTs already produces", () => {
    // A redundant entry (e.g. select → ["select"]) is dead weight that reads
    // as if it were doing work; the convention candidates are checked first.
    for (const [rubyCall, aliases] of JS_ENUMERABLE_ALIASES) {
      const candidates = rubyMethodToTs(rubyCall) ?? [];
      expect({ rubyCall, redundant: aliases.filter((a) => candidates.includes(a)) }).toEqual({
        rubyCall,
        redundant: [],
      });
    }
  });
});

describe("nameMatches", () => {
  it("matches identical names", () => {
    expect(nameMatches("Binary", "Binary")).toBe(true);
    expect(nameMatches("ERB", "TSE")).toBe(true);
  });

  it("matches a TS_CLASS_RENAMES spelling of the Ruby superclass", () => {
    expect(nameMatches("Railtie", "Trailtie")).toBe(true);
    expect(nameMatches("Railtie", "Engine")).toBe(false);
  });

  it("matches Ruby error builtins against JS Error", () => {
    expect(nameMatches("StandardError", "Error")).toBe(true);
    expect(nameMatches("ArgumentError", "Error")).toBe(true);
    expect(nameMatches("RangeError", "Error")).toBe(true);
  });

  it("does not match a Ruby non-builtin error name against JS Error", () => {
    expect(nameMatches("ConfigurationError", "Error")).toBe(false);
    expect(nameMatches("ActiveRecordError", "Error")).toBe(false);
  });

  describe("Trails rename conventions", () => {
    it("accepts Abstract<X> (import alias for shadowed parents)", () => {
      // `TableDefinition as AbstractTableDefinition` when a subclass
      // shadows the parent's name.
      expect(nameMatches("TableDefinition", "AbstractTableDefinition")).toBe(true);
      expect(nameMatches("SchemaCreation", "AbstractSchemaCreation")).toBe(true);
    });

    it("accepts Base<X> (intermediate base layer)", () => {
      // Rails has a single class; Trails splits it (BaseLogSubscriber +
      // LogSubscriber, BaseAbsenceValidator + AbsenceValidator, ...).
      expect(nameMatches("LogSubscriber", "BaseLogSubscriber")).toBe(true);
      expect(nameMatches("AbsenceValidator", "BaseAbsenceValidator")).toBe(true);
    });

    it("accepts ActiveModel<X> (aliased to avoid JS builtin collision)", () => {
      // Our Date type extends ActiveModel's Date, aliased on import
      // because the identifier `Date` in the TS file refers to this class.
      expect(nameMatches("Date", "ActiveModelDate")).toBe(true);
      expect(nameMatches("DateTime", "ActiveModelDateTime")).toBe(true);
      expect(nameMatches("Time", "ActiveModelTime")).toBe(true);
    });

    it("accepts <X>Type (suffix to distinguish value vs cast type)", () => {
      // Rails's `Type::Json` value type; our TS class is `JsonType` so
      // the file can still export `Json` as the value constructor.
      expect(nameMatches("Json", "JsonType")).toBe(true);
      expect(nameMatches("Integer", "IntegerType")).toBe(true);
      expect(nameMatches("Binary", "BinaryType")).toBe(true);
    });

    it("rejects unrelated names that happen to share a prefix/suffix", () => {
      // "FooBar" isn't "Abstract" / "Base" / "ActiveModel" + rubyName,
      // nor rubyName + "Type".
      expect(nameMatches("Foo", "FooBar")).toBe(false);
      expect(nameMatches("Foo", "BarFoo")).toBe(false);
    });
  });
});

describe("collectRubyEntities", () => {
  const meth = (name: string): MethodInfo => ({ name, visibility: "public", params: [] });
  const cls = (file: string, methods: string[] = []): ClassInfo => ({
    name: "x",
    file,
    includes: [],
    extends: [],
    instanceMethods: methods.map(meth),
    classMethods: [],
  });

  it("keeps a class nested in a same-file parent in the population", () => {
    const pkg: PackageInfo = {
      classes: {
        "ActiveRecord::Associations::Preloader::Association": cls("preloader/association.rb", [
          "records_for",
        ]),
        "ActiveRecord::Associations::Preloader::Association::LoaderQuery": cls(
          "preloader/association.rb",
          ["load_records_for_keys"],
        ),
      },
      modules: {},
    };
    expect(collectRubyEntities(pkg).map((e) => e.fqn)).toEqual([
      "ActiveRecord::Associations::Preloader::Association",
      "ActiveRecord::Associations::Preloader::Association::LoaderQuery",
    ]);
  });

  it("folds a ClassMethods submodule into its parent and drops it", () => {
    const parent: ClassInfo = { ...cls(""), file: "scoping.rb" };
    const pkg: PackageInfo = {
      classes: {},
      modules: {
        "ActiveRecord::Scoping": parent,
        "ActiveRecord::Scoping::ClassMethods": {
          ...cls("scoping.rb"),
          instanceMethods: [meth("current_scope")],
        },
      },
    };
    expect(collectRubyEntities(pkg).map((e) => e.fqn)).toEqual(["ActiveRecord::Scoping"]);
    expect(parent.classMethods.map((m) => m.name)).toEqual(["current_scope"]);
  });

  it("drops a module that carries nothing", () => {
    const pkg: PackageInfo = {
      classes: {},
      modules: { "ActiveRecord::Empty": cls("empty.rb") },
    };
    expect(collectRubyEntities(pkg)).toEqual([]);
  });
});

describe("primaryClassesPerFile", () => {
  const cls = (file: string): ClassInfo => ({
    name: "x",
    file,
    includes: [],
    extends: [],
    instanceMethods: [],
    classMethods: [],
  });

  it("picks the shortest fqn in the file", () => {
    const inheritance = primaryClassesPerFile({
      "A::B": cls("a.rb"),
      "A::B::C": cls("a.rb"),
    });
    expect(inheritance.get("a.rb")).toBe("A::B");
  });

  it("keeps a ruby-only class out of the inheritance selection", () => {
    const inheritance = primaryClassesPerFile({
      "I18n::JSON": cls("backend/key_value.rb"),
      "I18n::Backend::KeyValue": cls("backend/key_value.rb"),
      "I18n::Backend::KeyValue::SubtreeProxy": cls("backend/key_value.rb"),
    });
    expect(inheritance.get("backend/key_value.rb")).toBe("I18n::Backend::KeyValue");
  });

  it("keeps an inheritance-skip class out of the inheritance selection", () => {
    const inheritance = primaryClassesPerFile({
      "Rails::TestUnit::TestParser": cls("rails/test_unit/test_parser.rb"),
    });
    expect(inheritance.has("rails/test_unit/test_parser.rb")).toBe(false);
  });

  it("ignores classes with no file", () => {
    const inheritance = primaryClassesPerFile({
      "A::B": { ...cls(""), file: undefined },
    });
    expect(inheritance.size).toBe(0);
  });
});

describe("superclassesMatch", () => {
  it("treats empty ruby super + empty ts chain as matched", () => {
    expect(superclassesMatch(null, [], "Anything")).toBe(true);
  });

  it("matches a `< ::Foo` absolute super against the plain ts name", () => {
    // TS names never carry Ruby's absolute marker, so it is stripped first.
    expect(superclassesMatch("::Binary", ["Binary"], "Cte")).toBe(true);
  });

  it("matches a `< ::BasicObject` root class only against an empty ts chain", () => {
    expect(superclassesMatch("::BasicObject", [], "Wrapper")).toBe(true);
    expect(superclassesMatch("::BasicObject", ["Base"], "Wrapper")).toBe(false);
  });

  it("flags ruby super with empty ts chain", () => {
    expect(superclassesMatch("Foo", [], "Anything")).toBe(false);
  });

  it("matches when ruby super appears anywhere in the ts chain", () => {
    expect(superclassesMatch("Binary", ["Binary"], "Cte")).toBe(true);
    // Trails adds an abstract intermediate; the Ruby parent still
    // shows up in the ts chain.
    expect(
      superclassesMatch("TableDefinition", ["AbstractTableDefinition"], "TableDefinition"),
    ).toBe(true);
  });

  it("matches when ts chain contains a deeper ancestor equal to ruby super", () => {
    // Binary extends NodeExpression extends Node; Rails parent is Binary.
    expect(superclassesMatch("Binary", ["Binary", "NodeExpression", "Node"], "Cte")).toBe(true);
  });

  it("accepts Ruby unextendable builtins regardless of ts chain", () => {
    // Rails SqlLiteral < String — TS can't extend String, but the check
    // still counts it as matched.
    expect(superclassesMatch("String", ["Node", "NodeExpression"], "SqlLiteral")).toBe(true);
    expect(superclassesMatch("Struct", [], "Attribute")).toBe(true);
    // Ruby's `Module` metaprogramming primitive has no TS analog.
    expect(superclassesMatch("Module", [], "InstanceMethodsOnActivation")).toBe(true);
  });

  it("accepts arel Table/Attribute extending Node when Ruby has no super", () => {
    expect(superclassesMatch(null, ["Node"], "Table")).toBe(true);
    expect(superclassesMatch(null, ["Node"], "Attribute")).toBe(true);
  });

  it("accepts AR Base extending Model when Ruby Base has no super", () => {
    // `ActiveRecord::Base` has no Ruby super; TS `Base extends Model`
    // to expose the ActiveModel host class on subclasses.
    expect(superclassesMatch(null, ["Model"], "Base")).toBe(true);
  });

  it("does not auto-accept other classes extending the intermediates with null Ruby super", () => {
    // Only the whitelisted (tsName, intermediate) pairs above are accepted.
    expect(superclassesMatch(null, ["Node"], "Something")).toBe(false);
    expect(superclassesMatch(null, ["Type"], "Something")).toBe(false);
    expect(superclassesMatch(null, ["Model"], "Something")).toBe(false);
  });
});

describe("resolveTsClassForRuby", () => {
  const file = "type/integer.ts";

  it("returns the direct-name match when it has a superclass", () => {
    const direct = cls(file, "Integer", "Value");
    const map = new Map([[`${file}::Integer`, direct]]);
    expect(resolveTsClassForRuby("Integer", file, map)).toBe(direct);
  });

  it("falls back to an alias match when the direct name is absent", () => {
    const aliased = cls(file, "IntegerType", "ValueType");
    const map = new Map([[`${file}::IntegerType`, aliased]]);
    expect(resolveTsClassForRuby("Integer", file, map)).toBe(aliased);
  });

  it("prefers an alias match with a super over a direct match without one", () => {
    // Mirrors oid/range.ts: `Range` is a bare bounds helper (no super);
    // `RangeType extends ValueType<Range>` is the real OID cast type.
    const direct = cls("oid/range.ts", "Range"); // no super
    const alias = cls("oid/range.ts", "RangeType", "ValueType");
    const map = new Map([
      ["oid/range.ts::Range", direct],
      ["oid/range.ts::RangeType", alias],
    ]);
    expect(resolveTsClassForRuby("Range", "oid/range.ts", map)).toBe(alias);
  });

  it("keeps the direct match when it has a super, even if an alias also exists", () => {
    const direct = cls(file, "Integer", "Value");
    const alias = cls(file, "IntegerType", "ValueType");
    const map = new Map([
      [`${file}::Integer`, direct],
      [`${file}::IntegerType`, alias],
    ]);
    expect(resolveTsClassForRuby("Integer", file, map)).toBe(direct);
  });

  it("honors TS_CLASS_RENAMES when neither direct nor alias match (e.g. Registry → TypeRegistry)", () => {
    const renamed = cls("type/registry.ts", "TypeRegistry");
    const map = new Map([["type/registry.ts::TypeRegistry", renamed]]);
    expect(resolveTsClassForRuby("Registry", "type/registry.ts", map)).toBe(renamed);
  });

  it("resolves Railtie → Trailtie (global trailtie convention)", () => {
    const trailtie = cls("trailtie.ts", "Trailtie");
    const map = new Map([["trailtie.ts::Trailtie", trailtie]]);
    expect(resolveTsClassForRuby("Railtie", "trailtie.ts", map)).toBe(trailtie);
  });

  it("resolves Rails → Trails (global trails convention)", () => {
    const trails = cls("rails.ts", "Trails");
    const map = new Map([["rails.ts::Trails", trails]]);
    expect(resolveTsClassForRuby("Rails", "rails.ts", map)).toBe(trails);
  });

  it("returns undefined when nothing resolves", () => {
    expect(resolveTsClassForRuby("Nothing", "nowhere.ts", new Map())).toBeUndefined();
  });
});

describe("methodInMode", () => {
  const method = (internal?: boolean): MethodInfo => ({
    name: "foo",
    visibility: internal ? "private" : "public",
    params: [],
    ...(internal ? { internal: true } : {}),
  });

  it("public mode keeps only public methods (default)", () => {
    expect(methodInMode(method(false), "public")).toBe(true);
    expect(methodInMode(method(true), "public")).toBe(false);
  });

  it("private mode keeps only internal methods (--privates-only)", () => {
    expect(methodInMode(method(true), "private")).toBe(true);
    expect(methodInMode(method(false), "private")).toBe(false);
  });

  it("all mode keeps both public and internal methods (--privates)", () => {
    expect(methodInMode(method(true), "all")).toBe(true);
    expect(methodInMode(method(false), "all")).toBe(true);
  });

  it("treats missing internal flag as public", () => {
    // Legacy fixture manifests may not set `internal` at all; those
    // methods must count toward the public surface, not drop out.
    const bare: MethodInfo = { name: "x", visibility: "public", params: [] };
    expect(methodInMode(bare, "public")).toBe(true);
    expect(methodInMode(bare, "private")).toBe(false);
    expect(methodInMode(bare, "all")).toBe(true);
  });
});

describe("tsShouldIncludeInIndex", () => {
  // When --privates-only is active, a Ruby private method implemented as an
  // exported (public) TS function must still count as matched.
  // When default/public mode is active, internal TS methods must NOT satisfy
  // Ruby public method coverage (would inflate scores).
  // When --privates (all) is active, the full combined surface is shown, so
  // internal TS methods should also be included.

  const pub: MethodInfo = { name: "foo", visibility: "public", params: [] };
  const internal: MethodInfo = {
    name: "bar",
    visibility: "private",
    internal: true,
    params: [],
  };

  it("private mode includes both public and internal TS methods", () => {
    expect(tsShouldIncludeInIndex(pub, "private")).toBe(true);
    expect(tsShouldIncludeInIndex(internal, "private")).toBe(true);
  });

  it("public mode excludes internal TS methods", () => {
    expect(tsShouldIncludeInIndex(pub, "public")).toBe(true);
    expect(tsShouldIncludeInIndex(internal, "public")).toBe(false);
  });

  it("all mode includes both public and internal TS methods (full surface)", () => {
    expect(tsShouldIncludeInIndex(pub, "all")).toBe(true);
    expect(tsShouldIncludeInIndex(internal, "all")).toBe(true);
  });
});

describe("flattenIncludedMethodInfos", () => {
  function im(name: string): MethodInfo {
    return { name, visibility: "public", params: [] };
  }
  function mod(name: string, instance: string[], includes: string[] = []): ClassInfo {
    return {
      name,
      file: `${name.toLowerCase()}.rb`,
      includes,
      extends: [],
      instanceMethods: instance.map(im),
      classMethods: [],
    };
  }

  it("flattens included module instance methods onto the host", () => {
    // Mirrors arel #814: NodeExpression includes Predications + Math.
    // Without flattening, NodeExpression's expected surface is empty
    // and the wiring gap goes undetected.
    const predications = mod("Predications", ["eq", "gt", "lt"]);
    const math = mod("Math", ["add", "subtract"]);
    const host: ClassInfo = {
      name: "NodeExpression",
      file: "arel/nodes/node_expression.rb",
      includes: ["Predications", "Math"],
      extends: [],
      instanceMethods: [im("hash")],
      classMethods: [],
    };
    const pkg: PackageInfo = {
      classes: { "Arel::Nodes::NodeExpression": host },
      modules: { "Arel::Predications": predications, "Arel::Math": math },
    };
    const byShort = new Map([
      ["Predications", ["Arel::Predications"]],
      ["Math", ["Arel::Math"]],
    ]);
    const f = flattenIncludedMethodInfos(host, "Arel::Nodes::NodeExpression", pkg, byShort);
    expect(f.instance.map((m) => m.name).sort()).toEqual(
      ["add", "eq", "gt", "hash", "lt", "subtract"].sort(),
    );
    expect(f.klass).toEqual([]);
  });

  it("routes `extend` modules' instance methods as class methods on the host", () => {
    const enums = mod("Enum", ["values", "lookup"]);
    const host: ClassInfo = {
      name: "Base",
      file: "base.rb",
      includes: [],
      extends: ["Enum"],
      instanceMethods: [],
      classMethods: [im("inherited")],
    };
    const pkg: PackageInfo = {
      classes: { Base: host },
      modules: { Enum: enums },
    };
    const byShort = new Map([["Enum", ["Enum"]]]);
    const f = flattenIncludedMethodInfos(host, "Base", pkg, byShort);
    expect(f.instance.map((m) => m.name)).toEqual([]);
    expect(f.klass.map((m) => m.name).sort()).toEqual(["inherited", "lookup", "values"]);
  });

  it("recurses through nested module includes", () => {
    // Predications includes Constants → Constants's methods reach the host.
    const constants = mod("Constants", ["null", "true_value"]);
    const predications = mod("Predications", ["eq"], ["Constants"]);
    const host: ClassInfo = {
      name: "Attribute",
      file: "arel/attribute.rb",
      includes: ["Predications"],
      extends: [],
      instanceMethods: [],
      classMethods: [],
    };
    const pkg: PackageInfo = {
      classes: {},
      modules: { "Arel::Predications": predications, "Arel::Constants": constants },
    };
    const byShort = new Map([
      ["Predications", ["Arel::Predications"]],
      ["Constants", ["Arel::Constants"]],
    ]);
    const f = flattenIncludedMethodInfos(host, "Arel::Attribute", pkg, byShort);
    expect(f.instance.map((m) => m.name).sort()).toEqual(["eq", "null", "true_value"]);
  });

  it("does not propagate a module's own `extend` through `include` chains", () => {
    // Ruby `extend X` affects only the receiver's singleton class. A
    // module that does `extend ActiveSupport::Concern` does NOT donate
    // Concern's methods to a class that does `include` the module.
    // (Rails' "class methods via include" pattern is ASC's nested
    // ClassMethods submodule, folded in by compare.ts upstream.)
    const concern = mod("Concern", ["append_features", "included"]);
    const myConcern = mod("MyConcern", ["instance_helper"]);
    myConcern.extends = ["Concern"];
    const host: ClassInfo = {
      name: "Host",
      file: "host.rb",
      includes: ["MyConcern"],
      extends: [],
      instanceMethods: [],
      classMethods: [],
    };
    const pkg: PackageInfo = {
      classes: {},
      modules: { Concern: concern, MyConcern: myConcern },
    };
    const byShort = new Map([
      ["Concern", ["Concern"]],
      ["MyConcern", ["MyConcern"]],
    ]);
    const f = flattenIncludedMethodInfos(host, "Host", pkg, byShort);
    expect(f.instance.map((m) => m.name).sort()).toEqual(["instance_helper"]);
    expect(f.klass).toEqual([]);
  });

  it("skips modules outside the package without erroring", () => {
    // Comparable, Enumerable etc. live in stdlib — not in our manifest.
    const host: ClassInfo = {
      name: "Range",
      file: "range.rb",
      includes: ["Comparable", "Enumerable"],
      extends: [],
      instanceMethods: [im("first")],
      classMethods: [],
    };
    const pkg: PackageInfo = { classes: {}, modules: {} };
    const f = flattenIncludedMethodInfos(host, "Range", pkg, new Map());
    expect(f.instance.map((m) => m.name)).toEqual(["first"]);
  });

  it("skips included modules whose source file is unported", () => {
    // A module we've explicitly declined to port (matches an UNPORTED_FILES
    // pattern) must not leak its methods onto includers. Mirrors
    // Railties::ControllerRuntime — included into ActionController via an
    // `on_load` block, not into Railtie — which otherwise leaked
    // `initialize`/`process_action` onto the Railtie host.
    const ported = mod("Ported", ["keep_me"]);
    const unported = mod("Promise", ["value", "then"]); // file: promise.rb (unported)
    const host: ClassInfo = {
      name: "Host",
      file: "host.rb",
      includes: ["Ported", "Promise"],
      extends: [],
      instanceMethods: [im("own")],
      classMethods: [],
    };
    const pkg: PackageInfo = {
      classes: {},
      modules: { Ported: ported, Promise: unported },
    };
    const byShort = new Map([
      ["Ported", ["Ported"]],
      ["Promise", ["Promise"]],
    ]);
    const f = flattenIncludedMethodInfos(host, "Host", pkg, byShort, "activerecord");
    expect(f.instance.map((m) => m.name).sort()).toEqual(["keep_me", "own"]);
  });

  it("guards against include cycles between modules", () => {
    const a = mod("A", ["a1"], ["B"]);
    const b = mod("B", ["b1"], ["A"]);
    const host: ClassInfo = {
      name: "Host",
      file: "host.rb",
      includes: ["A"],
      extends: [],
      instanceMethods: [im("h1")],
      classMethods: [],
    };
    const pkg: PackageInfo = { classes: {}, modules: { A: a, B: b } };
    const byShort = new Map([
      ["A", ["A"]],
      ["B", ["B"]],
    ]);
    const f = flattenIncludedMethodInfos(host, "Host", pkg, byShort);
    expect(f.instance.map((m) => m.name).sort()).toEqual(["a1", "b1", "h1"]);
  });

  it("scopes include resolution to host namespace — base Quoting, not adapter siblings", () => {
    // AbstractAdapter includes "Quoting". Ruby resolves to the base
    // ConnectionAdapters::Quoting, NOT to PostgreSQL::Quoting or MySQL::Quoting.
    const baseQuoting = mod("Quoting", ["quote", "quoteColumnName"]);
    const pgQuoting = mod("PostgreSQL::Quoting", ["escapeBytea", "quoteSchemaName"]);
    const mysqlQuoting = mod("MySQL::Quoting", ["unquotedBool"]);
    const host: ClassInfo = {
      name: "AbstractAdapter",
      file: "connection_adapters/abstract_adapter.rb",
      includes: ["Quoting"],
      extends: [],
      instanceMethods: [],
      classMethods: [],
    };
    const pkg: PackageInfo = {
      classes: {},
      modules: {
        "ActiveRecord::ConnectionAdapters::Quoting": baseQuoting,
        "ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting": pgQuoting,
        "ActiveRecord::ConnectionAdapters::MySQL::Quoting": mysqlQuoting,
      },
    };
    const byShort = new Map([
      [
        "Quoting",
        [
          "ActiveRecord::ConnectionAdapters::Quoting",
          "ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting",
          "ActiveRecord::ConnectionAdapters::MySQL::Quoting",
        ],
      ],
    ]);
    const f = flattenIncludedMethodInfos(
      host,
      "ActiveRecord::ConnectionAdapters::AbstractAdapter",
      pkg,
      byShort,
    );
    // Should only get base Quoting methods, NOT PG or MySQL specifics
    expect(f.instance.map((m) => m.name).sort()).toEqual(["quote", "quoteColumnName"]);
  });

  it("scopes include resolution to adapter namespace — adapter-specific Quoting", () => {
    // PostgreSQLAdapter includes "Quoting". Ruby resolves to PostgreSQL::Quoting.
    const baseQuoting = mod("Quoting", ["quote", "quoteColumnName"]);
    const pgQuoting = mod("PostgreSQL::Quoting", ["escapeBytea", "quoteSchemaName"]);
    const host: ClassInfo = {
      name: "PostgreSQLAdapter",
      file: "connection_adapters/postgresql_adapter.rb",
      includes: ["Quoting"],
      extends: [],
      instanceMethods: [],
      classMethods: [],
    };
    const pkg: PackageInfo = {
      classes: {},
      modules: {
        "ActiveRecord::ConnectionAdapters::Quoting": baseQuoting,
        "ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting": pgQuoting,
      },
    };
    const byShort = new Map([
      [
        "Quoting",
        [
          "ActiveRecord::ConnectionAdapters::Quoting",
          "ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting",
        ],
      ],
    ]);
    const f = flattenIncludedMethodInfos(
      host,
      "ActiveRecord::ConnectionAdapters::PostgreSQL::PostgreSQLAdapter",
      pkg,
      byShort,
    );
    // Should resolve to PostgreSQL::Quoting, not the base abstract Quoting
    expect(f.instance.map((m) => m.name).sort()).toEqual(["escapeBytea", "quoteSchemaName"]);
  });
});

describe("resolveEntityByDeclaringFile", () => {
  const entity = (file: string, name = "SchemaStatements"): ClassInfo => ({
    name,
    file,
    includes: [],
    extends: [],
    instanceMethods: [],
    classMethods: [],
  });

  it("returns the sole candidate without consulting the declaring file", () => {
    const only = entity("connection-adapters/abstract/schema-statements.ts");
    expect(resolveEntityByDeclaringFile([only], "connection-adapters/sqlite3/adapter.ts")).toBe(
      only,
    );
  });

  it("returns null when nothing shares the short name", () => {
    expect(resolveEntityByDeclaringFile([], "a.ts", "b.ts")).toBeNull();
  });

  it("follows nothing when the name resolved outside the workspace", () => {
    // `class Cleaner extends Error` binds lib.es5.d.ts, so neither same-named
    // package entity is the parent — and it is not an ambiguity to warn about.
    const a = entity("errors.ts", "Error");
    const b = entity("connection-adapters/errors.ts", "Error");
    const seen: ClassInfo[][] = [];
    expect(
      resolveEntityByDeclaringFile([a, b], "cleaner.ts", "external:", (c) => seen.push(c)),
    ).toBeNull();
    expect(seen).toEqual([]);
  });

  it("binds the dep package's entity for a cross-package edge", () => {
    // `AR::Base extends AM::Model`: activerecord and activemodel both carry a
    // `model.ts`, and only the recorded package separates them.
    const own = entity("model.ts", "Model");
    const dep = entity("model.ts", "Model");
    const pkgOf = (c: ClassInfo) => (c === dep ? "activemodel" : "activerecord");
    expect(
      resolveEntityByDeclaringFile(
        [own, dep],
        "base.ts",
        "pkg:activemodel:model.ts",
        undefined,
        undefined,
        pkgOf,
      ),
    ).toBe(dep);
  });

  it("falls back to the dep package's same-named entity when the file differs", () => {
    // The dist `.d.ts` a cross-package import resolves through can sit at a
    // path the manifest spells differently; the package still separates.
    const dep = entity("core-ext/module.ts", "Module");
    const pkgOf = () => "ruby-compat";
    expect(
      resolveEntityByDeclaringFile(
        [entity("module.ts", "Module"), dep],
        "concern.ts",
        "pkg:ruby-compat/nope.ts".replace("/", ":"),
        undefined,
        undefined,
        (c) => (c === dep ? pkgOf() : "activesupport"),
      ),
    ).toBe(dep);
  });

  it("prefers the candidate whose file the extends clause resolved to", () => {
    // Proximity alone picks the sibling under `postgresql/`; the recorded
    // declaring file says the `extends` actually bound the abstract one.
    const abstract = entity("connection-adapters/abstract/schema-statements.ts");
    const postgresql = entity("connection-adapters/postgresql/schema-statements.ts");
    expect(
      resolveEntityByDeclaringFile(
        [abstract, postgresql],
        "connection-adapters/postgresql/adapter.ts",
        "connection-adapters/abstract/schema-statements.ts",
      ),
    ).toBe(abstract);
  });

  it("falls back to path proximity when no declaring file was recorded", () => {
    const abstract = entity("connection-adapters/abstract/schema-statements.ts");
    const sqlite3 = entity("connection-adapters/sqlite3/schema-statements.ts");
    expect(
      resolveEntityByDeclaringFile([abstract, sqlite3], "connection-adapters/sqlite3/adapter.ts"),
    ).toBe(sqlite3);
  });

  it("falls back to path proximity when the declaring file matches no candidate", () => {
    const abstract = entity("connection-adapters/abstract/schema-statements.ts");
    const sqlite3 = entity("connection-adapters/sqlite3/schema-statements.ts");
    expect(
      resolveEntityByDeclaringFile(
        [abstract, sqlite3],
        "connection-adapters/sqlite3/adapter.ts",
        "some/other/package/schema-statements.ts",
      ),
    ).toBe(sqlite3);
  });

  it("skips the child's own file when scoring proximity", () => {
    // A class and its same-named parent can't share a file, so a candidate at
    // the child's path is the child itself — picking it would loop.
    const self = entity("connection-adapters/sqlite3/adapter.ts");
    const parent = entity("connection-adapters/abstract/adapter.ts");
    expect(
      resolveEntityByDeclaringFile([self, parent], "connection-adapters/sqlite3/adapter.ts"),
    ).toBe(parent);
  });

  it("resolves to nothing when no candidate shares a leading segment with the child", () => {
    const http = entity("http/request.ts", "Request");
    const csp = entity("http/content-security-policy.ts", "Request");
    expect(resolveEntityByDeclaringFile([http, csp], "testing/test-request.ts")).toBeNull();
  });

  it("does not rank a dep package's same-pathed candidate against a local one", () => {
    const dep = entity("attribute-methods/dirty.ts", "ClassMethods");
    const own = entity("attribute-methods/write.ts", "ClassMethods");
    expect(
      resolveEntityByDeclaringFile(
        [dep, own],
        "attribute-methods/read.ts",
        undefined,
        undefined,
        (c) => Object.is(c, dep),
      ),
    ).toBe(own);
  });

  it("still resolves a dep candidate that is the only one in the running", () => {
    const self = entity("type/text.ts", "StringType");
    const dep = entity("type/string.ts", "StringType");
    expect(
      resolveEntityByDeclaringFile([self, dep], "type/text.ts", undefined, undefined, (c) =>
        Object.is(c, dep),
      ),
    ).toBe(dep);
  });

  it("reports the unseparated candidates through onAmbiguous", () => {
    const http = entity("http/request.ts", "Request");
    const csp = entity("http/content-security-policy.ts", "Request");
    const seen: string[][] = [];
    resolveEntityByDeclaringFile([http, csp], "testing/test-request.ts", undefined, (cands) =>
      seen.push(cands.map((c) => c.file ?? "")),
    );
    expect(seen).toEqual([["http/request.ts", "http/content-security-policy.ts"]]);
  });

  it("still picks a winner when a tie is broken at a positive score", () => {
    const sqlite3 = entity("connection-adapters/sqlite3/schema-statements.ts");
    const abstract = entity("connection-adapters/abstract/schema-statements.ts");
    const stray = entity("model-schema.ts");
    expect(
      resolveEntityByDeclaringFile(
        [stray, sqlite3, abstract],
        "connection-adapters/sqlite3/adapter.ts",
      ),
    ).toBe(sqlite3);
  });
});

describe("resolveModuleName", () => {
  it("disambiguates a duplicated short name by namespace, needing no declaring file", () => {
    // The Ruby-side counterpart of `resolveEntityByDeclaringFile`: same
    // `SchemaStatements` collision across sibling adapters, resolved by the
    // enclosing namespace the way Ruby's own constant lookup does. This is why
    // the include-graph walks (`buildModuleIncluderFqns`,
    // `flattenIncludedMethodInfos`, extra-surface's `walkMixin`) don't take a
    // declaring-file hint.
    const byShort = new Map([
      [
        "SchemaStatements",
        [
          "AR::ConnectionAdapters::SchemaStatements",
          "AR::ConnectionAdapters::PostgreSQL::SchemaStatements",
          "AR::ConnectionAdapters::SQLite3::SchemaStatements",
        ],
      ],
    ]);
    expect(
      resolveModuleName(
        "SchemaStatements",
        "AR::ConnectionAdapters::SQLite3::SQLite3Adapter",
        byShort,
      ),
    ).toEqual("AR::ConnectionAdapters::SQLite3::SchemaStatements");
  });

  it("returns the single candidate unchanged", () => {
    const byShort = new Map([["Quoting", ["AR::ConnectionAdapters::Quoting"]]]);
    expect(
      resolveModuleName("Quoting", "AR::ConnectionAdapters::AbstractAdapter", byShort),
    ).toEqual("AR::ConnectionAdapters::Quoting");
  });

  it("falls back to the verbatim qualified name when nothing matches", () => {
    expect(resolveModuleName("Foo::Bar", "Baz::Qux", new Map())).toEqual("Foo::Bar");
  });

  it("resolves a partially-qualified name through the enclosing namespace", () => {
    const byShort = new Map([["Quoting", ["AR::ConnectionAdapters::PostgreSQL::Quoting"]]]);
    expect(
      resolveModuleName(
        "PostgreSQL::Quoting",
        "AR::ConnectionAdapters::PostgreSQLAdapter",
        byShort,
      ),
    ).toEqual("AR::ConnectionAdapters::PostgreSQL::Quoting");
  });

  it("returns a fully-qualified name that already matches a known module", () => {
    const byShort = new Map([
      ["Quoting", ["AR::ConnectionAdapters::PostgreSQL::Quoting", "Other::Quoting"]],
    ]);
    expect(
      resolveModuleName("Other::Quoting", "AR::ConnectionAdapters::PostgreSQLAdapter", byShort),
    ).toEqual("Other::Quoting");
  });

  it("prefers the nearest namespace prefix over a top-level qualified match", () => {
    const byShort = new Map([
      ["Quoting", ["PostgreSQL::Quoting", "AR::ConnectionAdapters::PostgreSQL::Quoting"]],
    ]);
    expect(
      resolveModuleName(
        "PostgreSQL::Quoting",
        "AR::ConnectionAdapters::PostgreSQLAdapter",
        byShort,
      ),
    ).toEqual("AR::ConnectionAdapters::PostgreSQL::Quoting");
  });

  it("returns the verbatim qualified name when no namespace prefix matches", () => {
    const byShort = new Map([["Quoting", ["Somewhere::Else::Quoting"]]]);
    expect(resolveModuleName("PostgreSQL::Quoting", "AR::Base", byShort)).toEqual(
      "PostgreSQL::Quoting",
    );
  });

  it("strips a leading :: and resolves top-level, ignoring nearer candidates", () => {
    // `include ::Foo` is absolute: it must not bind to the lexically nearer
    // `Z::Foo` the unqualified form would pick.
    const byShort = new Map([["Foo", ["Z::Foo", "Foo"]]]);
    expect(resolveModuleName("::Foo", "Z::Bar", byShort)).toEqual("Foo");
  });

  it("strips a leading :: from a qualified absolute name", () => {
    expect(resolveModuleName("::Foo::Bar", "Baz::Qux", new Map())).toEqual("Foo::Bar");
  });

  it("returns the top-level reading when context has no prefix match", () => {
    // Ruby binds one constant, never every same-named candidate: handing back
    // both would give `Z::Bar` X::Foo's *and* Y::Foo's methods as expected
    // surface, and both modules' includer files as legal homes for them.
    const byShort = new Map([["Foo", ["X::Foo", "Y::Foo"]]]);
    expect(resolveModuleName("Foo", "Z::Bar", byShort)).toEqual("Foo");
  });

  it("binds the nearest enclosing candidate or top-level, never an unrelated sibling", () => {
    // Whatever the context, the binding is the innermost enclosing namespace
    // that defines `Foo`, else top-level `Foo` — never a candidate the context
    // does not enclose. `Y::Foo` is unreachable from every context here.
    const byShort = new Map([["Foo", ["X::Foo", "Y::Foo", "X::Y::Foo"]]]);
    expect(resolveModuleName("Foo", "X::Y::Bar", byShort)).toEqual("X::Y::Foo");
    expect(resolveModuleName("Foo", "X::Bar", byShort)).toEqual("X::Foo");
    expect(resolveModuleName("Foo", "Z::Bar", byShort)).toEqual("Foo");
    expect(resolveModuleName("Foo", "A::B::C::D", byShort)).toEqual("Foo");
  });

  it("prefers nearest namespace prefix — abstract base wins over sibling adapter", () => {
    const candidates = [
      "AR::ConnectionAdapters::Quoting",
      "AR::ConnectionAdapters::PostgreSQL::Quoting",
      "AR::ConnectionAdapters::MySQL::Quoting",
    ];
    const byShort = new Map([["Quoting", candidates]]);
    const result = resolveModuleName("Quoting", "AR::ConnectionAdapters::AbstractAdapter", byShort);
    expect(result).toEqual("AR::ConnectionAdapters::Quoting");
  });

  it("prefers adapter-specific namespace when including class is in that namespace", () => {
    const candidates = [
      "AR::ConnectionAdapters::Quoting",
      "AR::ConnectionAdapters::PostgreSQL::Quoting",
    ];
    const byShort = new Map([["Quoting", candidates]]);
    const result = resolveModuleName(
      "Quoting",
      "AR::ConnectionAdapters::PostgreSQL::PostgreSQLAdapter",
      byShort,
    );
    expect(result).toEqual("AR::ConnectionAdapters::PostgreSQL::Quoting");
  });

  it("binds a class's own nested module over an identically-named sibling's", () => {
    // `class Rack::Request; include Helpers; end` where both Request and
    // Response nest a `Helpers`: Ruby binds Request's.
    const byShort = new Map([["Helpers", ["Rack::Request::Helpers", "Rack::Response::Helpers"]]]);
    expect(resolveModuleName("Helpers", "Rack::Request", byShort)).toEqual(
      "Rack::Request::Helpers",
    );
    expect(resolveModuleName("Helpers", "Rack::Response::Raw", byShort)).toEqual(
      "Rack::Response::Helpers",
    );
  });
});

describe("buildModuleIncluderFqns", () => {
  function entity(name: string, includes: string[] = [], extendsList: string[] = []): ClassInfo {
    return {
      name: name.split("::").pop()!,
      file: `${name.split("::").pop()!.toLowerCase()}.rb`,
      includes,
      extends: extendsList,
      instanceMethods: [],
      classMethods: [],
    };
  }

  const byShort = new Map([
    ["Helpers", ["Rack::Request::Helpers", "Rack::Response::Helpers"]],
    ["Env", ["Rack::Request::Env"]],
  ]);

  it("registers an includer only against the module Ruby's lookup binds", () => {
    // Regression: resolving unqualified names against the raw short-name map
    // registered Rack::Request as an includer of Rack::Response::Helpers,
    // which made response.ts an implementation site for Request's headers.
    const graph = buildModuleIncluderFqns(
      [
        { fqn: "Rack::Request", info: entity("Rack::Request", ["Env", "Helpers"]) },
        { fqn: "Rack::Response", info: entity("Rack::Response", ["Helpers"]) },
      ],
      byShort,
    );
    expect([...(graph.get("Rack::Request::Helpers") ?? [])]).toEqual(["Rack::Request"]);
    expect([...(graph.get("Rack::Response::Helpers") ?? [])]).toEqual(["Rack::Response"]);
    expect([...(graph.get("Rack::Request::Env") ?? [])]).toEqual(["Rack::Request"]);
  });

  it("registers extends alongside includes and keeps unknown names verbatim", () => {
    const graph = buildModuleIncluderFqns(
      [{ fqn: "Rack::Request", info: entity("Rack::Request", ["Helpers"], ["Comparable"]) }],
      byShort,
    );
    expect([...(graph.get("Comparable") ?? [])]).toEqual(["Rack::Request"]);
    expect(graph.has("Rack::Response::Helpers")).toBe(false);
  });

  it("registers a boot-time prepend as an include edge", () => {
    const fixture = {
      ...entity("ActiveRecord::Fixture"),
      bootMixins: [
        { kind: "prepend" as const, names: ["ActiveRecord::Encryption::EncryptedFixtures"] },
      ],
    };
    const graph = buildModuleIncluderFqns(
      [{ fqn: "ActiveRecord::Fixture", info: fixture }],
      byShort,
    );
    expect([...(graph.get("ActiveRecord::Encryption::EncryptedFixtures") ?? [])]).toEqual([
      "ActiveRecord::Fixture",
    ]);
  });
});

describe("betterClaim", () => {
  const claim = (self: string, candidate: number, conventional: boolean): TsMemberClaim => ({
    self,
    candidate,
    conventional,
  });

  it("prefers the primary spelling, then the conventional file, then the earlier claim", () => {
    const fallback = claim("a.rb#content_for?", 1, true);
    const primary = claim("b.rb#content_for", 0, false);
    const conventional = claim("c.rb#content_for", 0, true);
    const later = claim("d.rb#content_for", 0, true);
    expect(betterClaim(undefined, fallback)).toBe(fallback);
    expect(betterClaim(fallback, primary)).toBe(primary);
    expect(betterClaim(primary, fallback)).toBe(primary);
    expect(betterClaim(primary, conventional)).toBe(conventional);
    expect(betterClaim(conventional, primary)).toBe(conventional);
    expect(betterClaim(conventional, later)).toBe(conventional);
  });

  it("leaves one Ruby member scored against each TS member, whichever arm claimed it", () => {
    const claims = new TsMemberClaims();
    const entries = [
      claim("a.rb#delete", 1, true),
      claim("misplaced.rb#delete", 0, false),
      claim("mixin.rb#delete", 0, true),
      claim("a.rb#name", 0, true),
      claim("a.rb#name=", 0, true),
    ];
    const claimedBy = entries.map((entry) => {
      const member = entry.self.split("#")[1].replace("=", "");
      return claims.claim("base.ts", member, entry);
    });
    expect(claimedBy.map((other) => other())).toEqual([
      "mixin.rb#delete",
      "mixin.rb#delete",
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("dedupeRubyMethodInto", () => {
  function rm(name: string): MethodInfo {
    return {
      name,
      visibility: "public",
      params: [],
      isStatic: false,
      file: "x.rb",
      line: 1,
    };
  }

  it("carries the extractor's class_attribute note onto the seen entry", () => {
    // The accessor arm of the compare loop reads it to credit an
    // `mattr_accessor` reader through its `setX` writer.
    const seen = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(
      seen,
      { ...rm("parse_json_times"), notes: "class_attribute" },
      "ActiveSupport",
    );
    expect(seen.get("parse_json_times")!.notes).toBe("class_attribute");
  });

  it("retains distinct Ruby methods even when their first TS candidates collide", () => {
    // Regression: previous dedup keyed on the first TS candidate, so
    // `is_number?` and `number?` (both → "isNumber") collapsed silently.
    // Keying by Ruby name keeps them as two distinct expected entries.
    const seen = new Map<string, { rubyName: string; rubyModule: string }>();
    dedupeRubyMethodInto(seen, rm("is_number?"), "ActiveModel::Validations::Numericality");
    dedupeRubyMethodInto(seen, rm("number?"), "ActiveModel::Validations::Numericality");
    expect([...seen.values()].map((v) => v.rubyName).sort()).toEqual(["is_number?", "number?"]);
  });

  it("still dedups true repeats of the same Ruby method (e.g. subclass overrides)", () => {
    // Multiple subclasses in one file overriding `invert` should count
    // once — the original behavior the dedup was designed for.
    const seen = new Map<string, { rubyName: string; rubyModule: string }>();
    dedupeRubyMethodInto(seen, rm("invert"), "Foo::A");
    dedupeRubyMethodInto(seen, rm("invert"), "Foo::B");
    dedupeRubyMethodInto(seen, rm("invert"), "Foo::C");
    expect(seen.size).toBe(1);
    // First insertion wins, so the FQN points at the first observer.
    expect([...seen.values()][0]).toEqual({
      level: "instance",
      rubyName: "invert",
      rubyModule: "Foo::A",
      definedInFile: "x.rb",
      generated: true,
    });
  });
  it("marks a name generated only where every class of the file generates it", () => {
    const def = { ...rm("constraints"), bodyDigest: "d" };
    for (const entries of [
      [rm("constraints"), def],
      [def, rm("constraints")],
    ]) {
      const seen = new Map<string, SeenRubyMethod>();
      entries.forEach((entry, i) => dedupeRubyMethodInto(seen, entry, `Foo${i}`));
      expect([...seen.values()].map((m) => m.generated)).toEqual([false]);
    }
  });
  it("marks a macro-defined entry, and no `def`", () => {
    expect(isGeneratedEntry(rm("name"))).toBe(true);
    expect(isGeneratedEntry({ ...rm("year"), looped: true, bodyDigest: "d" })).toBe(true);
    expect(isGeneratedEntry({ ...rm("gen"), bodyDigest: "d" })).toBe(false);
    expect(isGeneratedEntry({ ...rm("name"), bodyDigest: "d" })).toBe(false);
  });
  it("expects a copy hook only where its package is enrolled", () => {
    const enrolled = [...PROTOCOL_DEFINITION_ENROLLED_PACKAGES][0];
    const scored = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(scored, rm("initialize_dup"), "Foo", "x.rb", false, enrolled);
    expect([...scored.keys()]).toEqual(["initialize_dup"]);
    const skipped = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(skipped, rm("initialize_dup"), "Foo", "x.rb", false, "website");
    expect(skipped.size).toBe(0);
  });

  it("expects then everywhere but the file its scoped skip names", () => {
    const scored = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(scored, rm("then"), "Arel::Nodes::Case", "nodes/case.rb");
    expect([...scored.keys()]).toEqual(["then"]);
    const skipped = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(skipped, rm("then"), "ActiveRecord::Relation", "relation.rb");
    expect(skipped.size).toBe(0);
  });

  it("keeps a class method and an instance method of one name as two rows", () => {
    const seen = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(seen, rm("attribute_method?"), "ActiveRecord::AttributeMethods");
    dedupeRubyMethodInto(
      seen,
      rm("attribute_method?"),
      "ActiveRecord::AttributeMethods",
      undefined,
      true,
    );
    expect([...seen.keys()]).toEqual(["attribute_method?", "self.attribute_method?"]);
    expect([...seen.values()].map((v) => v.level)).toEqual(["instance", "class"]);
  });

  it("scores a ClassMethods fold once, whether seen on the parent or the submodule", () => {
    const seen = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(seen, rm("bar"), "Foo", undefined, true);
    dedupeRubyMethodInto(seen, rm("bar"), "Foo::ClassMethods");
    expect([...seen.keys()]).toEqual([rubyLevelKey("class", "bar")]);
  });

  it("scores an `extend self` module's method once", () => {
    const seen = new Map<string, SeenRubyMethod>();
    dedupeRubyMethodInto(seen, rm("foo"), "Mod");
    dedupeRubyMethodInto(seen, rm("foo"), "Mod");
    expect([...seen.keys()]).toEqual(["foo"]);
    expect(seen.get("foo")!.level).toBe("instance");
  });

  it("expects a scoped skip that names its TS spellings, keeping a bare scoped skip dropped", () => {
    const seen = new Map<string, SeenRubyMethod>();
    const file = "core_ext/module/attr_internal.rb";
    dedupeRubyMethodInto(seen, rm("attr_internal_naming_format"), "Module", file);
    dedupeRubyMethodInto(seen, rm("attr_internal_define"), "Module", file);
    expect([...seen.keys()]).toEqual(["attr_internal_naming_format"]);
    expect(seen.get("attr_internal_naming_format")!.tsMirrorNames).toEqual([
      "getAttrInternalNamingFormat",
      "setAttrInternalNamingFormat",
    ]);
  });
});

describe("tsDeclaresOnLevel", () => {
  const owners = (...o: string[]) => new Set(o);

  it("lets a static satisfy only the class row", () => {
    expect(tsDeclaresOnLevel("class", owners("Base"), owners("Base"), undefined)).toBe("seat");
    expect(
      tsDeclaresOnLevel("instance", owners("Base"), owners("Base"), undefined),
    ).toBeUndefined();
  });

  it("lets an instance member satisfy only the instance row", () => {
    expect(tsDeclaresOnLevel("instance", owners("Base"), undefined, owners("Base"))).toBe("seat");
    expect(tsDeclaresOnLevel("class", owners("Base"), undefined, owners("Base"))).toBeUndefined();
  });

  it("reads a top-level function as seat-neutral", () => {
    expect(tsDeclaresOnLevel("class", owners(""), undefined, undefined)).toBe("neutral");
    expect(tsDeclaresOnLevel("instance", owners(""), undefined, undefined)).toBe("neutral");
  });

  it("prefers a seat declaration over a neutral one", () => {
    expect(tsDeclaresOnLevel("class", owners("", "Base"), owners("Base"), undefined)).toBe("seat");
  });

  it("lets one owner declaring both seats satisfy both rows", () => {
    const both = owners("Migration");
    expect(tsDeclaresOnLevel("class", both, both, both)).toBe("seat");
    expect(tsDeclaresOnLevel("instance", both, both, both)).toBe("seat");
    expect(tsDeclaresOnLevel("class", owners("Other"), both, both)).toBe("neutral");
  });

  it("keeps a ClassMethods / InstanceMethods grouping on its named seat", () => {
    const grouping = owners("ClassMethods", "InstanceMethods");
    expect(tsOwnerOnBothSeats("ClassMethods", grouping, grouping)).toBe(false);
    expect(tsOwnerOnBothSeats("InstanceMethods", grouping, grouping)).toBe(false);
    expect(tsDeclaresOnLevel("instance", owners("ClassMethods"), grouping, grouping)).toBe(
      undefined,
    );
    expect(tsDeclaresOnLevel("class", owners("InstanceMethods"), grouping, grouping)).toBe(
      undefined,
    );
  });
});

describe("includerAdmitsOnLevel", () => {
  const owners = (...o: string[]) => new Set(o);

  it("rejects an includer member on the opposite seat", () => {
    const declared = tsDeclaresOnLevel("class", owners("Base"), undefined, owners("Base"));
    expect(includerAdmitsOnLevel(declared, false)).toBe(false);
  });

  it("rejects a seat-neutral re-export of the port the other row already holds", () => {
    const declared = tsDeclaresOnLevel("class", owners(""), undefined, undefined);
    expect(includerAdmitsOnLevel(declared, true)).toBe(false);
  });

  it("admits an includer member on the row's own seat", () => {
    const declared = tsDeclaresOnLevel("class", owners("Base"), owners("Base"), undefined);
    expect(includerAdmitsOnLevel(declared, true)).toBe(true);
  });

  it("admits a seat-neutral includer member no other row holds", () => {
    expect(
      includerAdmitsOnLevel(tsDeclaresOnLevel("class", owners(""), undefined, undefined), false),
    ).toBe(true);
  });
});

describe("rubyBodyKey", () => {
  it("keeps a folded ClassMethods body apart from the same owner's instance body", () => {
    const owner = "ActiveRecord::AttributeMethods";
    const bodies = new Map<string, string>();
    bodies.set(rubyBodyKey(owner, "class", "attribute_method?"), "attribute_methods.rb:224");
    bodies.set(rubyBodyKey(owner, "instance", "attribute_method?"), "attribute_methods.rb:499");
    expect(bodies.get(rubyBodyKey(owner, "class", "attribute_method?"))).toBe(
      "attribute_methods.rb:224",
    );
    expect(bodies.get(rubyBodyKey(owner, "instance", "attribute_method?"))).toBe(
      "attribute_methods.rb:499",
    );
  });
});

describe("rubyFileHasTsCounterpart", () => {
  it("is true when the mirrored TS file exists", () => {
    expect(rubyFileHasTsCounterpart(true, null)).toBe(true);
  });

  it("is true when the port landed in the sibling file the misplaced vote found", () => {
    expect(rubyFileHasTsCounterpart(false, "core-ext/object/blank.ts")).toBe(true);
  });

  it("is false for a Ruby file with no port anywhere, so its members cannot be credited cross-file", () => {
    expect(rubyFileHasTsCounterpart(false, null)).toBe(false);
  });
});

describe("selectMisplacedFile", () => {
  function hits(...entries: [string, number][]): Map<string, number> {
    return new Map(entries);
  }

  it("returns null when no file has any hits", () => {
    expect(selectMisplacedFile(hits(), 10)).toBeNull();
  });

  it("returns null below the absolute hit floor", () => {
    // 2 hits, 2 expected methods → 100% coverage and 2× over zero
    // runner-up, but absolute floor is MISPLACED_MIN_HITS=3.
    expect(selectMisplacedFile(hits(["a.ts", 2]), 2)).toBeNull();
    expect(MISPLACED_MIN_HITS).toBe(3);
  });

  it("returns null when coverage is below 50%", () => {
    // 3 hits but ruby file has 7 methods → 43% coverage. This is the
    // exact `deprecator.rb ↦ migration.ts` false-positive shape.
    expect(selectMisplacedFile(hits(["migration.ts", 3]), 7)).toBeNull();
  });

  it("returns null when leader is not 2× the runner-up", () => {
    // 3 hits leader, 2 hits runner-up → leader < 2×, ambiguous.
    const result = selectMisplacedFile(hits(["a.ts", 3], ["b.ts", 2]), 6);
    expect(result).toBeNull();
  });

  it("returns the cluster file when all three thresholds pass", () => {
    // 5 hits in app-generator.ts out of 8 expected methods → 62%
    // coverage, ≥3 absolute, runner-up only 1.
    const result = selectMisplacedFile(hits(["app-generator.ts", 5], ["other.ts", 1]), 8);
    expect(result).toBe("app-generator.ts");
  });

  it("picks the file with the highest count when several are tied at low values", () => {
    // Pure tie at the noise floor → still null because no separation.
    const result = selectMisplacedFile(hits(["a.ts", 3], ["b.ts", 3], ["c.ts", 3]), 6);
    expect(result).toBeNull();
  });

  it("never resolves onto the package barrel", () => {
    // The barrel re-exports the whole package, so it out-hits every real file
    // and would clear all three thresholds. It is a re-export site, not a port
    // location — PR #6225's `acts_like.rb ↦ activesupport/lib/index.ts`.
    expect(selectMisplacedFile(hits(["index.ts", 8], ["a.ts", 1]), 10)).toBeNull();
  });

  it("lets a real cluster win once the barrel is dropped from the vote", () => {
    // Without the exclusion the barrel takes it at 9; with it, object.ts is the
    // leader and its runner-up is the noise floor, not the barrel.
    const result = selectMisplacedFile(hits(["index.ts", 9], ["object.ts", 6], ["b.ts", 1]), 10);
    expect(result).toBe("object.ts");
  });

  it("keeps a directory barrel in the vote", () => {
    // Only the package-src root `index.ts` is a pure re-export site; nested
    // `.../index.ts` files (encryption/index.ts) carry ported bodies.
    const result = selectMisplacedFile(hits(["encryption/index.ts", 6], ["b.ts", 1]), 10);
    expect(result).toBe("encryption/index.ts");
  });

  it("never clusters a bucket registered as a name collision", () => {
    // Only-shrink registry: `activesupport:deprecation/deprecators.rb` left it
    // when `deprecation/deprecators.ts` landed.
    expect(NAME_COLLISION_CLUSTERS.has("activesupport:deprecation/deprecators.rb")).toBe(false);
    expect(NAME_COLLISION_CLUSTERS.has("actionview:dependency_tracker/ruby_tracker.rb")).toBe(
      false,
    );
    expect(NAME_COLLISION_CLUSTERS.size).toBe(0);
  });

  it("leaves an unregistered bucket's cluster alone", () => {
    expect(
      selectMisplacedFile(
        hits(["deprecation.ts", 6], ["b.ts", 1]),
        10,
        "activesupport:deprecation/behaviors.rb",
      ),
    ).toBe("deprecation.ts");
  });

  it("accepts a clear leader even with multiple low-hit competitors", () => {
    // 6/10 hits in winner, scattered noise elsewhere.
    const result = selectMisplacedFile(
      hits(["winner.ts", 6], ["a.ts", 1], ["b.ts", 1], ["c.ts", 1]),
      10,
    );
    expect(result).toBe("winner.ts");
  });
});

describe("buildEntitiesByName", () => {
  it("includes entities from the current package", () => {
    const base = cls("packages/activerecord/lib/base.ts", "Base");
    const ts = makeManifest({ activerecord: { classes: { Base: base } } });
    const map = buildEntitiesByName("activerecord", ts);
    expect(map.get("Base")).toContain(base);
  });

  it("includes entities from @blazetrails/* dep packages when package.json lists them", () => {
    // activerecord depends on activemodel; Model lives in activemodel.
    const model = cls("packages/activemodel/lib/model.ts", "Model");
    model.instanceMethods = [method("attributes")];

    const base = cls("packages/activerecord/lib/base.ts", "Base");
    base.superclass = "Model";

    const ts = makeManifest({
      activerecord: { classes: { Base: base } },
      activemodel: { classes: { Model: model } },
    });

    // activerecord's real package.json includes @blazetrails/activemodel,
    // so buildEntitiesByName should pull in Model from activemodel.
    const map = buildEntitiesByName("activerecord", ts);
    const modelCandidates = map.get("Model") ?? [];
    expect(modelCandidates).toContain(model);
  });

  it("does not add dep-package entities for a package with no blazetrails deps (e.g. activesupport)", () => {
    const concern = cls("packages/activesupport/lib/concern.ts", "Concern");
    const ts = makeManifest({
      activesupport: { classes: { Concern: concern } },
      activemodel: { classes: { Model: cls("packages/activemodel/lib/model.ts", "Model") } },
    });

    const map = buildEntitiesByName("activesupport", ts);
    // activesupport's package.json has no @blazetrails/* deps, so Model must not appear.
    expect(map.has("Model")).toBe(false);
  });

  it("excludes __fixtures__ and tsc-wrapper stubs so they don't shadow real dep-package entities", () => {
    // activerecord tsc-wrapper fixtures contain a stub Model with 1 method;
    // the real Model in activemodel has many methods. Fixtures must be skipped.
    const stubModel = cls("tsc-wrapper/__fixtures__/base.ts", "Model");
    stubModel.instanceMethods = [method("stub")];
    const realModel = cls("model.ts", "Model");
    realModel.instanceMethods = [method("attributes"), method("readAttribute")];

    const ts = makeManifest({
      activerecord: { classes: { StubModel: stubModel } },
      activemodel: { classes: { Model: realModel } },
    });

    const map = buildEntitiesByName("activerecord", ts);
    const candidates = map.get("Model") ?? [];
    expect(candidates).toContain(realModel);
    expect(candidates).not.toContain(stubModel);
  });

  it("current-package entities appear before dep-package entities (same name)", () => {
    const localModel = cls("packages/activerecord/lib/model.ts", "Model");
    const depModel = cls("packages/activemodel/lib/model.ts", "Model");
    const ts = makeManifest({
      activerecord: { classes: { LocalModel: localModel } },
      activemodel: { classes: { Model: depModel } },
    });
    // Override localModel name so both share the key "Model"
    localModel.name = "Model";

    const map = buildEntitiesByName("activerecord", ts);
    const candidates = map.get("Model") ?? [];
    // Local should be first (added first due to current-package priority)
    expect(candidates[0]).toBe(localModel);
  });
});

describe("blazetrailsDepKeys", () => {
  it("keeps a package that shares its dir with a test-support package", () => {
    // `@blazetrails/activerecord` maps to both `activerecord` and
    // `activerecord-test-support`; the lib package must survive the split.
    expect(blazetrailsDepKeys("trailties")).toContain("activerecord");
  });

  it("never exposes a test-support package to its siblings", () => {
    for (const pkg of ["trailties", "activerecord", "actioncontroller"]) {
      expect(blazetrailsDepKeys(pkg)).not.toContain("activerecord-test-support");
    }
  });

  it("gives a test-support package its container as a dep", () => {
    // The helpers live in the container's npm package, so it is never listed
    // in package.json — without this, FakeAdapter's superclass resolves to
    // nothing.
    expect(blazetrailsDepKeys("activerecord-test-support")).toContain("activerecord");
  });
});

describe("suppressTaggedCalls", () => {
  it("drops a flagged call the declaration tags and records it as used", () => {
    const used = new Set<string>();
    const kept = suppressTaggedCalls(
      ["synchronize → synchronize", "reload → reload"],
      new Set(["synchronize"]),
      used,
    );
    expect(kept).toEqual(["reload → reload"]);
    expect([...used]).toEqual(["synchronize"]);
  });

  it("does not silence a call the tag does not name", () => {
    const used = new Set<string>();
    expect(suppressTaggedCalls(["reload → reload"], new Set(["synchronize"]), used)).toEqual([
      "reload → reload",
    ]);
    expect([...used]).toEqual([]);
  });
});

describe("memberNamesOf", () => {
  it("unions the signatures and calls of a package's members under each name", () => {
    const save = (params: string[], over: object) => ({ name: "save", params, ...over });
    const info = {
      classes: {
        A: { instanceMethods: [save(["a"], { calls: ["run", "!hide"] })], classMethods: [] },
      },
      modules: { M: { instanceMethods: [], classMethods: [save(["b"], { aliasParams: ["c"] })] } },
      fileFunctions: {
        "a.ts": [save(["d"], { file: "test-helpers/a.ts", calls: ["help"] }), { name: "hidden" }],
      },
    } as unknown as PackageInfo;
    const names = memberNamesOf(info, (m) => m.name !== "hidden");
    expect([...names.params]).toEqual([["save", [["a"], ["b"], ["c"]]]]);
    expect([...names.calls]).toEqual([["save", new Set(["run", "help"])]]);
    expect([...names.negatedCalls]).toEqual([["save", new Set(["hide"])]]);
  });
});

describe("recordTaggedCalls", () => {
  it("records a tag on the package under comparison", () => {
    const byFileName = new Map<string, Map<string, Map<string, Map<string, string>>>>();
    recordTaggedCalls(byFileName, "gem-version.ts", "gemVersion", "", ["new"], {
      new: "PERMANENT",
    });
    expect(byFileName.get("gem-version.ts")?.get("gemVersion")?.get("")?.get("new")).toBe(
      "PERMANENT",
    );
  });
});

describe("applyCallTags", () => {
  it("suppresses an order-only flag the declaration tags", () => {
    const used = new Set<string>();
    const applied = applyCallTags(
      ["order:columns,createTable → createTable,columns"],
      new Map([["order:columns,createTable", "PERMANENT: the block cannot await."]]),
      used,
    );
    expect(applied.kept).toEqual([]);
    expect(applied.suppressed).toEqual([
      { call: "order:columns,createTable", reason: "PERMANENT: the block cannot await." },
    ]);
    expect([...used]).toEqual(["order:columns,createTable"]);
  });

  it("suppresses a dropped-call flag and leaves an untagged order flag standing", () => {
    const used = new Set<string>();
    const applied = applyCallTags(
      ["synchronize → synchronize", "order:a,b → b,a"],
      new Map([["synchronize", "PERMANENT: no threads."]]),
      used,
    );
    expect(applied.kept).toEqual(["order:a,b → b,a"]);
    expect(applied.suppressed.map((s) => s.call)).toEqual(["synchronize"]);
  });
});

describe("staleCallTags", () => {
  const tags = new Map([
    [
      "relation.ts",
      new Map([
        [
          "load",
          new Map([
            [
              "Relation",
              new Map([
                ["synchronize", "PERMANENT — receipt."],
                ["reload", "PERMANENT — receipt."],
              ]),
            ],
          ]),
        ],
      ]),
    ],
  ]);

  it("reports a tag whose call no longer flags on a compared method", () => {
    const used = new Map([
      [callTagKey("relation.ts", "Relation", "load"), new Set(["synchronize"])],
    ]);
    expect(staleCallTags(tags, used)).toEqual([
      {
        tsFile: "relation.ts",
        tsClass: "Relation",
        tsDeclFile: undefined,
        tsName: "load",
        call: "reload",
      },
    ]);
  });

  it("reports nothing while every tag still suppresses", () => {
    const used = new Map([
      [callTagKey("relation.ts", "Relation", "load"), new Set(["synchronize", "reload"])],
    ]);
    expect(staleCallTags(tags, used)).toEqual([]);
  });

  it("stays silent about a method no matched pair compared", () => {
    expect(staleCallTags(tags, new Map())).toEqual([]);
  });

  it("reports a @missingRailsArgs tag stale once its declaration's only tagged call stops mismatching", () => {
    const argTags = new Map([
      [
        "join-table.ts",
        new Map([["joinTableName", new Map([["", new Map([["derive_join_table_name", ""]])]])]]),
      ],
    ]);
    const used = new Map<string, Set<string>>();
    const key = callTagKey("join-table.ts", "*", "joinTableName");
    seedComparedTagKey(used, argTags.get("join-table.ts")!.get("joinTableName")!.get(""), key);
    expect(staleCallTags(argTags, used)).toEqual([
      {
        tsFile: "join-table.ts",
        tsClass: "",
        tsDeclFile: undefined,
        tsName: "joinTableName",
        call: "derive_join_table_name",
      },
    ]);
  });

  it("keys tags to their own file, so a same-named method elsewhere is untouched", () => {
    const twoFiles = new Map([
      [
        "relation.ts",
        new Map([
          ["load", new Map([["Relation", new Map([["synchronize", "PERMANENT — receipt."]])]])],
        ]),
      ],
      [
        "core.ts",
        new Map([
          ["load", new Map([["Core", new Map([["synchronize", "PERMANENT — receipt."]])]])],
        ]),
      ],
    ]);
    const used = new Map([[callTagKey("core.ts", "Core", "load"), new Set<string>()]]);
    expect(staleCallTags(twoFiles, used)).toEqual([
      {
        tsFile: "core.ts",
        tsClass: "Core",
        tsDeclFile: undefined,
        tsName: "load",
        call: "synchronize",
      },
    ]);
  });

  it("carries the declaring file when the class was split into a subdirectory", () => {
    const declFiles = new Map([
      ["cache.ts", new Map([["read", new Map([["Store", "cache/store.ts"]])]])],
    ]);
    const split = new Map([
      [
        "cache.ts",
        new Map([
          ["read", new Map([["Store", new Map([["instrument", "PERMANENT — receipt."]])]])],
        ]),
      ],
    ]);
    const used = new Map([[callTagKey("cache.ts", "Store", "read"), new Set<string>()]]);
    expect(staleCallTags(split, used, declFiles)).toEqual([
      {
        tsFile: "cache.ts",
        tsClass: "Store",
        tsDeclFile: "cache/store.ts",
        tsName: "read",
        call: "instrument",
      },
    ]);
  });

  it("keys tags to their own class, so a sibling in the same file is untouched", () => {
    const twoClasses = new Map([
      [
        "connection-pool.ts",
        new Map([
          [
            "checkout",
            new Map([
              ["ConnectionPool", new Map([["synchronize", "PERMANENT — receipt."]])],
              ["NullPool", new Map([["synchronize", "PERMANENT — receipt."]])],
            ]),
          ],
        ]),
      ],
    ]);
    const used = new Map([
      [callTagKey("connection-pool.ts", "ConnectionPool", "checkout"), new Set(["synchronize"])],
    ]);
    expect(staleCallTags(twoClasses, used)).toEqual([]);
  });

  it("credits a top-level function's tag with the suppression its owned pair made", () => {
    const topLevel = new Map([
      [
        "inflector.ts",
        new Map([
          [
            "safeConstantize",
            new Map([
              [
                "",
                new Map([
                  ["const_regexp", "PERMANENT — receipt."],
                  ["match?", "PERMANENT — receipt."],
                ]),
              ],
            ]),
          ],
        ]),
      ],
    ]);
    const used = new Map([
      [callTagKey("inflector.ts", "", "safeConstantize"), new Set<string>()],
      [
        callTagKey("inflector.ts", "Inflector", "safeConstantize"),
        new Set(["const_regexp", "match?"]),
      ],
    ]);
    expect(staleCallTags(topLevel, used)).toEqual([]);
  });

  it("still reports a top-level function's tag no owner suppressed", () => {
    const topLevel = new Map([
      [
        "inflector.ts",
        new Map([
          ["safeConstantize", new Map([["", new Map([["const_regexp", "PERMANENT — receipt."]])]])],
        ]),
      ],
    ]);
    const used = new Map([
      [callTagKey("inflector.ts", "Inflector", "safeConstantize"), new Set(["match?"])],
    ]);
    expect(staleCallTags(topLevel, used)).toEqual([
      {
        tsFile: "inflector.ts",
        tsClass: "",
        tsDeclFile: undefined,
        tsName: "safeConstantize",
        call: "const_regexp",
      },
    ]);
  });
});

describe("resolveTsOwner", () => {
  it("takes the sole declaring class without consulting the Ruby name", () => {
    expect(resolveTsOwner(new Set(["ConnectionPool"]), "ActiveRecord::Base")).toBe(
      "ConnectionPool",
    );
  });

  it("picks the class named after the Ruby entity when a file declares several", () => {
    const owners = new Set(["ConnectionPool", "NullPool"]);
    expect(resolveTsOwner(owners, "ActiveRecord::ConnectionAdapters::NullPool")).toBe("NullPool");
  });

  it("resolves nothing when no declaring class carries the Ruby name", () => {
    const owners = new Set(["ConnectionPool", "NullPool"]);
    expect(resolveTsOwner(owners, "ActiveRecord::ConnectionAdapters::PoolConfig")).toBeUndefined();
  });
});

describe("ownersWithBodies", () => {
  it("drops an exported host type so the real body answers (RFC 0126)", () => {
    // attribute-methods.ts exports `AttributeMethodHost` beside the
    // `export function attributeMethodPatternsCache` the Ruby body ported to;
    // pairing with the declaration retired every call-parity row for it.
    const owners = new Set(["", "AttributeMethodHost"]);
    const bodyless = new Set(["AttributeMethodHost"]);
    expect([...ownersWithBodies(owners, bodyless, new Set([""]))!]).toEqual([""]);
  });

  it("keeps an owner that declares the name BOTH ways", () => {
    // relation.ts declares `first` on `class Relation` and on the `interface
    // Relation` that types its mixins; the owner has a body and must stay, or
    // `ExplainProxy` becomes the file's only owner of the name.
    const owners = new Set(["Relation", "ExplainProxy"]);
    expect([...ownersWithBodies(owners, new Set(["Relation"]), new Set(["Relation"]))!]).toEqual([
      "Relation",
      "ExplainProxy",
    ]);
  });

  it("leaves an all-bodyless population alone", () => {
    const owners = new Set(["Relation", "AttributeMethodHost"]);
    expect(ownersWithBodies(owners, owners, undefined)).toBe(owners);
  });

  it("leaves the population alone when nothing in the file is bodyless", () => {
    const owners = new Set(["Relation", "ExplainProxy"]);
    expect(ownersWithBodies(owners, undefined, undefined)).toBe(owners);
  });
});

describe("ambiguousTsOwner", () => {
  it("records nothing when a nested class shares the outer class's method name", () => {
    // relation.ts declares `first` on both `ExplainProxy` (relation.rb:24-26)
    // and `Relation`; `FinderMethods#first` resolves to neither by name.
    const owners = new Set(["Relation", "ExplainProxy"]);
    expect(ambiguousTsOwner(owners, resolveTsOwner(owners, "ActiveRecord::FinderMethods"))).toBe(
      true,
    );
  });

  it("compares as before once the Ruby entity names one of them", () => {
    const owners = new Set(["Relation", "ExplainProxy"]);
    expect(
      ambiguousTsOwner(owners, resolveTsOwner(owners, "ActiveRecord::Relation::ExplainProxy")),
    ).toBe(false);
  });

  it("compares as before when the file declares the name once", () => {
    const owners = new Set(["Relation"]);
    expect(ambiguousTsOwner(owners, resolveTsOwner(owners, "ActiveRecord::FinderMethods"))).toBe(
      false,
    );
  });
});

describe("declFileFor", () => {
  // extract-ts-api attributes `Store` to the file that re-exports it
  // (`cache.ts`), while each member keeps its declaring path.
  const split = new Map([
    ["cache.ts", new Map([["mergedOptions", new Map([["Store", "cache/store.ts"]])]])],
  ]);

  it("resolves the declaring file for a member split out of the matched file", () => {
    expect(declFileFor(split, "cache.ts", "mergedOptions", "Store")).toBe("cache/store.ts");
  });

  it("records nothing for a declaration in the matched file itself", () => {
    expect(declFileFor(split, "cache.ts", "lookupStore", "Store")).toBeUndefined();
    expect(declFileFor(new Map(), "cache.ts", "mergedOptions", "Store")).toBeUndefined();
  });

  it("resolves an unowned pair only when every owner agrees", () => {
    expect(declFileFor(split, "cache.ts", "mergedOptions", undefined)).toBe("cache/store.ts");
    const disputed = new Map([
      [
        "cache.ts",
        new Map([
          [
            "mergedOptions",
            new Map([
              ["Store", "cache/store.ts"],
              ["NullStore", "cache/null-store.ts"],
            ]),
          ],
        ]),
      ],
    ]);
    expect(declFileFor(disputed, "cache.ts", "mergedOptions", undefined)).toBeUndefined();
    expect(declFileFor(disputed, "cache.ts", "mergedOptions", "NullStore")).toBe(
      "cache/null-store.ts",
    );
  });
});

describe("ownerCallArgSites", () => {
  // The trails mixin convention (docs/porting/modules.md "Module mixins"): ONE body exported
  // free and re-exported through a grouping object, so the file records the
  // same sites twice — under `""` and under `TimeExt`.
  const sites = [{ name: "toTime", args: [] }];
  const twiceDeclared = new Map([
    [
      "time-ext.ts",
      new Map([
        [
          "toTime",
          new Map([
            ["", [sites]],
            ["TimeExt", [sites]],
          ]),
        ],
      ]),
    ],
  ]);
  const twiceDeclaredByFile = new Map([["time-ext.ts", new Map([["toTime", [sites, sites]]])]]);

  it("pairs a Ruby reader with the TS member, not the same-named set accessor", () => {
    // mime-negotiation.ts declares `formats` twice: the reader as a top-level
    // function (`""`) and `formats=` as `set formats` on `MimeNegotiation`
    // (mime_negotiation.rb:84-86 vs :136-141). The Ruby class's short name is
    // `MimeNegotiation` either way, so name-only resolution handed the reader
    // the writer's body.
    const owners = new Set(["", "MimeNegotiation"]);
    const writerOf = (o: string) => o === "MimeNegotiation";
    expect(
      resolveTsOwner(owners, "ActionDispatch::Http::MimeNegotiation", {
        writerOf,
        rubyIsWriter: false,
      }),
    ).toBe("");
    expect(
      resolveTsOwner(owners, "ActionDispatch::Http::MimeNegotiation", {
        writerOf,
        rubyIsWriter: true,
      }),
    ).toBe("MimeNegotiation");
  });

  it("leaves resolution to the later steps when no owner is a set accessor", () => {
    const owners = new Set(["", "MimeNegotiation"]);
    expect(
      resolveTsOwner(owners, "ActionDispatch::Http::MimeNegotiation", {
        writerOf: () => false,
        rubyIsWriter: false,
      }),
    ).toBe("MimeNegotiation");
  });

  it("compares a twice-declared single body under its resolved owner", () => {
    const owners = new Set(["", "TimeExt"]);
    const tsClass = resolveTsOwner(owners, "Time", {
      callSetOf: (o) => (o === "" || o === "TimeExt" ? [["toTime"]] : undefined),
    });
    expect(tsClass).toBe("");
    expect(
      ownerCallArgSites(twiceDeclared, twiceDeclaredByFile, "time-ext.ts", "toTime", tsClass),
    ).toBe(sites);
  });

  it("still bails when the owner is ambiguous and the file declares the name twice", () => {
    // relation.ts's `Relation#first` beside `ExplainProxy#first`: two genuinely
    // different bodies, so `resolveTsOwner` returns undefined and there is no
    // ground for pairing the Ruby sites against either.
    const first = [{ name: "findNth", args: [] }];
    const second = [{ name: "execExplain", args: [] }];
    const byOwner = new Map([
      [
        "relation.ts",
        new Map([
          [
            "first",
            new Map([
              ["Relation", [first]],
              ["ExplainProxy", [second]],
            ]),
          ],
        ]),
      ],
    ]);
    const byFile = new Map([["relation.ts", new Map([["first", [first, second]]])]]);
    expect(ownerCallArgSites(byOwner, byFile, "relation.ts", "first", undefined)).toBeUndefined();
  });

  it("compares the single whole-file entry when the file declares the name once", () => {
    const byFile = new Map([["relation.ts", new Map([["first", [sites]]])]]);
    expect(ownerCallArgSites(new Map(), byFile, "relation.ts", "first", "Relation")).toBe(sites);
  });
});

describe("resolveTsOwner — include graph and seats", () => {
  // relation.ts declares `first` on `Relation` and on the nested `ExplainProxy`
  // (relation.rb:24-26); `FinderMethods` names neither, but `Relation` is the
  // class the module is mixed onto (relation.rb's include chain).
  it("resolves a Ruby module flattened onto a TS host through the include graph", () => {
    const owners = new Set(["Relation", "ExplainProxy"]);
    expect(
      resolveTsOwner(owners, "ActiveRecord::FinderMethods", { hosts: new Set(["Relation"]) }),
    ).toBe("Relation");
  });

  it("stays ambiguous when several owners mix the module in", () => {
    const owners = new Set(["Relation", "ExplainProxy"]);
    expect(
      resolveTsOwner(owners, "ActiveRecord::FinderMethods", {
        hosts: new Set(["Relation", "ExplainProxy"]),
      }),
    ).toBeUndefined();
  });

  // persistence.rb declares `_update_record` on `ClassMethods` (:687-692) and on
  // the instance (:900-916); persistence.ts spells the class half as the free
  // export and the instance half as the `InstanceMethods` grouping.
  const persistence = {
    owners: new Set(["", "InstanceMethods"]),
    seatOf: (o: string) => (o === "InstanceMethods" ? ("instance" as const) : undefined),
    rubySeats: new Set(["class", "instance"] as const),
  };

  it("pairs a Ruby ClassMethods owner with the seatless top-level export", () => {
    expect(
      resolveTsOwner(persistence.owners, "ActiveRecord::Persistence::ClassMethods", {
        seatOf: persistence.seatOf,
        rubySeat: "class",
        rubySeats: persistence.rubySeats,
      }),
    ).toBe("");
  });

  it("pairs the bare Ruby owner with the prototype member", () => {
    expect(
      resolveTsOwner(persistence.owners, "ActiveRecord::Persistence", {
        seatOf: persistence.seatOf,
        rubySeat: "instance",
        rubySeats: persistence.rubySeats,
      }),
    ).toBe("InstanceMethods");
  });

  it("leaves the seats alone when the Ruby file poses no seat question", () => {
    // time-ext.ts declares `toTime` as a free export AND on the `TimeExt`
    // grouping, but `Date#to_time` is the only Ruby owner: the seat cannot say
    // which class the module ported to, so picking one would be a mispairing.
    expect(
      resolveTsOwner(new Set(["", "TimeExt"]), "Date", {
        seatOf: (o: string) => (o === "TimeExt" ? ("instance" as const) : undefined),
        rubySeat: "instance",
        rubySeats: new Set(["instance"] as const),
      }),
    ).toBeUndefined();
  });

  it("resolves one body declared twice — the free export and the grouping", () => {
    // The trails mixin convention: `export function toTime()` beside
    // `export const TimeExt = { toTime }`, so both owners record the SAME
    // call-set and the comparison is identical whichever is picked.
    const calls = { "": [["getlocal"]], TimeExt: [["getlocal"]] };
    expect(
      resolveTsOwner(new Set(["", "TimeExt"]), "Date", {
        callSetOf: (o: string) => calls[o as keyof typeof calls],
      }),
    ).toBe("");
  });

  it("refuses two owners whose call-sets differ", () => {
    // relation.ts's `ExplainProxy#first` next to the `Relation` overload: two
    // bodies, so picking one is the mispairing the resolution exists to avoid.
    const calls = { Relation: [["findNth"]], ExplainProxy: [["execExplain"]] };
    expect(
      resolveTsOwner(new Set(["Relation", "ExplainProxy"]), "ActiveRecord::FinderMethods", {
        callSetOf: (o: string) => calls[o as keyof typeof calls],
      }),
    ).toBeUndefined();
  });

  it("refuses when an owner records no call-set at all", () => {
    const calls: Record<string, string[][]> = { TimeExt: [["getlocal"]] };
    expect(
      resolveTsOwner(new Set(["", "TimeExt"]), "Date", { callSetOf: (o: string) => calls[o] }),
    ).toBeUndefined();
  });
});

describe("tsOwnerSeat", () => {
  it("reads the trails grouping names before staticness", () => {
    // An object literal's members are prototype members of the grouping, so
    // `isStatic` would call `ClassMethods` the instance seat.
    expect(tsOwnerSeat("ClassMethods", undefined, new Set(["ClassMethods"]))).toBe("class");
    expect(tsOwnerSeat("InstanceMethods", undefined, new Set(["InstanceMethods"]))).toBe(
      "instance",
    );
  });

  it("reads a class declaration's staticness", () => {
    expect(tsOwnerSeat("Base", new Set(["Base"]), undefined)).toBe("class");
    expect(tsOwnerSeat("Base", undefined, new Set(["Base"]))).toBe("instance");
  });

  it("states no seat for a declaration that is both, or for neither", () => {
    expect(tsOwnerSeat("Base", new Set(["Base"]), new Set(["Base"]))).toBeUndefined();
    expect(tsOwnerSeat("", undefined, undefined)).toBeUndefined();
  });
});

describe("tsMemberStatesSeat", () => {
  const names = rubyModuleInstanceNamesByTsFile(
    {
      "ActiveRecord::Timestamp": {
        file: "timestamp.rb",
        instanceMethods: [{ name: "current_time_from_proper_timezone" }],
      },
      "ActiveRecord::Timestamp::ClassMethods": {
        file: "timestamp.rb",
        instanceMethods: [{ name: "current_time_from_proper_timezone" }, { name: "touch_all" }],
      },
    },
    "activerecord",
  ).get("timestamp.ts");
  const literal = { name: "Timestamp", objectLiteral: true };
  const member = { name: "currentTimeFromProperTimezone" };

  it("reads a const named after the Rails module as the instance seat", () => {
    expect(tsMemberStatesSeat(literal, member, names)).toBe(true);
    const owners = new Set(["", "Timestamp"]);
    const instanceOwners = new Set(["Timestamp"]);
    expect(tsOwnerSeat("Timestamp", undefined, instanceOwners)).toBe("instance");
    expect(tsDeclaresOnLevel("instance", owners, undefined, instanceOwners)).toBe("seat");
    expect(tsDeclaresOnLevel("class", owners, undefined, instanceOwners)).toBe("neutral");
  });

  it("pairs a classAttribute.call credit under the const with both class_attribute rows", () => {
    const staticOwners = new Map<string, Map<string, Set<string>>>();
    const instanceOwners = new Map<string, Map<string, Set<string>>>();
    const credit = (name: string, isStatic: boolean) => ({
      name,
      isStatic,
      visibility: "public" as const,
      params: [],
    });
    recordTsSeatOwners(
      staticOwners,
      instanceOwners,
      [
        {
          name: "Normalization",
          file: "normalization.ts",
          objectLiteral: true,
          includes: [],
          extends: [],
          instanceMethods: [
            credit("normalizedAttributes", false),
            credit("isNormalizedAttributes", false),
            credit("normalizeAttribute", false),
            credit("hidden", false),
          ],
          classMethods: [
            credit("normalizedAttributes", true),
            credit("isNormalizedAttributes", true),
          ],
        },
      ],
      (m) => m.name !== "hidden",
      rubyModuleInstanceNamesByTsFile(
        {
          "ActiveRecord::Normalization": {
            file: "normalization.rb",
            instanceMethods: [
              { name: "normalized_attributes" },
              { name: "normalized_attributes?" },
              { name: "normalize_attribute" },
              { name: "hidden" },
            ],
          },
        },
        "activerecord",
      ),
    );
    const seats = (name: string) =>
      [staticOwners, instanceOwners].map((by) => by.get("normalization.ts")?.get(name));
    for (const name of ["normalizedAttributes", "isNormalizedAttributes"]) {
      const [statics, instances] = seats(name);
      expect(tsOwnerOnBothSeats("Normalization", statics, instances)).toBe(true);
      expect(tsDeclaresOnLevel("class", new Set(["Normalization"]), statics, instances)).toBe(
        "seat",
      );
      expect(tsDeclaresOnLevel("instance", new Set(["Normalization"]), statics, instances)).toBe(
        "seat",
      );
    }
    expect(seats("normalizeAttribute")).toEqual([undefined, new Set(["Normalization"])]);
    expect(seats("hidden")).toEqual([undefined, undefined]);
  });

  it("states no seat for a name the module does not declare on its instance half", () => {
    expect(
      tsMemberStatesSeat(
        { name: "Mime", objectLiteral: true },
        { name: "symbols" },
        new Map([["Mime", new Set<string>()]]),
      ),
    ).toBe(false);
    expect(tsMemberStatesSeat(literal, { name: "touchAll" }, names)).toBe(false);
    expect(tsMemberStatesSeat(literal, member, undefined)).toBe(false);
  });

  it("treats a namespace's functions as an object literal's members", () => {
    const naming = { name: "Naming", declaredAsNamespace: true, isInterface: true };
    expect(tsMemberStatesSeat(naming, { name: "plural" }, undefined)).toBe(false);
    expect(tsMemberStatesSeat(naming, { name: "modelName", bodyless: true }, undefined)).toBe(true);
  });

  it("keeps an interface member's seat where the interface merges with an object literal", () => {
    const optimistic = { name: "Optimistic", isInterface: true };
    expect(
      tsMemberStatesSeat(optimistic, { name: "lockOptimistically", bodyless: true }, undefined),
    ).toBe(true);
    expect(
      tsMemberStatesSeat(
        optimistic,
        { name: "lockingEnabled", objectLiteralMember: true },
        undefined,
      ),
    ).toBe(false);
    expect(
      tsMemberStatesSeat(
        optimistic,
        { name: "lockingEnabled", objectLiteralMember: true },
        new Map([["Optimistic", new Set(["lockingEnabled"])]]),
      ),
    ).toBe(true);
  });

  it("keeps a class member's staticness", () => {
    expect(tsMemberStatesSeat({ name: "Base" }, { name: "create" }, undefined)).toBe(true);
    expect(tsMemberStatesSeat(literal, { name: "x", isStatic: true }, undefined)).toBe(true);
  });
});

describe("rubyOwnerSeat", () => {
  it("reads the ClassMethods suffix as the singleton seat", () => {
    expect(rubyOwnerSeat("ActiveRecord::Persistence::ClassMethods", false)).toBe("class");
    expect(rubyOwnerSeat("ActiveRecord::Persistence", false)).toBe("instance");
  });

  it("reads a `def self.` method as the singleton seat wherever it lives", () => {
    expect(rubyOwnerSeat("ActiveRecord::Base", true)).toBe("class");
  });
});

describe("ambiguousRubyOwner", () => {
  it("records nothing when two Ruby owners share one TS member", () => {
    // persistence.rb defines `_update_record` on both `Persistence` (:900) and
    // `Persistence::ClassMethods` (:687); persistence.ts exports one
    // `_updateRecord`.
    const rubyOwners = new Set([
      "ActiveRecord::Persistence",
      "ActiveRecord::Persistence::ClassMethods",
    ]);
    expect(ambiguousRubyOwner(rubyOwners, new Set([""]))).toBe(true);
  });

  it("compares when the TS side declares the name on several owners too", () => {
    const rubyOwners = new Set([
      "ActiveRecord::Persistence",
      "ActiveRecord::Persistence::ClassMethods",
    ]);
    expect(ambiguousRubyOwner(rubyOwners, new Set(["Base", "ClassMethods"]))).toBe(false);
  });

  it("compares when only one Ruby owner declares the name", () => {
    expect(ambiguousRubyOwner(new Set(["ActiveRecord::Persistence"]), new Set([""]))).toBe(false);
  });

  it("compares the arm whose seat the single TS member is declared on", () => {
    const rubyOwners = new Set([
      "ActiveRecord::Persistence",
      "ActiveRecord::Persistence::ClassMethods",
    ]);
    const resolution = { tsSeat: "class" as const, rubyOwnersOnTsSeat: 1 };
    expect(
      ambiguousRubyOwner(rubyOwners, new Set(["Base"]), { ...resolution, rubySeat: "class" }),
    ).toBe(false);
    expect(
      ambiguousRubyOwner(rubyOwners, new Set(["Base"]), { ...resolution, rubySeat: "instance" }),
    ).toBe(true);
  });

  it("still records nothing when several Ruby owners share the TS member's seat", () => {
    // routing/mapper.rb declares `add_route` on `Base`, `Resources` and
    // `Scoping`, all instance: the seat answers nothing the count did not.
    const rubyOwners = new Set([
      "ActionDispatch::Routing::Mapper::Base",
      "ActionDispatch::Routing::Mapper::Resources",
    ]);
    expect(
      ambiguousRubyOwner(rubyOwners, new Set(["Mapper"]), {
        rubySeat: "instance",
        tsSeat: "instance",
        rubyOwnersOnTsSeat: 2,
      }),
    ).toBe(true);
  });
});

describe("countsAsRubyOwner", () => {
  it("does not count a same-file module's flattened body as its includer's", () => {
    expect(countsAsRubyOwner({ mixinFile: "test_case.rb" }, "test_case.rb")).toBe(false);
    expect(countsAsRubyOwner({}, "test_case.rb")).toBe(true);
    expect(countsAsRubyOwner({ mixinFile: "metal/testing.rb" }, "test_case.rb")).toBe(true);
  });
});

describe("writerPairedWithReader", () => {
  const siblings = new Set(["current_scope", "current_scope="]);

  it("records nothing when a Ruby writer lands on the reader's TS body", () => {
    expect(writerPairedWithReader("current_scope=", "currentScope", siblings, false)).toBe(true);
  });

  it("compares a writer ported as the awaitable setX", () => {
    expect(writerPairedWithReader("current_scope=", "setCurrentScope", siblings, false)).toBe(
      false,
    );
  });

  it("compares a writer whose Ruby surface has no reader to collide with", () => {
    expect(writerPairedWithReader("flash=", "flash", new Set(["flash="]), false)).toBe(false);
  });

  it("compares a writer whose bare TS name is also a set accessor", () => {
    expect(writerPairedWithReader("current_scope=", "currentScope", siblings, true)).toBe(false);
  });

  it("leaves non-writers alone", () => {
    expect(writerPairedWithReader("current_scope", "currentScope", siblings, false)).toBe(false);
  });
});

describe("tagsForOwner", () => {
  const byClass = new Map([
    ["ConnectionPool", new Map([["synchronize", "PERMANENT — no monitor in JS."]])],
    ["NullPool", new Map([["reload", "CONVERGEABLE — see story."]])],
  ]);

  it("reads only the resolved owner's tags", () => {
    expect([...tagsForOwner(byClass, "ConnectionPool")!.keys()]).toEqual(["synchronize"]);
  });

  it("gives an owner with no tags of its own nothing from its siblings", () => {
    expect(
      tagsForOwner(
        new Map([["NullPool", new Map([["synchronize", "PERMANENT — x."]])]]),
        "ConnectionPool",
      ),
    ).toBe(undefined);
  });

  it("falls back to the union when the owner is unresolved", () => {
    expect([...tagsForOwner(byClass, undefined)!.keys()].sort()).toEqual(["reload", "synchronize"]);
  });

  it("carries each tag's reason, so the report can read its permanence claim", () => {
    expect(tagsForOwner(byClass, "NullPool")!.get("reload")).toBe("CONVERGEABLE — see story.");
  });

  it("reads the top-level function's tags for a bodyless mixin-object owner", () => {
    const receipted = new Map([["", new Map([["lock", "PERMANENT"]])]]);
    expect(tagsForOwner(receipted, "BiasableQueue", new Set(["BiasableQueue"]))!.get("lock")).toBe(
      "PERMANENT",
    );
    expect(tagsForOwner(receipted, "BiasableQueue")).toBe(undefined);
  });
});

describe("splitOverriddenFileBuckets", () => {
  function m(name: string, file: string): MethodInfo {
    return { name, visibility: "public", params: [], file };
  }
  const inflector: ClassInfo = {
    name: "Inflector",
    file: "inflector/inflections.rb",
    includes: ["Comparable"],
    extends: [],
    instanceMethods: [
      m("inflections", "inflector/inflections.rb"),
      m("deconstantize", "inflector/methods.rb"),
      m("constantize", "inflector/methods.rb"),
      m("transliterate", "inflector/transliterate.rb"),
    ],
    classMethods: [],
  };

  it("moves a reopening file's methods into a bucket of their own", () => {
    const out = splitOverriddenFileBuckets({ fqn: "ActiveSupport::Inflector", info: inflector });
    expect(out.map((e) => e.info.file)).toEqual([
      "inflector/inflections.rb",
      "inflector/methods.rb",
      "inflector/transliterate.rb",
    ]);
    expect(out[0].info.instanceMethods.map((im) => im.name)).toEqual(["inflections"]);
    expect(out[1].info.instanceMethods.map((im) => im.name)).toEqual([
      "deconstantize",
      "constantize",
    ]);
  });

  it("keeps the fqn but drops includes/extends on the split bucket", () => {
    const out = splitOverriddenFileBuckets({ fqn: "ActiveSupport::Inflector", info: inflector });
    expect(out[1].fqn).toBe("ActiveSupport::Inflector");
    expect(out[1].info.includes).toEqual([]);
    expect(out[0].info.includes).toEqual(["Comparable"]);
  });

  it("returns the entity untouched when nothing reopens it", () => {
    const entity = {
      fqn: "ActiveSupport::Inflector",
      info: { ...inflector, instanceMethods: [m("inflections", "inflector/inflections.rb")] },
    };
    expect(splitOverriddenFileBuckets(entity)).toEqual([entity]);
  });

  it("splits a reopening file that carries no RUBY_FILE_TS_OVERRIDES mapping", () => {
    const arTest: ClassInfo = {
      name: "ARTest",
      file: "support/config.rb",
      includes: [],
      extends: [],
      instanceMethods: [],
      classMethods: [
        m("config", "support/config.rb"),
        m("connection_name", "support/connection.rb"),
        m("connect", "support/connection.rb"),
      ],
    };
    const out = splitOverriddenFileBuckets({ fqn: "ARTest", info: arTest });
    expect(out.map((e) => e.info.file)).toEqual(["support/config.rb", "support/connection.rb"]);
    expect(out[1].info.classMethods.map((cm) => cm.name)).toEqual(["connection_name", "connect"]);
  });

  it("does not split the entity's own home file", () => {
    const entity = {
      fqn: "ActiveSupport::Inflector",
      info: { ...inflector, file: "inflector/methods.rb" },
    };
    const out = splitOverriddenFileBuckets(entity);
    expect(out[0].info.file).toBe("inflector/methods.rb");
    expect(out[0].info.instanceMethods.map((im) => im.name)).toEqual([
      "deconstantize",
      "constantize",
    ]);
  });
});

describe("mixinMethodCreditedToOwnFile", () => {
  const encryptableTs = new Set(["encryptedAttributes", "encrypts", "schemeFor"]);
  const tsMethodsByFile = new Map([["encryption/encryptable-record.ts", encryptableTs]]);
  const hasBucket = (f: string) => f === "encryption/encryptable_record.rb";

  it("credits a flattened mixin method to the file mirroring the mixin's own", () => {
    expect(
      mixinMethodCreditedToOwnFile(
        {
          rubyName: "scheme_for",
          rubyModule: "Host",
          mixinFile: "encryption/encryptable_record.rb",
        },
        "base.rb",
        "activerecord",
        hasBucket,
        tsMethodsByFile,
      ),
    ).toEqual({ tsName: "schemeFor", tsFile: "encryption/encryptable-record.ts" });
  });

  it("recognizes the include seam a host keeps beside the mixin's own port", () => {
    // postgresql_adapter.rb flattens `PostgreSQL::Quoting#quoted_date`
    // (postgresql/quoting.rb:143) onto the adapter; trails ports the body into
    // postgresql/quoting.ts and leaves postgresql-adapter.ts a one-line
    // forwarder. Non-null here is what tells checkCalls to hold the mixin's
    // own bucket to the call set, not the seam.
    expect(
      mixinMethodCreditedToOwnFile(
        {
          rubyName: "quoted_date",
          rubyModule: "Host",
          mixinFile: "connection_adapters/postgresql/quoting.rb",
        },
        "connection_adapters/postgresql_adapter.rb",
        "activerecord",
        (f) => f === "connection_adapters/postgresql/quoting.rb",
        new Map([["connection-adapters/postgresql/quoting.ts", new Set(["quotedDate"])]]),
      ),
    ).toEqual({
      tsName: "quotedDate",
      tsFile: "connection-adapters/postgresql/quoting.ts",
    });
  });

  it("leaves an includer's own initialize to its constructor", () => {
    const seen = new Map<string, SeenRubyMethod>();
    const initialize: MethodInfo = { name: "initialize", visibility: "public", params: [] };
    dedupeRubyMethodInto(seen, initialize, "ActionController::Metal", "metal.rb");
    dedupeRubyMethodInto(
      seen,
      { ...initialize, mixinFile: "metal/url_for.rb" },
      "ActionController::Metal",
      "metal.rb",
    );
    const [own] = [...seen.values()];
    expect(own.mixinFile).toBeUndefined();
    expect(
      mixinMethodCreditedToOwnFile(
        own,
        "metal.rb",
        "actioncontroller",
        (f) => f === "metal/url_for.rb",
        new Map([["metal/url-for.ts", new Set(["[initialize]", "urlOptions"])]]),
      ),
    ).toBeNull();
  });

  it("does not credit an inherited initialize to a mixin file with no [initialize] hook", () => {
    expect(
      mixinMethodCreditedToOwnFile(
        { rubyName: "initialize", rubyModule: "Host", mixinFile: "metal/url_for.rb" },
        "api.rb",
        "actioncontroller",
        (f) => f === "metal/url_for.rb",
        new Map([["metal/url-for.ts", new Set(["urlOptions"])]]),
      ),
    ).toBeNull();
  });

  it("credits a method a TS-less includer's first file inherits from a mixin's own file", () => {
    expect(
      mixinMethodCreditedToOwnFile(
        { rubyName: "concern", rubyModule: "Module", mixinFile: "core_ext/module/concerning.rb" },
        "core_ext/module/aliasing.rb",
        "activesupport",
        (f) => f === "core_ext/module/concerning.rb",
        new Map([["core-ext/module/concerning.ts", new Set(["concerning", "concern"])]]),
      ),
    ).toEqual({ tsName: "concern", tsFile: "core-ext/module/concerning.ts" });
  });

  it("does not credit a method the host declares itself", () => {
    expect(
      mixinMethodCreditedToOwnFile(
        { rubyName: "scheme_for", rubyModule: "Host" },
        "base.rb",
        "activerecord",
        hasBucket,
        tsMethodsByFile,
      ),
    ).toBeNull();
  });

  it("does not credit a mixin method that is unported in the mixin's own file", () => {
    expect(
      mixinMethodCreditedToOwnFile(
        {
          rubyName: "encrypt_attribute",
          rubyModule: "Host",
          mixinFile: "encryption/encryptable_record.rb",
        },
        "base.rb",
        "activerecord",
        hasBucket,
        tsMethodsByFile,
      ),
    ).toBeNull();
  });

  it("does not credit when the mixin's own Ruby file has no bucket of its own", () => {
    // Nothing measures the mixin's file, so crediting there would drop the
    // expectation entirely instead of moving it.
    expect(
      mixinMethodCreditedToOwnFile(
        {
          rubyName: "scheme_for",
          rubyModule: "Host",
          mixinFile: "encryption/encryptable_record.rb",
        },
        "base.rb",
        "activerecord",
        () => false,
        tsMethodsByFile,
      ),
    ).toBeNull();
  });
});

describe("bodyInDefiningFile", () => {
  const tsMethodsByFile = new Map([
    ["naming.ts", new Set(["modelName"])],
    ["validations/acceptance.ts", new Set(["validatesAcceptanceOf"])],
    ["model.ts", new Set(["modelName", "validatesAcceptanceOf"])],
  ]);
  const hasBucket = (f: string) => f === "naming.rb" || f === "validations/absence.rb";
  const bodied = new Map([
    ["naming.ts", new Map([["modelName", new Set(["Naming"])]])],
    ["validations/acceptance.ts", new Map([["validatesAcceptanceOf", new Set(["HelperMethods"])]])],
  ]);
  const none = new Map<string, Map<string, Set<string>>>();

  it("names the mixin's own file when the body is there", () => {
    expect(
      bodyInDefiningFile(
        { rubyName: "model_name", rubyModule: "ActiveModel::API", mixinFile: "naming.rb" },
        "api.rb",
        "activemodel",
        hasBucket,
        tsMethodsByFile,
        none,
        bodied,
      ),
    ).toEqual({ tsName: "modelName", tsFile: "naming.ts" });
  });

  it("names a reopening's own file when the mixin's first file does not hold it", () => {
    expect(
      bodyInDefiningFile(
        {
          rubyName: "validates_acceptance_of",
          rubyModule: "ActiveModel::Validations",
          mixinFile: "validations/absence.rb",
          definedInFile: "validations/acceptance.rb",
        },
        "validations.rb",
        "activemodel",
        hasBucket,
        tsMethodsByFile,
        none,
        bodied,
      ),
    ).toEqual({ tsName: "validatesAcceptanceOf", tsFile: "validations/acceptance.ts" });
  });

  it("is null when the defining file only declares the name", () => {
    const bodyless = new Map([["naming.ts", new Map([["modelName", new Set(["Naming"])]])]]);
    expect(
      bodyInDefiningFile(
        { rubyName: "model_name", rubyModule: "ActiveModel::API", mixinFile: "naming.rb" },
        "api.rb",
        "activemodel",
        hasBucket,
        tsMethodsByFile,
        bodyless,
        none,
      ),
    ).toBeNull();
  });

  it("is null for a method the host's own file defines", () => {
    expect(
      bodyInDefiningFile(
        { rubyName: "persisted?", rubyModule: "ActiveModel::API" },
        "api.rb",
        "activemodel",
        hasBucket,
        tsMethodsByFile,
        none,
        bodied,
      ),
    ).toBeNull();
  });
});

describe("crossFileCredit", () => {
  const tsMethodsByFile = new Map([
    ["naming.ts", new Set(["modelName"])],
    ["validations/acceptance.ts", new Set(["validatesAcceptanceOf"])],
    ["model.ts", new Set(["modelName", "validatesAcceptanceOf", "insert"])],
  ]);
  const hasBucket = (f: string) => f === "naming.rb" || f === "validations/absence.rb";
  const bodied = new Map([
    ["naming.ts", new Map([["modelName", new Set(["Naming"])]])],
    ["validations/acceptance.ts", new Map([["validatesAcceptanceOf", new Set(["HelperMethods"])]])],
  ]);
  const none = new Map<string, Map<string, Set<string>>>();
  const credit = (
    rm: Parameters<typeof crossFileCredit>[0],
    viaInclude: Parameters<typeof crossFileCredit>[8],
    bodyless = none,
    withBody = bodied,
  ) =>
    crossFileCredit(
      rm,
      "api.rb",
      "activemodel",
      hasBucket,
      tsMethodsByFile,
      bodyless,
      withBody,
      undefined,
      viaInclude,
    );

  const includer = (tsName: string) => ({ tsName, tsFile: "model.ts" });

  it("names the mixin's own member in the move and still compares the includer's", () => {
    expect(
      credit(
        { rubyName: "model_name", rubyModule: "ActiveModel::API", mixinFile: "naming.rb" },
        includer("modelName"),
      ),
    ).toEqual({
      arm: "include",
      move: { tsName: "modelName", tsFile: "naming.ts", inDefiningFile: true },
      compared: includer("modelName"),
    });
  });

  it("names a reopening's own member in the move when an includer declares the name", () => {
    expect(
      credit(
        {
          rubyName: "validates_acceptance_of",
          rubyModule: "ActiveModel::API",
          mixinFile: "validations/absence.rb",
          definedInFile: "validations/acceptance.rb",
        },
        includer("validatesAcceptanceOf"),
      ),
    ).toEqual({
      arm: "include",
      move: {
        tsName: "validatesAcceptanceOf",
        tsFile: "validations/acceptance.ts",
        inDefiningFile: true,
      },
      compared: includer("validatesAcceptanceOf"),
    });
  });

  it("takes the move's name from the defining file, not from the includer's candidate", () => {
    expect(
      crossFileCredit(
        {
          rubyName: "initialize_dup",
          rubyModule: "ActiveModel::Type::Value",
          mixinFile: "type/serialize_cast_value.rb",
        },
        "type/value.rb",
        "activemodel",
        () => true,
        new Map([["type/serialize-cast-value.ts", new Set(["_initializeDup"])]]),
        none,
        new Map([
          [
            "type/serialize-cast-value.ts",
            new Map([["_initializeDup", new Set(["SerializeCastValue"])]]),
          ],
        ]),
        undefined,
        { tsName: "initializeDup", tsFile: "type/value.ts" },
      )?.move,
    ).toEqual({
      tsName: "_initializeDup",
      tsFile: "type/serialize-cast-value.ts",
      inDefiningFile: true,
    });
  });

  it("reports the includer as a relocation when no body sits in the defining file", () => {
    expect(
      credit(
        { rubyName: "insert", rubyModule: "ActiveModel::API", mixinFile: "naming.rb" },
        includer("insert"),
      ),
    ).toEqual({
      arm: "include",
      move: { ...includer("insert"), inDefiningFile: false },
      compared: includer("insert"),
    });

    const bodyless = new Map([["naming.ts", new Map([["modelName", new Set(["Naming"])]])]]);
    expect(
      credit(
        { rubyName: "model_name", rubyModule: "ActiveModel::API", mixinFile: "naming.rb" },
        includer("modelName"),
        bodyless,
        none,
      )?.move,
    ).toEqual({ ...includer("modelName"), inDefiningFile: false });
  });

  it("flags the mixin arm and compares nothing", () => {
    expect(
      credit(
        { rubyName: "model_name", rubyModule: "ActiveModel::API", mixinFile: "naming.rb" },
        null,
      ),
    ).toEqual({
      arm: "mixin",
      move: { tsName: "modelName", tsFile: "naming.ts", inDefiningFile: true },
      compared: null,
    });
  });

  it("flags the reopening arm and compares the reopening's member", () => {
    const reopening = { tsName: "validatesAcceptanceOf", tsFile: "validations/acceptance.ts" };
    expect(
      credit(
        {
          rubyName: "validates_acceptance_of",
          rubyModule: "ActiveModel::API",
          mixinFile: "validations/absence.rb",
          definedInFile: "validations/acceptance.rb",
        },
        null,
      ),
    ).toEqual({
      arm: "reopening",
      move: { ...reopening, inDefiningFile: true },
      compared: reopening,
    });
  });

  it("is null when nothing ports it", () => {
    expect(credit({ rubyName: "persisted?", rubyModule: "ActiveModel::API" }, null)).toBeNull();
  });
});

describe("moduleInitializeCandidates", () => {
  const withHook = new Set(["[initialize]", "itselfIfSerializeCastValueCompatible"]);

  it("offers a module's new its own new member first", () => {
    const withNew = new Set(["new", "registry"]);
    expect(moduleInitializeCandidates("new", true, withNew, ["constructor"])).toEqual([
      "new",
      "constructor",
    ]);
    expect(moduleInitializeCandidates("new", false, withNew, ["constructor"])).toEqual([
      "constructor",
    ]);
    expect(moduleInitializeCandidates("new", true, withHook, ["constructor"])).toEqual([
      "constructor",
    ]);
  });

  it("leaves every other name alone", () => {
    expect(moduleInitializeCandidates("serialize", true, withHook, ["serialize"])).toEqual([
      "serialize",
    ]);
  });
});

describe("reopeningMethodCreditedToOwnFile", () => {
  // `core_ext/object/acts_like.rb` is the first core_ext file to reopen Object,
  // so `blank?`, `duplicable?` and `instance_values` all bucket under it while
  // trails ports each to the file mirroring its own reopening.
  const tsMethodsByFile = new Map([
    ["core-ext/object/blank.ts", new Set(["isBlank", "isPresent"])],
    ["core-ext/object/duplicable.ts", new Set(["isDuplicable"])],
    ["core-ext/object/instance-variables.ts", new Set(["instanceValues"])],
  ]);

  it("credits each reopening's arm to the TS file mirroring that reopening", () => {
    expect(
      reopeningMethodCreditedToOwnFile(
        {
          rubyName: "duplicable?",
          rubyModule: "Host",
          definedInFile: "core_ext/object/duplicable.rb",
        },
        "core_ext/object/acts_like.rb",
        "activesupport",
        tsMethodsByFile,
      ),
    ).toEqual({ tsName: "isDuplicable", tsFile: "core-ext/object/duplicable.ts" });

    expect(
      reopeningMethodCreditedToOwnFile(
        {
          rubyName: "instance_values",
          rubyModule: "Host",
          definedInFile: "core_ext/object/instance_variables.rb",
        },
        "core_ext/object/acts_like.rb",
        "activesupport",
        tsMethodsByFile,
      ),
    ).toEqual({ tsName: "instanceValues", tsFile: "core-ext/object/instance-variables.ts" });
  });

  it("does not credit a method the home file defines itself", () => {
    expect(
      reopeningMethodCreditedToOwnFile(
        {
          rubyName: "acts_like?",
          rubyModule: "Host",
          definedInFile: "core_ext/object/acts_like.rb",
        },
        "core_ext/object/acts_like.rb",
        "activesupport",
        tsMethodsByFile,
      ),
    ).toBeNull();
  });

  it("does not credit a reopening arm that is unported in its own file", () => {
    expect(
      reopeningMethodCreditedToOwnFile(
        {
          rubyName: "deep_dup",
          rubyModule: "Host",
          definedInFile: "core_ext/object/duplicable.rb",
        },
        "core_ext/object/acts_like.rb",
        "activesupport",
        tsMethodsByFile,
      ),
    ).toBeNull();
  });

  it("does not credit when the reopening's TS file is absent from the run", () => {
    expect(
      reopeningMethodCreditedToOwnFile(
        { rubyName: "to_query", rubyModule: "Host", definedInFile: "core_ext/object/to_query.rb" },
        "core_ext/object/acts_like.rb",
        "activesupport",
        tsMethodsByFile,
      ),
    ).toBeNull();
  });
});

describe("narrowPredicateCandidates", () => {
  const map = (c: string) => rubyMethodToTs(c);

  it("drops the bare spelling when the body also makes the plain call", () => {
    expect(
      narrowPredicateCandidates(
        "find_target?",
        ["isFindTarget", "findTarget"],
        ["find_target?", "find_target"],
        map,
      ),
    ).toEqual(["isFindTarget"]);
  });

  it("keeps both spellings when the plain call is absent", () => {
    expect(
      narrowPredicateCandidates(
        "find_target?",
        ["isFindTarget", "findTarget"],
        ["find_target?"],
        map,
      ),
    ).toEqual(["isFindTarget", "findTarget"]);
  });

  it("leaves a non-predicate call alone", () => {
    expect(narrowPredicateCandidates("find_target", ["findTarget"], ["find_target"], map)).toEqual([
      "findTarget",
    ]);
  });

  it("keeps the whole list rather than narrowing to nothing", () => {
    expect(narrowPredicateCandidates("save?", ["save"], ["save?", "save"], () => ["save"])).toEqual(
      ["save"],
    );
  });
});

describe("ambiguousTsNames", () => {
  const map = (c: string) => rubyMethodToTs(c);

  it("names the TS spelling a predicate and its plain sibling share", () => {
    expect([...ambiguousTsNames(["validate?", "validate", "name"], map)]).toEqual([
      "validate",
      "_validate",
    ]);
  });

  it("is empty when every Ruby call maps to its own TS names", () => {
    expect([...ambiguousTsNames(["build_record", "add_to_target"], map)]).toEqual([]);
  });
});

describe("reorderedCalls (RFC 0084 order-only call parity)", () => {
  const map = (c: string) => rubyMethodToTs(c);
  const wide = { has: (k: string) => k !== "super" };
  const ported = () => true;

  it("credits a native spread with the position of Ruby's first merge", () => {
    const rubyCalls = ["merge", "stop_on_unknown_option?", "merge"];
    expect(
      reorderedCalls(
        "initialize",
        rubyCalls,
        ["@spread", "isStopOnUnknownOption", "merge"],
        ported,
        map,
        wide,
      ),
    ).toEqual([]);
  });

  it("flags a body that makes Rails' calls in a different order", () => {
    expect(
      reorderedCalls("create", ["build", "save"], ["save", "build"], ported, map, wide),
    ).toEqual([`${ORDER_PREFIX}save,build → build,save`]);
  });

  it("stays silent when the sequences agree", () => {
    expect(
      reorderedCalls("create", ["build", "save"], ["build", "save"], ported, map, wide),
    ).toEqual([]);
  });

  it("ignores intervening TS calls Rails does not make", () => {
    expect(
      reorderedCalls("create", ["build", "save"], ["build", "dup", "save"], ported, map, wide),
    ).toEqual([]);
  });

  it("leaves a dropped call to the missing-call check rather than reporting order", () => {
    // `save` is absent from TS, so this is a divergence, not a reordering: the
    // two checks must not double-report the same body.
    expect(reorderedCalls("create", ["build", "save"], ["build"], ported, map, wide)).toEqual([]);
    expect(
      significantMissingCalls("create", ["build", "save"], new Set(["build"]), ported, map, wide),
    ).toEqual(["save → save|_save"]);
  });

  it("reports one flag per body, naming the first inversion", () => {
    expect(
      reorderedCalls(
        "create",
        ["build", "save", "touch"],
        ["touch", "save", "build"],
        ported,
        map,
        wide,
      ),
    ).toEqual([`${ORDER_PREFIX}save,build → build,save`]);
  });

  it("never flags a single matched call, nor the self call, nor super", () => {
    expect(reorderedCalls("create", ["build"], ["build"], ported, map, wide)).toEqual([]);
    expect(reorderedCalls("save", ["save", "touch"], ["touch", "save"], ported, map, wide)).toEqual(
      [],
    );
    expect(
      reorderedCalls("save", ["super", "touch", "build"], ["touch", "build"], ported, map, wide),
    ).toEqual([]);
  });

  it("does not credit a predicate with the plain call's TS position", () => {
    expect(
      reorderedCalls(
        "load_target",
        ["find_target?", "merge_target_lists", "find_target"],
        ["findTargetNeeded", "mergeTargetLists", "findTarget"],
        ported,
        map,
        wide,
      ),
    ).toEqual([]);
  });

  it("drops a TS name two of the body's Ruby calls could both be ported as", () => {
    expect(
      reorderedCalls(
        "define_autosave_validation_callbacks",
        ["define_non_cyclic_method", "validate"],
        ["validate", "defineNonCyclicMethod"],
        ported,
        map,
        wide,
        ["validate?", "define_non_cyclic_method", "validate"],
      ),
    ).toEqual([]);
    expect(
      reorderedCalls(
        "define_autosave_validation_callbacks",
        ["define_non_cyclic_method", "validate"],
        ["validate", "defineNonCyclicMethod"],
        ported,
        map,
        wide,
      ),
    ).toEqual([`${ORDER_PREFIX}validate,defineNonCyclicMethod → defineNonCyclicMethod,validate`]);
  });

  it("drops a TS name a suppressed Ruby call claims as its own spelling", () => {
    // `method_defined?` maps to nothing ported-with-args, so this check never
    // reaches it — but trails spells it `has`, so `include?` must not be
    // credited with that position (RFC 0106 Open Question 1).
    const claimMap = (c: string) =>
      c === "method_defined?"
        ? ["methodDefined"]
        : c === "include?"
          ? ["includes", "has"]
          : c === "define_method"
            ? ["defineMethod"]
            : null;
    const notMethodDefined = (ts: string) => ts !== "methodDefined";
    expect(
      reorderedCalls(
        "generate_method",
        ["define_method", "include?"],
        ["has", "defineMethod"],
        notMethodDefined,
        claimMap,
        wide,
        ["method_defined?", "define_method", "include?"],
      ),
    ).toEqual([]);
    expect(
      reorderedCalls(
        "generate_method",
        ["define_method", "include?"],
        ["has", "defineMethod"],
        notMethodDefined,
        claimMap,
        wide,
      ),
    ).toEqual([`${ORDER_PREFIX}has,defineMethod → defineMethod,has`]);
  });

  it("respects the ported-with-args gate the missing-call check uses", () => {
    // A zero-arg reader Ruby records as a call but TS reads as `this.x` must not
    // manufacture a position — same gate 2 as significantMissingCalls.
    expect(
      reorderedCalls("create", ["build", "save"], ["save", "build"], () => false, map, wide),
    ).toEqual([]);
  });
});

describe("reorderedCalls — moduleEval / classEval callbacks", () => {
  const tsSeq = ["moduleEval", "%scoping", "defineMethod", "scoping"];
  const ruby = ["module_eval", "define_method", "scoping"];
  const map = (rc: string) =>
    ({ module_eval: ["moduleEval"], define_method: ["defineMethod"], scoping: ["scoping"] })[
      rc as "scoping"
    ] ?? null;
  const significant = new Set(ruby);

  it("drops the callback's positions against a String module_eval", () => {
    expect(
      reorderedCalls(
        "generate_method",
        ruby,
        tsSeq,
        () => true,
        map,
        significant,
        ruby,
        undefined,
        true,
      ),
    ).toEqual([]);
  });

  it("positions the callback's calls against a block module_eval", () => {
    expect(
      reorderedCalls("generate_method", ruby, tsSeq, () => true, map, significant, ruby),
    ).toEqual([`${ORDER_PREFIX}scoping,defineMethod → defineMethod,scoping`]);
  });
});

describe("suppressedCallClaims", () => {
  it("claims the TS spelling of a call the ported-with-args gate suppresses", () => {
    const claimed = suppressedCallClaims(
      ["method_defined?", "include?"],
      new Set(["has"]),
      (ts) => ts === "include",
      (rc) => (rc === "method_defined?" ? ["methodDefined"] : ["include"]),
      new Set(["method_defined?", "include?"]),
    );
    expect([...claimed]).toEqual(["has"]);
  });

  it("leaves the alias spelling free when the body ports the call under its convention name", () => {
    const claimed = suppressedCallClaims(
      ["method_defined?", "include?"],
      new Set(["isMethodDefined", "has"]),
      (ts) => ts === "include",
      (rc) => (rc === "method_defined?" ? ["isMethodDefined"] : ["include"]),
      new Set(["method_defined?", "include?"]),
    );
    expect([...claimed]).toEqual(["isMethodDefined"]);
  });

  it("claims nothing for a NO_JS_CALL_FORM name, whose port emits no callee", () => {
    const claimed = suppressedCallClaims(
      ["each"],
      new Set(["forEach"]),
      () => false,
      () => ["each"],
    );
    expect([...claimed]).toEqual([]);
  });

  it("claims nothing when the suppressed call's spelling is absent from the TS body", () => {
    const claimed = suppressedCallClaims(
      ["method_defined?"],
      new Set(["set"]),
      () => false,
      () => ["methodDefined"],
    );
    expect([...claimed]).toEqual([]);
  });
});

describe("skeletonIsAnotherOwners", () => {
  // `validations/with.ts`: the top-level instance `validatesWith` (owner "")
  // records the file's one skeleton; `ClassMethods.validatesWith` has a body
  // and no skeleton.
  const owners = new Set([""]);

  it("refuses the instance function's skeleton for the object-literal ClassMethods body", () => {
    expect(skeletonIsAnotherOwners(true, "ClassMethods", owners)).toBe(true);
  });

  it("keeps a bodyless declaration paired with the file's top-level body", () => {
    expect(skeletonIsAnotherOwners(false, "Dirty", owners)).toBe(false);
  });

  it("keeps an owner paired with the skeleton it recorded, and an unresolved owner", () => {
    expect(skeletonIsAnotherOwners(true, "Errors", new Set(["Errors"]))).toBe(false);
    expect(skeletonIsAnotherOwners(false, undefined, owners)).toBe(false);
  });
});

describe("skeletonsOfOwner", () => {
  const instance = ["ref:extractOptionsBang", "ref:constructor", "loop"];
  const classMethod = ["ref:extractOptionsBang", "loop", "if"];
  const byName = [classMethod, instance];
  const byOwner = new Map([
    ["ClassMethods", [classMethod]],
    ["", [instance]],
  ]);

  it("pairs a module member and the top-level function each with its own body", () => {
    expect(skeletonsOfOwner(byName, byOwner, "ClassMethods")).toEqual([classMethod]);
    expect(skeletonsOfOwner(byName, byOwner, "")).toEqual([instance]);
  });

  it("reads by name for an unresolved owner and answers a single body", () => {
    expect(skeletonsOfOwner(byName, byOwner, undefined)).toBe(byName);
    expect(skeletonsOfOwner(byName, byOwner, "Other")).toBe(byName);
    expect(skeletonsOfOwner([instance], new Map([["", [instance]]]), "")).toEqual([instance]);
  });

  it("pairs each of several classes declaring the name with its own body", () => {
    const expand = ["if", "throw:ArgumentError"];
    const other = ["ref:call"];
    const classes = new Map([
      ["Filters.Before", [other]],
      ["CallTemplate.MethodCall", [expand]],
    ]);
    expect(skeletonsOfOwner([other, expand], classes, "CallTemplate.MethodCall")).toEqual([expand]);
    expect(skeletonsOfOwner([other, expand], classes, "Filters.Before")).toEqual([other]);
  });

  it("answers the one body a synthesized file module re-listed, for any owner", () => {
    const relisted = [instance, instance];
    const one = new Map([["", [instance]]]);
    expect(skeletonsOfOwner(relisted, one, undefined)).toEqual([instance]);
    expect(skeletonsOfOwner(relisted, one, "Deprecator")).toEqual([instance]);
  });
});

describe("recordSkeletonBody", () => {
  const instance = ["ref:extractOptionsBang", "loop"];
  const classMethod = ["ref:extractOptionsBang", "loop", "if"];
  const record = (order: [string, string, string[]][]) => {
    const bodies: SkeletonBodies = new Map();
    for (const [site, owner, skeleton] of order) recordSkeletonBody(bodies, site, owner, skeleton);
    return skeletonsByOwner(bodies);
  };

  it("pairs a re-listed top-level body under the top level and the namespace entity alike", () => {
    const byOwner = record([
      ["with.ts:148", "With", instance],
      ["with.ts:88", "ClassMethods", classMethod],
      ["with.ts:148", "", instance],
    ]);
    expect(byOwner).toEqual(
      new Map([
        ["With", [instance]],
        ["ClassMethods", [classMethod]],
        ["", [instance]],
      ]),
    );
    expect(skeletonsOfOwner([instance, classMethod, instance], byOwner, "")).toEqual([instance]);
    expect(skeletonsOfOwner([instance, classMethod, instance], byOwner, "With")).toEqual([
      instance,
    ]);
  });

  it("holds a body shared by two owners once, so either owner's pair compares it", () => {
    const shared = [...instance];
    const byOwner = record([
      ["inflector.ts:42", "Inflector", shared],
      ["inflector.ts:42", "", shared],
      ["inflector.ts:90", "Inflections", classMethod],
    ]);
    expect(skeletonsOfOwner([shared, shared, classMethod], byOwner, "Inflector")).toEqual([shared]);
    expect(skeletonsOfOwner([shared, shared, classMethod], byOwner, "")).toEqual([shared]);
  });
});

describe("ownerRecordsNothing", () => {
  // `dirty.ts` declares `forgetAttributeAssignments` twice: the top-level
  // function that holds the body (owner "") and the `Dirty` interface member
  // that types it for the host. Only the body records calls.
  const mixinShape = new Map([
    ["dirty.ts", new Map([["forgetAttributeAssignments", new Map([["", [["map"]]]])]])],
  ]);
  const owners = new Set(["", "Dirty"]);
  const bodyless = new Set(["Dirty"]);

  it("compares a bodyless declaration against the file's top-level body", () => {
    expect(
      ownerRecordsNothing(
        mixinShape,
        "dirty.ts",
        "forgetAttributeAssignments",
        "Dirty",
        owners,
        bodyless,
      ),
    ).toBe(false);
  });

  it("records nothing when a sibling CLASS carries the file's only body", () => {
    // `relation.ts` declares `first` on the `Relation` interface that types its
    // mixins and on `ExplainProxy`, whose one-line body is the file's only one.
    const ambiguous = new Map([
      ["relation.ts", new Map([["first", new Map([["ExplainProxy", [["execExplain"]]]])]])],
    ]);
    expect(
      ownerRecordsNothing(
        ambiguous,
        "relation.ts",
        "first",
        "Relation",
        new Set(["ExplainProxy", "Relation"]),
        new Set(["Relation"]),
      ),
    ).toBe(true);
  });

  it("records nothing for an owner the maps merely failed to key", () => {
    expect(
      ownerRecordsNothing(
        mixinShape,
        "dirty.ts",
        "forgetAttributeAssignments",
        "Dirty",
        owners,
        new Set(),
      ),
    ).toBe(true);
  });

  it("compares an owner that records its own body", () => {
    expect(
      ownerRecordsNothing(
        mixinShape,
        "dirty.ts",
        "forgetAttributeAssignments",
        "",
        owners,
        bodyless,
      ),
    ).toBe(false);
  });

  it("stays inert for a single-owner file and for an unresolved owner", () => {
    expect(
      ownerRecordsNothing(
        mixinShape,
        "dirty.ts",
        "forgetAttributeAssignments",
        "Dirty",
        new Set([""]),
        bodyless,
      ),
    ).toBe(false);
    expect(
      ownerRecordsNothing(
        mixinShape,
        "dirty.ts",
        "forgetAttributeAssignments",
        undefined,
        owners,
        bodyless,
      ),
    ).toBe(false);
  });
});

describe("declarationOnlyInFile", () => {
  // arel/crud.rb:6-47 is four module bodies; packages/arel/lib/crud.ts:10-24 is
  // a bare `interface Crud` with the four signatures, and the bodies were
  // inlined onto SelectManager (select-manager.ts:295-338).
  const bodyless = new Map([["crud.ts", new Map([["compileInsert", new Set(["Crud"])]])]]);
  const bodied = new Map([
    ["select-manager.ts", new Map([["compileInsert", new Set(["SelectManager"])]])],
  ]);

  it("reports a name whose only declaration in the file is a signature", () => {
    expect(declarationOnlyInFile("crud.ts", "compileInsert", bodyless, bodied)).toBe(true);
  });

  it("does not report a name the file declares with a body", () => {
    expect(declarationOnlyInFile("select-manager.ts", "compileInsert", bodyless, bodied)).toBe(
      false,
    );
  });

  it("does not report the settled mixin shape, whose interface sits beside the bodies", () => {
    // `Included<>` declares the mixin's members and the `this`-typed functions
    // they type live in the SAME file, so the name has a bodied declaration
    // there — see docs/porting/modules.md "Module mixins".
    const sameFileBodyless = new Map([
      ["relation/query-methods.ts", new Map([["where", new Set(["QueryMethods"])]])],
    ]);
    const sameFileBodied = new Map([
      ["relation/query-methods.ts", new Map([["where", new Set([""])]])],
    ]);
    expect(
      declarationOnlyInFile("relation/query-methods.ts", "where", sameFileBodyless, sameFileBodied),
    ).toBe(false);
  });

  it("does not report a name the file never declares", () => {
    expect(declarationOnlyInFile("crud.ts", "nope", bodyless, bodied)).toBe(false);
  });

  // `alias :build_having_clause :build_where_clause`
  // (relation/query_methods.rb:1654), ported as `buildHavingClause:
  // buildWhereClause` (relation/query-methods.ts:1890).
  const aliasBodyless = new Map([
    ["relation/query-methods.ts", new Map([["buildHavingClause", new Set(["QueryMethods"])]])],
  ]);
  const aliasNames = new Map([["relation/query-methods.ts", new Set(["buildHavingClause"])]]);

  it("does not report an alias binding paired with a Ruby alias entry", () => {
    expect(
      declarationOnlyInFile(
        "relation/query-methods.ts",
        "buildHavingClause",
        aliasBodyless,
        new Map(),
        "alias",
        aliasNames,
      ),
    ).toBe(false);
  });

  it("reports a bodyless member with no Ruby alias behind it", () => {
    expect(
      declarationOnlyInFile(
        "relation/query-methods.ts",
        "buildHavingClause",
        aliasBodyless,
        new Map(),
        undefined,
        aliasNames,
      ),
    ).toBe(true);
  });

  it("reports a Ruby alias whose TS member is not an alias binding", () => {
    expect(
      declarationOnlyInFile("crud.ts", "compileInsert", bodyless, new Map(), "alias", new Map()),
    ).toBe(true);
  });

  it("credits a register_detail entry, defined at run time on both sides", () => {
    expect(
      declarationOnlyInFile("crud.ts", "compileInsert", bodyless, new Map(), "register_detail"),
    ).toBe(false);
  });

  it("credits a define_model_callbacks entry, defined at run time on both sides", () => {
    expect(
      declarationOnlyInFile(
        "callbacks.ts",
        "beforeSave",
        new Map([["callbacks.ts", new Map([["beforeSave", new Set(["ClassMethods"])]])]]),
        new Map(),
        "define_model_callbacks",
      ),
    ).toBe(false);
  });

  it("credits a define_method_macro entry, defined at run time on both sides", () => {
    expect(
      declarationOnlyInFile(
        "options.ts",
        "verbose",
        new Map([["options.ts", new Map([["verbose", new Set(["Options"])]])]]),
        new Map(),
        "define_method_macro",
      ),
    ).toBe(false);
  });
});

describe("rubyMethodToTsForFqn", () => {
  it("credits an operator with a pinned TS spelling", () => {
    // arel/math.rb:9 `def +(other)` -> math.ts `add`.
    expect(rubyMethodToTsForFqn("Arel::Math", "+")).toEqual(["add"]);
  });

  it("leaves an operator with no pinned spelling dropped, exactly as before", () => {
    // `<<` means append on SelectManager, not `bitwiseShiftLeft`, so it is
    // unpinned there — neither expected nor reported missing.
    expect(rubyMethodToTsForFqn("Arel::SelectManager", "<<")).toBeNull();
    expect(rubyMethodToTsForFqn("Nothing::Pinned", "==")).toBeNull();
  });

  it("passes a non-operator straight through to rubyMethodToTs", () => {
    expect(rubyMethodToTsForFqn("Arel::Math", "compile_insert")).toEqual(
      rubyMethodToTs("compile_insert"),
    );
  });
});

describe("misplacedClusterVerdict", () => {
  const bodyless = new Map([
    ["cluster.ts", new Map([["compileInsert", new Set(["Crud"])]])],
    ["other.ts", new Map([["createInsert", new Set(["Crud"])]])],
  ]);
  const bodied = new Map([["other.ts", new Map([["compileInsert", new Set(["Host"])]])]]);

  it("scores declaration-only when every candidate in the cluster is bodyless", () => {
    expect(
      misplacedClusterVerdict(
        ["compileInsert"],
        new Set(["compileInsert"]),
        "cluster.ts",
        bodyless,
        bodied,
      ),
    ).toEqual({ kind: "declaration-only", tsName: "compileInsert" });
  });

  it("credits the first candidate the cluster declares with a body", () => {
    expect(
      misplacedClusterVerdict(
        ["compileInsert"],
        new Set(["compileInsert"]),
        "other.ts",
        bodyless,
        bodied,
      ),
    ).toEqual({ kind: "match", tsName: "compileInsert" });
  });

  it("prefers a bodied candidate over a bodyless one", () => {
    // `other.ts` declares createInsert bodyless and compileInsert bodied; the
    // bodied one is the port, whatever the candidate order.
    expect(
      misplacedClusterVerdict(
        ["createInsert", "compileInsert"],
        new Set(["createInsert", "compileInsert"]),
        "other.ts",
        bodyless,
        bodied,
      ),
    ).toEqual({ kind: "match", tsName: "compileInsert" });
  });

  it("is absent, not declaration-only, when the cluster declares no candidate", () => {
    // An ordinary miss: the cluster says nothing about the name, so there is no
    // signature to report in the declaration-only column.
    expect(
      misplacedClusterVerdict(["nope"], new Set(["compileInsert"]), "cluster.ts", bodyless, bodied),
    ).toEqual({ kind: "absent" });
  });
});

describe("resolvePortedWithArgsSigs (Rails-private prefix)", () => {
  const sig = (n: number): ParamInfo[] =>
    Array.from({ length: n }, (_, i) => ({ name: `a${i}`, kind: "required" }));

  it("resolves a name against the `_`-prefixed port of a Rails-private method", () => {
    const byFileName = new Map([["connection-pool.ts", new Map([["_connectionLease", [sig(1)]]])]]);
    const byNameInPkg = new Map([["_connectionLease", [sig(1)]]]);
    expect(
      resolvePortedWithArgsSigs(byFileName, byNameInPkg, "connection-pool.ts", "connectionLease"),
    ).toEqual([sig(1)]);
  });

  it("prefers the file's own `_`-prefixed member over the package pool's bare one", () => {
    const byFileName = new Map([["resolver.ts", new Map([["_query", [sig(0)]]])]]);
    const byNameInPkg = new Map([
      ["_query", [sig(0)]],
      ["query", [sig(4)]],
    ]);
    expect(resolvePortedWithArgsSigs(byFileName, byNameInPkg, "resolver.ts", "query")).toEqual([
      sig(0),
    ]);
  });

  it("prefers the unprefixed name when the file declares both", () => {
    const byFileName = new Map([
      [
        "pool.ts",
        new Map([
          ["lease", [sig(2)]],
          ["_lease", [sig(1)]],
        ]),
      ],
    ]);
    expect(resolvePortedWithArgsSigs(byFileName, new Map(), "pool.ts", "lease")).toEqual([sig(2)]);
  });

  it("does not strip a prefix the Ruby name itself carries", () => {
    const byFileName = new Map([["m.ts", new Map([["readAttribute", [sig(1)]]])]]);
    const byNameInPkg = new Map([["readAttribute", [sig(1)]]]);
    expect(resolvePortedWithArgsSigs(byFileName, byNameInPkg, "m.ts", "_readAttribute")).toEqual(
      [],
    );
  });
});

describe("predicatePairedWithBareTwin", () => {
  it("withholds a predicate paired with the TS port of its non-predicate twin", () => {
    expect(predicatePairedWithBareTwin("deep_merge?", "deepMerge", new Set(["deep_merge"]))).toBe(
      true,
    );
  });

  it("leaves a predicate alone when Ruby has no bare twin", () => {
    expect(predicatePairedWithBareTwin("permitted?", "permitted", new Set())).toBe(false);
  });

  it("leaves a predicate paired with its own spelling alone", () => {
    expect(predicatePairedWithBareTwin("deep_merge?", "isDeepMerge", new Set(["deep_merge"]))).toBe(
      false,
    );
  });

  it("ignores a non-predicate", () => {
    expect(predicatePairedWithBareTwin("deep_merge", "deepMerge", new Set(["deep_merge"]))).toBe(
      false,
    );
  });
});

describe("crossPackageIncludedMethodNames", () => {
  const manifest = {
    packages: {
      actioncontroller: { classes: {}, modules: {} },
      activesupport: {
        classes: {},
        modules: {
          "ActiveSupport::DeepMergeable": {
            name: "DeepMergeable",
            file: "deep-mergeable.ts",
            includes: [],
            extends: [],
            instanceMethods: [{ name: "deep_merge", params: [] }],
            classMethods: [],
          },
        },
      },
    },
  } as unknown as Parameters<typeof crossPackageIncludedMethodNames>[2];

  const host = {
    name: "Parameters",
    file: "metal/strong_parameters.rb",
    includes: ["ActiveSupport::DeepMergeable"],
    extends: [],
    instanceMethods: [],
    classMethods: [],
  } as unknown as ClassInfo;

  it("collects the names a host includes from another gem", () => {
    expect([...crossPackageIncludedMethodNames([host], "actioncontroller", manifest)]).toEqual([
      "deep_merge",
    ]);
  });

  it("skips the host's own package", () => {
    expect(crossPackageIncludedMethodNames([host], "activesupport", manifest).size).toBe(0);
  });

  it("ignores an unqualified include name", () => {
    const local = { ...host, includes: ["DeepMergeable"] };
    expect(crossPackageIncludedMethodNames([local], "actioncontroller", manifest).size).toBe(0);
  });
});

describe("ported-with-args population", () => {
  const method = (name: string, file: string): MethodInfo => ({
    name,
    visibility: "public",
    params: [{ name: "value", kind: "required" }],
    file,
  });

  it("admits an ordinary source file's signature and withholds a test helper's", () => {
    const maps = newTsPortedWithArgsMaps();
    recordTsPortedWithArgs(maps, method("buildFrom", "relation.ts"), "relation.ts", "Relation");
    recordTsPortedWithArgs(
      maps,
      method("fixtures", "test-helpers/fixtures.ts"),
      "test-helpers/fixtures.ts",
      "FixtureSet",
    );
    const sigs = (file: string, name: string) =>
      resolvePortedWithArgsSigs(maps.paramsByFileNameInPkg, maps.paramsByNameInPkg, file, name);

    expect(sigs("relation.ts", "buildFrom")).toHaveLength(1);
    expect(sigs("test-helpers/fixtures.ts", "fixtures")).toEqual([]);
  });

  it("withholds a member an interface resolves off another package and keeps a sibling file's", () => {
    const maps = newTsPortedWithArgsMaps();
    recordTsPortedWithArgs(
      maps,
      {
        ...method("fetch", "engine.ts"),
        declaredIn: "../../activesupport/dist/ordered-options.d.ts",
      },
      "engine.ts",
      "SolidQueueConfig",
    );
    recordTsPortedWithArgs(
      maps,
      { ...method("dig", "engine.ts"), declaredIn: "lib/options.ts" },
      "engine.ts",
      "SolidQueueConfig",
    );
    const sigs = (file: string, name: string) =>
      resolvePortedWithArgsSigs(maps.paramsByFileNameInPkg, maps.paramsByNameInPkg, file, name);

    expect(sigs("engine.ts", "fetch")).toEqual([]);
    expect(sigs("engine.ts", "dig")).toHaveLength(1);
  });

  it("pairs option keys by owner, so a sibling class masks neither side", () => {
    const maps = newTsPortedWithArgsMaps();
    const file = "schema-definitions.ts";
    const member = (optionKeys: string[], optionReads: string[]): MethodInfo => ({
      ...method("isDefinedFor", file),
      optionKeys,
      optionReads,
    });
    recordTsPortedWithArgs(maps, member(["name"], ["name"]), file, "IndexDefinition");
    recordTsPortedWithArgs(
      maps,
      member(["name", "validate"], ["name", "invented"]),
      file,
      "ForeignKeyDefinition",
    );
    const params = [{ name: "options", kind: "keyword_rest" as const }];
    const owned = (keys: string[]) => ({ keys, params });
    const ns = "ActiveRecord::ConnectionAdapters";
    const ruby = {
      byName: new Map([["defined_for?", owned(["name", "validate", "invented"])]]),
      byOwnerName: new Map([
        [
          rubyBodyKey(`${ns}::IndexDefinition`, "instance", "defined_for?"),
          owned(["name", "validate"]),
        ],
        [rubyBodyKey(`${ns}::IndexDefinition`, "class", "defined_for?"), owned(["unrelated"])],
        [
          rubyBodyKey(`${ns}::ForeignKeyDefinition`, "instance", "defined_for?"),
          owned(["name", "validate"]),
        ],
        [
          rubyBodyKey(`${ns}::CheckConstraintDefinition`, "instance", "defined_for?"),
          owned(["invented"]),
        ],
      ]),
    };
    const verdict = (owner: string) => {
      const pair = optionKeyPair(
        "defined_for?",
        "isDefinedFor",
        file,
        `${ns}::${owner}`,
        "instance",
        ruby,
        maps,
      )!;
      return matchOptionKeysAgainst(pair.ruby.keys, pair.candidates, [], pair.reads);
    };

    expect(verdict("IndexDefinition")).toEqual({
      comparable: true,
      missingInTs: ["validate"],
      extraInTs: [],
    });
    expect(verdict("ForeignKeyDefinition")).toEqual({
      comparable: true,
      missingInTs: [],
      extraInTs: ["invented"],
    });
    const mixin = optionKeyPair(
      "defined_for?",
      "isDefinedFor",
      file,
      "Mixin",
      "instance",
      ruby,
      maps,
    );
    expect(mixin?.owned).toBe(false);
    expect(mixin?.ruby.keys).toEqual(["name", "validate", "invented"]);
  });
});

describe("predicateKindMismatch", () => {
  it.each([
    ["active_connection?", "activeConnection", [false], true],
    ["active_connection?", "isActiveConnection", [false], false],
    ["in_use?", "inUse", [true], false],
    ["in_use?", "inUse", [undefined], false],
    ["in_use?", "inUse", [false, undefined], false],
    ["active_connection", "activeConnection", [false], false],
  ] as const)("%s matched by %s admitting %j is %s", (rubyName, tsName, admits, expected) => {
    expect(predicateKindMismatch(rubyName, tsName, admits)).toBe(expected);
  });
});

describe("copyHookClaimed", () => {
  it("lets one TS dup answer only one of the file's two copy hooks", () => {
    const enrolled = [...PROTOCOL_DEFINITION_ENROLLED_PACKAGES][0];
    const tsMethods = new Set(["dup"]);
    const claims = new Set<string>();
    const matchOf = (rubyName: string) => {
      const match = (rubyMethodToTs(rubyName, undefined, enrolled) ?? []).find(
        (c) => tsMethods.has(c) && !copyHookClaimed(rubyName, c, claims),
      );
      if (match !== undefined && COPY_HOOKS.has(rubyName)) claims.add(match);
      return match;
    };
    expect(matchOf("initialize_copy")).toBe("dup");
    expect(matchOf("initialize_dup")).toBeUndefined();
  });

  it("does not hold a claim against a name that is not a copy hook", () => {
    expect(copyHookClaimed("dup", "dup", new Set(["dup"]))).toBe(false);
    expect(copyHookClaimed("initialize_dup", "dup", new Set(["clone"]))).toBe(false);
  });
});

describe("rubyDefinitionBreakdown", () => {
  function m(name: string, file: string): MethodInfo {
    return { name, visibility: "public", params: [], file };
  }
  function entity(fqn: string, file: string, names: string[], klass: string[] = []) {
    return {
      fqn,
      info: {
        ...cls(file, fqn),
        instanceMethods: names.map((n) => m(n, file)),
        classMethods: klass.map((n) => m(n, file)),
      },
    };
  }
  const skipName = [...SKIP][0];
  const scoped = SCOPED_SKIP_GROUPS.filter(
    (g) => g.tsMirrorName === undefined && g.packages === undefined,
  )
    .flatMap((g) => g.names.map((name) => ({ name, rubyFile: g.rubyFiles[0] })))
    .find(({ name }) => rubyMethodToTs(name) !== null)!;

  it("puts every definition in exactly one bucket", () => {
    const breakdown = rubyDefinitionBreakdown(
      [
        entity("Foo", "foo.rb", ["bar", "baz", skipName, "=="], ["bar"]),
        entity("Qux", "foo.rb", ["bar"]),
        entity("Skipped", scoped.rubyFile, [scoped.name, "real_method"]),
        entity("Parallelization::Server", "testing/parallelization/server.rb", ["bar"]),
        entity("OnlySkipped", "only_skipped.rb", [skipName]),
      ],
      "activesupport",
      () => true,
    );
    expect(breakdown).toEqual({
      definitions: 10,
      excludedFile: 1,
      rowlessFile: 1,
      globalSkip: 1,
      scopedSkip: 1,
      operator: 1,
      sameNameCollapse: 1,
      ownRow: 4,
    });
  });

  it("gives then its own row everywhere but the file its scoped skip names", () => {
    const breakdown = rubyDefinitionBreakdown(
      [
        entity("Arel::Nodes::Case", "nodes/case.rb", ["then"]),
        entity("ActiveRecord::Relation", "relation.rb", ["then", "load"]),
      ],
      "activerecord",
      () => true,
    );
    expect(breakdown.ownRow).toBe(2);
    expect(breakdown.scopedSkip).toBe(1);
  });

  it("counts only the definitions the mode admits", () => {
    const breakdown = rubyDefinitionBreakdown(
      [entity("Foo", "foo.rb", ["bar", "baz"])],
      "activesupport",
      (rm) => rm.name === "bar",
    );
    expect(breakdown.definitions).toBe(1);
    expect(breakdown.ownRow).toBe(1);
  });
});

describe("rubyCallToTsForReceivers", () => {
  it("accepts a TS `.new` call for an ivar-receiver `new` in a file defining an instance `new`", () => {
    expect(rubyCallToTsForReceivers("new", "actiondispatch", { new: ["ivar"] }, true)).toEqual([
      "constructor",
      "new",
    ]);
  });

  it("keeps expecting constructor alone for `Klass.new`", () => {
    expect(rubyCallToTsForReceivers("new", "actiondispatch", { new: ["const"] }, true)).toEqual([
      "constructor",
    ]);
    expect(
      rubyCallToTsForReceivers("new", "actiondispatch", { new: ["const", "ivar"] }, true),
    ).toEqual(["constructor"]);
  });

  it("keeps expecting constructor alone where the file defines no instance `new`", () => {
    expect(rubyCallToTsForReceivers("new", "actiondispatch", { new: ["ivar"] }, false)).toEqual([
      "constructor",
    ]);
    expect(rubyCallToTsForReceivers("new", "actiondispatch", undefined, true)).toEqual([
      "constructor",
    ]);
  });
});

describe("unreachableSingletonCallsDropped", () => {
  const all = { has: () => true };
  it("drops an expr-receiver call to a singleton-only method from an instance body", () => {
    const s = unreachableSingletonCallsDropped(all, "instance", { split: ["expr"] }, () => true);
    expect(s.has("split")).toBe(false);
  });
  it("keeps a self.class call", () => {
    expect(
      unreachableSingletonCallsDropped(all, "instance", { split: ["class"] }, () => true).has(
        "split",
      ),
    ).toBe(true);
    expect(
      unreachableSingletonCallsDropped(
        all,
        "instance",
        { split: ["expr", "class"] },
        () => true,
      ).has("split"),
    ).toBe(true);
  });

  it("keeps a self call, a class body, and an instance-defined method", () => {
    expect(
      unreachableSingletonCallsDropped(all, "instance", { split: ["self"] }, () => true).has(
        "split",
      ),
    ).toBe(true);
    expect(
      unreachableSingletonCallsDropped(all, "class", { split: ["expr"] }, () => true).has("split"),
    ).toBe(true);
    expect(
      unreachableSingletonCallsDropped(all, "instance", { split: ["expr"] }, () => false).has(
        "split",
      ),
    ).toBe(true);
  });
});

describe("augmentsForeignClass", () => {
  const src = [
    'declare module "@blazetrails/mail/elements/address" {',
    "  interface Address {",
    "    equals(other: unknown): boolean;",
    "  }",
    "}",
    "export class Local {}",
  ].join("\n");

  it("answers a class the declare module block reopens", () => {
    expect(augmentsForeignClass(src, "Address")).toBe(true);
  });

  it("does not answer a class outside the block", () => {
    expect(augmentsForeignClass(src, "Local")).toBe(false);
    expect(augmentsForeignClass(src, "Message")).toBe(false);
  });

  it("answers a class whose method is defined by its constant path", () => {
    const reopen = 'rbModDefineMethod(Devise.Mapping!, "routes", {});';
    expect(augmentsForeignClass(reopen, "Mapping")).toBe(true);
    expect(augmentsForeignClass(reopen, "Devise")).toBe(false);
    expect(augmentsForeignClass('Devise.Mapping!.addModule("x");', "Mapping")).toBe(false);
  });
});

describe("superclassesMatch with a constantized Ruby superclass", () => {
  it("accepts any TS superclass", () => {
    expect(superclassesMatch(null, ["ParentController"], "DeviseController", undefined, true)).toBe(
      true,
    );
  });

  it("reports a class with no extends as a mismatch", () => {
    expect(superclassesMatch(null, [], "DeviseController", undefined, true)).toBe(false);
  });
});

describe("importsForeignClass", () => {
  it("answers a class imported as a value from another package", () => {
    const reopen = [
      "import {",
      "  FixtureSet,",
      "  type FixtureSetHost,",
      "  GlobalID,",
      '} from "@blazetrails/globalid";',
    ].join("\n");
    const namespaceOnly = { instanceMethods: [], classMethods: [], includes: [], extends: [] };
    expect(importsForeignClass(reopen, "GlobalID", namespaceOnly)).toBe(true);
    expect(importsForeignClass(reopen, "FixtureSetHost", namespaceOnly)).toBe(false);
    expect(augmentsForeignClass(reopen, "GlobalID")).toBe(false);
  });

  it("answers a class imported under an alias", () => {
    const source = 'import { Mapper, RouteSet as RoutingRouteSet } from "@blazetrails/actionpack";';
    const namespaceOnly = { instanceMethods: [], classMethods: [], includes: [], extends: [] };
    expect(importsForeignClass(source, "RouteSet", namespaceOnly)).toBe(true);
  });

  it("requires the prepend a Ruby reopen makes", () => {
    const source =
      'import { RouteSet as RoutingRouteSet } from "@blazetrails/actionpack";\nprepend(RoutingRouteSet, RouteSet);';
    const reopen = {
      instanceMethods: [],
      classMethods: [],
      includes: [],
      extends: [],
      prepends: ["Devise::RouteSet"],
    };
    expect(importsForeignClass(source, "RouteSet", reopen)).toBe(true);
    expect(importsForeignClass(source.split("\n")[0], "RouteSet", reopen)).toBe(false);
  });

  it("does not answer an imported class the Ruby file defines members on", () => {
    const uses = 'import { GlobalID } from "@blazetrails/globalid";';
    const defines = {
      instanceMethods: [{ name: "locate" }] as unknown as ClassInfo["instanceMethods"],
      classMethods: [],
      includes: [],
      extends: [],
    };
    expect(importsForeignClass(uses, "GlobalID", defines)).toBe(false);
  });
});

describe("includeCreditPairsAnOverride", () => {
  it("skips a flattened mixin method whose credited file ports the includer's own override", () => {
    expect(
      includeCreditPairsAnOverride(
        "commands/hashes.rb",
        new Set(["himport_prepare"]),
        "himport_prepare",
      ),
    ).toBe(true);
  });

  it("compares a flattened mixin method the credited file's Ruby mirror does not define", () => {
    expect(
      includeCreditPairsAnOverride("attribute_methods.rb", new Set(["save"]), "init_internals"),
    ).toBe(false);
  });

  it("compares a method that is not flattened from a mixin", () => {
    expect(
      includeCreditPairsAnOverride(undefined, new Set(["himport_prepare"]), "himport_prepare"),
    ).toBe(false);
  });
});

describe("underscoredHostHomonym", () => {
  const credit = { tsName: "client" };

  it("rejects the host's own _x for a mixin method credited as x", () => {
    expect(underscoredHostHomonym("_client", "client", credit)).toBe(true);
  });

  it("keeps the bare spelling, an underscored Ruby name and an uncredited method", () => {
    expect(underscoredHostHomonym("client", "client", credit)).toBe(false);
    expect(underscoredHostHomonym("_client", "_client", credit)).toBe(false);
    expect(underscoredHostHomonym("_client", "client", null)).toBe(false);
  });

  it("keeps _x where the mixin's own file ports it as _x", () => {
    expect(underscoredHostHomonym("_client", "client", { tsName: "_client" })).toBe(false);
  });
});
