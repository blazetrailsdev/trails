// Pure TS-test parser: turns a single test file's source into a
// {@link TestFileInfo} (including each test's adapter/feature {@link TestGate}).
// Kept free of filesystem/glob deps so it can be imported by unit tests and by
// the comparison; the file-walking CLI entrypoint lives in extract-ts-tests.ts.

import * as ts from "typescript-5";
import {
  NON_ASSERTION_TRAILS_HELPERS,
  VALUE_BEARING_KINDS,
  normalizeTrailsKind,
} from "./assertion-kinds.js";
import {
  ADAPTER_GATE_WRAPPERS,
  assertRegisteredGateWrapper,
  finalizeGate,
  gateFromGuardExpr,
  gateFromWrapper,
  mergeGate,
} from "./gates.js";
import type { TestFileInfo, TestGate } from "./types.js";
import { getPath } from "../sibling.js";

const GATING_MODIFIERS = new Set(["skipIf", "runIf"]);

/**
 * Does a call's callee identifier name it an assertion? The camelCase twin of
 * the Ruby extractor's `assertion_method?` (extract-ruby-tests.rb) — matched by
 * PREFIX (not a fixed list) so both sides symmetrically count the full breadth
 * of Rails assertions: the `assert*`/`refute*` families incl. custom helpers
 * (`assertQueriesCount`, `assertNoQueries`, `assertCycle`, …), the `must*`/
 * `wont*` spec forms, the bare `expect(...)` primitive, and trails' own
 * `expect*` assertion helpers (`expectQuotedColumnInSql`, `expectValueInRow`)
 * that stand in for a Rails `assert_*` twin. The `[A-Z]|$` anchor keeps
 * look-alikes (`assertion`, `asserted`, `expected`) out. Only the inner
 * `expect(x)` call in an `expect(x).toEqual(y)` chain has an identifier callee,
 * so each chain counts once.
 *
 * NON_ASSERTION_TRAILS_HELPERS (assertion-kinds.ts) carves out the `must*`
 * names that are normalizers rather than assertions; see it for why.
 */
function isAssertionCallee(name: string): boolean {
  if (NON_ASSERTION_TRAILS_HELPERS.has(name)) return false;
  return /^(assert|refute|expect)([A-Z]|$)/.test(name) || /^(must|wont)[A-Z]/.test(name);
}

// Depth cap for recursive helper expansion (see countAssertions). Deep enough
// for real Rails/trails helper chains (`doDumpIndexTestsForSchema` →
// `doDumpIndexAssertionsForOneIndex`) without risk of runaway recursion; the
// per-path `visiting` set already breaks cycles, this bounds fan-out depth.
const MAX_HELPER_DEPTH = 5;

/**
 * One same-file helper definition: its body plus the source range of the
 * lexical scope (the enclosing block / describe callback body, or the file)
 * that the declaration is visible in.
 */
interface HelperDef {
  body: ts.Node;
  lambda: boolean;
  scopeStart: number;
  scopeEnd: number;
  sourceFile?: ts.SourceFile;
}

/**
 * Same-file non-assertion helper functions — any `function` declaration and any
 * `const foo = (...) => …` / `= function …`, at ANY nesting depth (the walk
 * descends the whole file, not just top-level statements) — keyed by name, so a
 * test that delegates its assertions to a helper (e.g. `testCopyTable`) has the
 * helper's asserts folded into its count. The Ruby twin collects same-file
 * `def`s the same way (extract-ruby-tests.rb `collect_helper_defs`).
 *
 * Resolution is SCOPE-AWARE: each name maps to every definition of it, and
 * {@link resolveHelper} picks the innermost one whose scope range contains the
 * call site. Two same-named helpers in different `describe` suites therefore no
 * longer collide — each suite's tests expand their own. The Ruby side resolves
 * symmetrically, by innermost enclosing class/module rather than source range.
 *
 * Still static: a receiver call (`obj.foo()`) folds only where `obj` is declared
 * as an instance of a same-file class ({@link addInstanceMethods}); other
 * receivers and runtime-dispatched helpers are out of scope.
 */
export type HelperMap = Map<string, HelperDef[]>;

/**
 * The TS twin of extract-ruby-tests.rb's `LIB_TEST_MODULES`: a namespace of
 * `test*` functions a package's LIB exports, which a test case mounts by
 * calling them (`Tests.testToKey(model)`) where Rails `include`s the module
 * (activemodel/test/cases/lint_test.rb:6). Only-grow, like its twin.
 */
export const LIB_TEST_MODULES: Record<string, string> = {
  Tests: "packages/activemodel/lib/lint.ts",
};

/**
 * The functions of `namespace` in a lib file, keyed `Namespace.fn`, the name a
 * call site reaches one by (`Tests.testToKey`, `Lint.Tests.testToKey`). A
 * body's own helper calls are not folded, as the Ruby walk of the lib file
 * folds none.
 */
export function collectLibTests(content: string, file: string, namespace: string): HelperMap {
  const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.ESNext, true);
  const tests: HelperMap = new Map();
  const walk = (n: ts.Node, inside: boolean) => {
    if (inside && ts.isFunctionDeclaration(n) && n.name && n.body) {
      tests.set(`${namespace}.${n.name.text}`, [
        { body: n.body, lambda: false, scopeStart: 0, scopeEnd: Infinity, sourceFile },
      ]);
      return;
    }
    const enters = ts.isModuleDeclaration(n) && n.name.text === namespace;
    ts.forEachChild(n, (c) => walk(c, inside || enters));
  };
  walk(sourceFile, false);
  return tests;
}

/**
 * The TS twin of extract-ruby-tests.rb's `REQUIRED_TEST_MODULES`: a function
 * that registers a shared suite's `it`s, exported from a test-helpers file and
 * called by each test file that mirrors a Ruby class `include`-ing the module
 * (actioncable `subscription_adapter/common.rb`). Its cases are credited to
 * every calling file, as the Ruby side emits them for every including file.
 * Only-grow, like its twin.
 */
export const REQUIRED_TEST_MODULES: Record<string, string> = {
  commonSubscriptionAdapterTest: "packages/actioncable/test/support/subscription-adapter/common.ts",
  channelPrefixTest: "packages/actioncable/test/support/subscription-adapter/channel-prefix.ts",
  cacheDeleteMatchedBehavior:
    "packages/activesupport/test/cache/behaviors/cache-delete-matched-behavior.ts",
  cacheIncrementDecrementBehavior:
    "packages/activesupport/test/cache/behaviors/cache-increment-decrement-behavior.ts",
  cacheInstrumentationBehavior:
    "packages/activesupport/test/cache/behaviors/cache-instrumentation-behavior.ts",
  cacheLoggingBehavior: "packages/activesupport/test/cache/behaviors/cache-logging-behavior.ts",
  cacheStoreBehavior: "packages/activesupport/test/cache/behaviors/cache-store-behavior.ts",
  cacheStoreCoderBehavior:
    "packages/activesupport/test/cache/behaviors/cache-store-coder-behavior.ts",
  cacheStoreCompressionBehavior:
    "packages/activesupport/test/cache/behaviors/cache-store-compression-behavior.ts",
  cacheStoreFormatVersionBehavior:
    "packages/activesupport/test/cache/behaviors/cache-store-format-version-behavior.ts",
  cacheStoreSerializerBehavior:
    "packages/activesupport/test/cache/behaviors/cache-store-serializer-behavior.ts",
  cacheStoreVersionBehavior:
    "packages/activesupport/test/cache/behaviors/cache-store-version-behavior.ts",
  connectionPoolBehavior: "packages/activesupport/test/cache/behaviors/connection-pool-behavior.ts",
  encodedKeyCacheBehavior:
    "packages/activesupport/test/cache/behaviors/encoded-key-cache-behavior.ts",
  failureRaisingBehavior: "packages/activesupport/test/cache/behaviors/failure-raising-behavior.ts",
  failureSafetyBehavior: "packages/activesupport/test/cache/behaviors/failure-safety-behavior.ts",
  localCacheBehavior: "packages/activesupport/test/cache/behaviors/local-cache-behavior.ts",
  testsBasics: "packages/i18n/test/support/tests/basics.ts",
  testsDefaults: "packages/i18n/test/support/tests/defaults.ts",
  testsInterpolation: "packages/i18n/test/support/tests/interpolation.ts",
  testsLink: "packages/i18n/test/support/tests/link.ts",
  testsLookup: "packages/i18n/test/support/tests/lookup.ts",
  testsPluralization: "packages/i18n/test/support/tests/pluralization.ts",
  testsProcs: "packages/i18n/test/support/tests/procs.ts",
  testsLocalizationDate: "packages/i18n/test/support/tests/localization/date.ts",
  testsLocalizationDateTime: "packages/i18n/test/support/tests/localization/date-time.ts",
  testsLocalizationTime: "packages/i18n/test/support/tests/localization/time.ts",
  testsLocalizationProcs: "packages/i18n/test/support/tests/localization/procs.ts",
  eastSlavic: "packages/trails-i18n/test/unit/pluralization/east-slavic.ts",
  oneFewOtherFormsLanguage: "packages/trails-i18n/test/unit/pluralization/one-few-other.ts",
  oneOtherFormsLanguage: "packages/trails-i18n/test/unit/pluralization/one-other.ts",
  oneTwoOtherFormsLanguage: "packages/trails-i18n/test/unit/pluralization/one-two-other.ts",
  oneUpto2OtherFormsLanguage: "packages/trails-i18n/test/unit/pluralization/one-upto-two-other.ts",
  oneWithZeroOtherFormsLanguage:
    "packages/trails-i18n/test/unit/pluralization/one-with-zero-other.ts",
  anOrdinaryPluralizationRule: "packages/trails-i18n/test/unit/pluralization/ordinary.ts",
  otherFormLanguage: "packages/trails-i18n/test/unit/pluralization/other.ts",
  romanianLanguage: "packages/trails-i18n/test/unit/pluralization/romanian.ts",
  westSlavic: "packages/trails-i18n/test/unit/pluralization/west-slavic.ts",
  anOrdinaryTransliterationRule: "packages/trails-i18n/test/unit/transliteration/ordinary.ts",
  ukrainianTransliteration: "packages/trails-i18n/test/unit/transliteration/ukrainian.ts",
  oAuth2StrategyTests: "packages/omniauth-facebook/test/support/shared-examples.ts",
  twoFactorAuthenticatable:
    "packages/devise-two-factor/lib/spec-helpers/two-factor-authenticatable-shared-examples.ts",
  twoFactorBackupable:
    "packages/devise-two-factor/lib/spec-helpers/two-factor-backupable-shared-examples.ts",
  aDslFeature: "packages/flipper/test/spec-helper.ts",
  aFlipperAdapter: "packages/flipper/lib/spec/shared-adapter-specs.ts",
  anAdapterThatStoresItsSyncVersion: "packages/flipper/lib/spec/shared-adapter-specs.ts",
  sharedAdapterTests: "packages/flipper/lib/test/shared-adapter-test.ts",
};

/**
 * The TS twin of extract-ruby-tests.rb's `LINT_TEST_MODULES`: the functions
 * registering redis-rb's `Lint::*` suites. Their names (`Lists`, `Json`) are
 * common enough that another package can call its own, so they are credited
 * only in the package they are keyed by.
 */
export const LINT_TEST_MODULES: Record<string, Record<string, string>> = {
  redis: {
    Arrays: "packages/redis/test/lint/arrays.ts",
    Authentication: "packages/redis/test/lint/authentication.ts",
    Bless: "packages/redis/test/lint/bless.ts",
    BlockingCommands: "packages/redis/test/lint/blocking-commands.ts",
    Hashes: "packages/redis/test/lint/hashes.ts",
    Himport: "packages/redis/test/lint/himport.ts",
    HyperLogLog: "packages/redis/test/lint/hyper-log-log.ts",
    Json: "packages/redis/test/lint/json.ts",
    Lists: "packages/redis/test/lint/lists.ts",
    Search: "packages/redis/test/lint/search.ts",
    Sets: "packages/redis/test/lint/sets.ts",
    SortedSets: "packages/redis/test/lint/sorted-sets.ts",
    Streams: "packages/redis/test/lint/streams.ts",
    Strings: "packages/redis/test/lint/strings.ts",
    ValueTypes: "packages/redis/test/lint/value-types.ts",
    VectorSets: "packages/redis/test/lint/vector-sets.ts",
  },
};

/** The top-level function `name` declared in a required test-module file. */
export function collectRequiredTests(content: string, file: string, name: string): HelperMap {
  const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.ESNext, true);
  const tests: HelperMap = new Map();
  for (const n of sourceFile.statements) {
    if (ts.isFunctionDeclaration(n) && n.name?.text === name && n.body) {
      tests.set(name, [
        { body: n.body, lambda: false, scopeStart: 0, scopeEnd: Infinity, sourceFile },
      ]);
    }
  }
  return tests;
}

function isReceiverExpect(call: ts.CallExpression): boolean {
  if (
    !ts.isPropertyAccessExpression(call.expression) ||
    call.expression.name.text !== "expect" ||
    expectChainMatcher(call) !== null
  ) {
    return false;
  }
  const [name, retval] = call.arguments;
  return (
    name !== undefined &&
    retval !== undefined &&
    ts.isStringLiteralLike(name) &&
    !ts.isStringLiteralLike(retval) &&
    !ts.isArrayLiteralExpression(retval) &&
    !ts.isObjectLiteralExpression(retval)
  );
}

/**
 * The test-case instance a Rails test helper is called on: Rails calls its
 * private helpers bare (`assert_recognizes`, `actionpack/test/controller/resources_test.rb:1178-1470`),
 * and trails calls the ported `TestCase` methods on `self()`, the `testCase`
 * fixture, or the suite's `tc` / `t` instance (`tc = new ResourcesTest(task.name)`,
 * `t = testCase as TestRoutingMapper`).
 */
function isTestObject(owner: ts.Expression): boolean {
  if (ts.isCallExpression(owner)) owner = owner.arguments.length === 0 ? owner.expression : owner;
  if (ts.isPropertyAccessExpression(owner) && owner.name.text === "openSession") {
    owner = owner.expression;
  }
  return (
    ts.isIdentifier(owner) &&
    (owner.text === "self" ||
      owner.text === "testCase" ||
      owner.text === "test" ||
      owner.text === "tc" ||
      owner.text === "t" ||
      owner.text === "session" ||
      isOpenedSession(owner))
  );
}

function isOpenedSession(name: ts.Identifier): boolean {
  for (let node: ts.Node = name; node; node = node.parent) {
    if (!ts.isBlock(node)) continue;
    for (const statement of node.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const { name: local, initializer } of statement.declarationList.declarations) {
        if (!ts.isIdentifier(local) || local.text !== name.text || !initializer) continue;
        if (!ts.isCallExpression(initializer)) return false;
        const callee = initializer.expression;
        const opener = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
        return ts.isIdentifier(opener) && opener.text === "openSession";
      }
    }
  }
  return false;
}

function isAssertionDotCall(expression: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(expression) &&
    expression.name.text === "call" &&
    ts.isIdentifier(expression.expression) &&
    isAssertionCallee(expression.expression.text)
  );
}

function helperCalleeArguments(call: ts.CallExpression): readonly ts.Expression[] {
  return isAssertionDotCall(call.expression) ? call.arguments.slice(1) : call.arguments;
}

/**
 * `mustBe(obj, "isEmpty")` / `wontBe(obj, "isEmpty")` with no third operand are
 * minitest's `assert_predicate` / `refute_predicate`, the twin of the Ruby
 * extractor's PREDICATE_FORMS (`assert_operator`'s `UNDEFINED == o2` arm,
 * vendor/minitest/v6.0.6/lib/minitest/assertions.rb:293-294).
 */
function predicateFormOf(name: string, args: readonly ts.Expression[]): string | null {
  if (
    name === "assertOperator" &&
    args.length === 3 &&
    ts.isStringLiteralLike(args[1]) &&
    /^[A-Za-z_$][\w$]*\??$/.test(args[1].text)
  )
    return "assertPredicate";
  if (args.length !== 2) return null;
  const nilPred = ts.isStringLiteralLike(args[1]) && args[1].text === "isNil";
  if (name === "mustBe") return nilPred ? "assertNil" : "assertPredicate";
  if (name === "wontBe") return nilPred ? "refuteNil" : "refutePredicate";
  return null;
}

function helperCalleeName(expression: ts.Expression, helpers: HelperMap): string | null {
  if (ts.isIdentifier(expression)) return expression.text;
  if (!ts.isPropertyAccessExpression(expression)) return null;
  if (isAssertionDotCall(expression)) return (expression.expression as ts.Identifier).text;
  const owner = expression.expression;
  if (
    ts.isIdentifier(owner) &&
    owner.text === "expect" &&
    (expression.name.text === "poll" || expression.name.text === "element")
  ) {
    return "expect";
  }
  if (ts.isIdentifier(owner) && helpers.has(`${owner.text}.${expression.name.text}`)) {
    return `${owner.text}.${expression.name.text}`;
  }
  if (isTestObject(owner)) return expression.name.text;
  const namespace = ts.isIdentifier(owner)
    ? owner.text
    : ts.isPropertyAccessExpression(owner)
      ? owner.name.text
      : null;
  const key = `${namespace}.${expression.name.text}`;
  return namespace !== null && helpers.has(key) ? key : null;
}

function collectHelpers(sourceFile: ts.SourceFile): HelperMap {
  const helpers: HelperMap = new Map();
  const add = (name: string, body: ts.Node, scope: ts.Node, lambda: boolean) => {
    const defs = helpers.get(name) ?? [];
    defs.push({ body, lambda, scopeStart: scope.pos, scopeEnd: scope.end });
    helpers.set(name, defs);
  };
  const walk = (n: ts.Node, scope: ts.Node) => {
    if (ts.isFunctionDeclaration(n) && n.name && n.body) {
      add(n.name.text, n.body, scope, false);
    } else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      const init = n.initializer;
      if ((ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && init.body) {
        add(n.name.text, init.body, scope, true);
      }
    }
    const inner = ts.isBlock(n) || ts.isModuleBlock(n) || ts.isCaseBlock(n) ? n : scope;
    ts.forEachChild(n, (c) => walk(c, inner));
  };
  walk(sourceFile, sourceFile);
  addInstanceMethods(sourceFile, add);
  return helpers;
}

/**
 * The methods of a same-file test class, keyed `instance.method` for each
 * variable declared as an instance of it (`let tc: LegacyRouteSetTests`,
 * `const tc = new LegacyRouteSetTests()`), so `tc.testNamedRouteMethod()` folds
 * like a bare call. This is the TS shape of a Rails test calling a helper
 * instance method of its own class bare (`routing_test.rb:839-842`), which the
 * Ruby twin folds as a same-file `def`.
 */
function addInstanceMethods(
  sourceFile: ts.SourceFile,
  add: (name: string, body: ts.Node, scope: ts.Node, lambda: boolean) => void,
): void {
  const classes = new Map<string, ts.MethodDeclaration[]>();
  for (const stmt of sourceFile.statements) {
    if (!ts.isClassDeclaration(stmt) || !stmt.name) continue;
    const methods = stmt.members.filter(
      (m): m is ts.MethodDeclaration => ts.isMethodDeclaration(m) && !!m.body,
    );
    classes.set(stmt.name.text, methods);
  }
  if (classes.size === 0) return;
  const className = (decl: ts.VariableDeclaration): string | null => {
    const type = decl.type;
    if (type && ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
      return type.typeName.text;
    }
    const init = decl.initializer;
    if (init && ts.isNewExpression(init) && ts.isIdentifier(init.expression)) {
      return init.expression.text;
    }
    return null;
  };
  const walk = (n: ts.Node, scope: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) {
      const methods = classes.get(className(n) ?? "");
      for (const m of methods ?? []) {
        if (ts.isIdentifier(m.name) && !isAssertionCallee(m.name.text))
          add(`${n.name.text}.${m.name.text}`, m.body!, scope, false);
      }
    }
    const inner = ts.isBlock(n) || ts.isModuleBlock(n) || ts.isCaseBlock(n) ? n : scope;
    ts.forEachChild(n, (c) => walk(c, inner));
  };
  walk(sourceFile, sourceFile);
}

/**
 * The helper definition of `name` visible from a call site at position `pos` —
 * the innermost enclosing scope wins, so a suite-local helper shadows a
 * file-level one of the same name.
 *
 * When nothing lexically encloses the call site, an UNAMBIGUOUS (single)
 * definition elsewhere in the file still resolves: the old flat behavior, kept
 * so a helper reached across sibling scopes (the TS analogue of Ruby's
 * `include`d-module helpers) keeps folding in. Scope only disambiguates the
 * genuinely colliding case — several same-named definitions — which is exactly
 * the wrong-body risk this resolution exists to remove.
 */
function resolveHelper(helpers: HelperMap, name: string, pos: number): HelperDef | null {
  const defs = helpers.get(name);
  if (!defs || defs.length === 0) return null;
  let best: HelperDef | null = null;
  for (const def of defs) {
    if (pos < def.scopeStart || pos > def.scopeEnd) continue;
    if (!best || def.scopeStart > best.scopeStart) best = def;
  }
  if (best) return best;
  return defs.length === 1 ? defs[0] : null;
}

/**
 * Is this helper declared lexically INSIDE the test body being counted?
 *
 * The Ruby extractor counts a lambda assigned to a local and `.call`ed N times
 * ONCE — the lambda body is part of the test's own source, and Ripper sees no
 * `def` to expand. A faithful port of that shape (an arrow function assigned to
 * a local, called N times) would otherwise score N+1 copies here: once
 * lexically, because the declaration sits in the test subtree the walk already
 * descends, and once more per call site. So an inline declaration is counted
 * only where it is written, and its call sites contribute nothing — including
 * when the local is itself named `assert*`, which `isAssertionCallee` would
 * otherwise read as an assertion.
 */
function isInlineDef(def: HelperDef, rootStart: number, rootEnd: number): boolean {
  return def.lambda && def.body.pos >= rootStart && def.body.end <= rootEnd;
}

/**
 * Non-deduplicated count of assertion calls in a test node's subtree, folding
 * in calls to same-file non-assertion helpers (recursively, depth-capped, with
 * a per-path cycle guard). Blocks/callbacks passed to a helper are counted
 * lexically (they live in the test subtree); the helper's OWN body is expanded
 * once per call site. Loops/branches are counted statically (as written), not
 * per runtime iteration — matching the Ruby extractor.
 */
function countAssertions(
  node: ts.Node,
  helpers: HelperMap,
  depth = 0,
  visiting: Set<string> = new Set(),
  rootStart: number = node.pos,
  rootEnd: number = node.end,
): number {
  let count = 0;
  const walk = (n: ts.Node) => {
    const name = ts.isCallExpression(n) ? helperCalleeName(n.expression, helpers) : null;
    if (name !== null) {
      const def = resolveHelper(helpers, name, n.pos);
      if (def === null || !isInlineDef(def, rootStart, rootEnd)) {
        if (isAssertionCallee(name)) {
          count++;
        } else if (def && depth < MAX_HELPER_DEPTH && !visiting.has(name)) {
          visiting.add(name);
          const inner = def.sourceFile ? new Map() : helpers;
          count += countAssertions(def.body, inner, depth + 1, visiting, rootStart, rootEnd);
          visiting.delete(name);
        }
      }
    } else if (ts.isCallExpression(n) && isReceiverExpect(n)) {
      count++;
    }
    ts.forEachChild(n, walk);
  };
  walk(node);
  return count;
}

function isChangeFromTo(call: ts.CallExpression): boolean {
  const options = call.arguments[1];
  return (
    options !== undefined &&
    ts.isObjectLiteralExpression(options) &&
    options.properties.some(
      (p) =>
        p.name !== undefined && ts.isIdentifier(p.name) && ["from", "to"].includes(p.name.text),
    )
  );
}

/**
 * The terminal matcher of an `expect(...).matcher(...)` chain, or `null` when
 * the call isn't such a chain. `expect(x).not.toBeNull()` yields `not:toBeNull`
 * — the negation is folded into the token so downstream normalization can line
 * it up with Rails' `assert_not_*`/`refute_*` twin. Walks the chain down to its
 * base to confirm it bottoms out at an `expect(...)` call.
 */
function expectChainMatcher(call: ts.CallExpression): string | null {
  if (!ts.isPropertyAccessExpression(call.expression)) return null;
  const matcher = call.expression.name.text;
  let negated = false;
  let cur: ts.Node = call.expression.expression;
  // Walk the `.not` / `.resolves` / `.rejects` modifiers and nested matcher
  // calls down to the base receiver.
  for (;;) {
    if (ts.isPropertyAccessExpression(cur)) {
      if (cur.name.text === "not") negated = true;
      cur = cur.expression;
    } else if (ts.isCallExpression(cur)) {
      if (ts.isIdentifier(cur.expression) && cur.expression.text === "expect") {
        return negated ? `not:${matcher}` : matcher;
      }
      // `expect.poll(fn)` / `expect.element(locator)` (system tests) are
      // expect chains whose base is a member of `expect`.
      if (
        ts.isPropertyAccessExpression(cur.expression) &&
        ts.isIdentifier(cur.expression.expression) &&
        cur.expression.expression.text === "expect" &&
        (cur.expression.name.text === "poll" || cur.expression.name.text === "element")
      ) {
        return negated ? `not:${matcher}` : matcher;
      }
      cur = cur.expression;
    } else {
      return null;
    }
  }
}

/**
 * The SOURCE spelling of a numeric literal, underscores stripped — the same
 * shape extract-ruby-tests.rb's `literal_token` emits from Ripper's `@int` /
 * `@float` leaves (`node[1].delete('_')`). `NumericLiteral.text` is the
 * scanner's normalized value (`946684800.0` → `946684800`, `0xff` → `255`), so
 * reading it would make a faithful port of `assert_equal 946684800.0, …` look
 * like a value divergence against a Rails float that TypeScript has no separate
 * literal type for.
 */
function numericText(node: ts.NumericLiteral, sourceFile: ts.SourceFile): string {
  return node.getText(sourceFile).replaceAll("_", "");
}

/**
 * Normalize a matcher-argument node to a tagged literal token (see
 * assertion-values.ts for the encoding and its Ruby twin), or `null` when the
 * argument is a computed expression/variable we can't statically compare.
 * Handles negative numeric literals (`-3` is a unary-minus over a numeric
 * literal in the AST) and folds `null`/`undefined` to the `x:nil` token so a TS
 * `toBeNull()`/`toBeUndefined()` lines up with a Ruby `nil`.
 */
function literalToken(node: ts.Node | undefined, sourceFile: ts.SourceFile): string | null {
  if (!node) return null;
  if (ts.isNumericLiteral(node)) return `n:${numericText(node, sourceFile)}`;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return `s:${node.text}`;
  if (
    ts.isCallExpression(node) &&
    node.expression.getText(sourceFile) === "Symbol.for" &&
    node.arguments.length === 1 &&
    ts.isStringLiteralLike(node.arguments[0])
  ) {
    return `y:${node.arguments[0].text}`;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return "b:true";
  if (node.kind === ts.SyntaxKind.FalseKeyword) return "b:false";
  if (node.kind === ts.SyntaxKind.NullKeyword) return "x:nil";
  if (ts.isIdentifier(node) && node.text === "undefined") return "x:nil";
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return `n:-${numericText(node.operand, sourceFile)}`;
  }
  return null;
}

/**
 * Capture the expected-value argument of a bare helper-callee assertion
 * (`assertSame(a, b)`, `refuteEqual(a, b)`, `assertIncludes(coll, member)`) as a
 * literal token, or `null` when the callee's canonical kind is not value-bearing
 * or the expected argument is a non-literal. Mirrors the Ruby side's per-kind
 * arg-index rule (`expected_arg` / `INCLUDES_ASSERTIONS`): the membership family
 * (`includes`/`excludes`) checks its second argument (the member), every other
 * value-bearing kind its first.
 */
function helperCalleeValue(
  name: string,
  args: readonly ts.Expression[],
  sourceFile: ts.SourceFile,
): string | null {
  const kind = normalizeTrailsKind(name);
  if (!kind || !VALUE_BEARING_KINDS.has(kind)) return null;
  const idx = kind === "includes" || kind === "excludes" ? 1 : 0;
  return literalToken(args[idx], sourceFile);
}

/** Lockstep assertion-kind tokens and their captured literal expected values. */
interface AssertionKinds {
  kinds: string[];
  /** parallel to `kinds`: a literal token, or `null` for a non-literal/no arg */
  values: (string | null)[];
}

/**
 * Raw (non-deduplicated) assertion-kind tokens in a test node's subtree — one
 * per assertion call, aligned with {@link countAssertions} (same recursive
 * same-file helper expansion, depth cap, and per-path cycle guard). An
 * `expect(...)` chain contributes its matcher (`toEqual`, `not:toBeNull`); a
 * bare `assert*`/`refute*`/`expect*` helper callee contributes its own name.
 *
 * Emits a parallel `values` array (phase 3): the terminal matcher's first
 * argument as a literal token where it is one (`expect(x).toEqual(5)` → `n:5`),
 * else `null`. A value-bearing helper callee (`assertSame`, `refuteEqual`,
 * `assertIncludes`, …) captures its mapped expected argument via
 * {@link helperCalleeValue}; other callees push `null`.
 */
function collectAssertionKinds(
  node: ts.Node,
  helpers: HelperMap,
  sourceFile: ts.SourceFile,
  depth = 0,
  visiting: Set<string> = new Set(),
  rootStart: number = node.pos,
  rootEnd: number = node.end,
): AssertionKinds {
  const kinds: string[] = [];
  const values: (string | null)[] = [];
  const walk = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const name = helperCalleeName(n.expression, helpers);
      if (name === null) {
        const matcher = ts.isPropertyAccessExpression(n.expression) && expectChainMatcher(n);
        if (matcher) {
          const value = literalToken(n.arguments[0], sourceFile);
          if (matcher.endsWith("toHaveLength") && value === "n:0") {
            kinds.push(matcher.replace("toHaveLength", "toBeEmpty"));
            values.push(null);
          } else {
            kinds.push(matcher === "toChange" && isChangeFromTo(n) ? "toChangeFromTo" : matcher);
            values.push(value);
          }
        } else if (isReceiverExpect(n)) {
          kinds.push("expect");
          values.push(literalToken(n.arguments[0], sourceFile));
        }
      } else {
        const def = resolveHelper(helpers, name, n.pos);
        if (def === null || !isInlineDef(def, rootStart, rootEnd)) {
          if (isAssertionCallee(name)) {
            // Bare `expect(...)` is recorded via its matcher chain above; a helper
            // callee (assertQueriesCount, expectQuotedColumnInSql, …) is its kind.
            if (name !== "expect") {
              kinds.push(predicateFormOf(name, helperCalleeArguments(n)) ?? name);
              values.push(helperCalleeValue(name, helperCalleeArguments(n), sourceFile));
            }
          } else if (def && depth < MAX_HELPER_DEPTH && !visiting.has(name)) {
            visiting.add(name);
            const sub = collectAssertionKinds(
              def.body,
              def.sourceFile ? new Map() : helpers,
              def.sourceFile ?? sourceFile,
              depth + 1,
              visiting,
              rootStart,
              rootEnd,
            );
            kinds.push(...sub.kinds);
            values.push(...sub.values);
            visiting.delete(name);
          }
        }
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(node);
  return { kinds, values };
}

// Adapter wrappers that take the title as their FIRST argument. The feature
// wrappers (`describeIfSupports`/`itIfSupports`) instead take the feature key
// as arg 0 and the title as arg 1, matching the support/supports.ts API.
const ADAPTER_SUITE_WRAPPERS = new Set<string>(["describe", ...ADAPTER_GATE_WRAPPERS]);

// The identifier at the head of a call's callee, across the three shapes the
// suite uses: `describeIfPg(…)`, `describeIfPg.skipIf(…)(…)`, `it.skip(…)`.
function calleeRootName(expression: ts.Expression): string | null {
  if (ts.isIdentifier(expression)) return expression.text;
  const inner = ts.isCallExpression(expression) ? expression.expression : expression;
  if (ts.isPropertyAccessExpression(inner) && ts.isIdentifier(inner.expression)) {
    return inner.expression.text;
  }
  return null;
}

/**
 * Parse a single test file's source into a {@link TestFileInfo}, including each
 * test's adapter/feature {@link TestGate}. Conditional `describe` wrappers
 * (`describeIfPg`/`describeIfSupports`) push a gate onto a stack folded into
 * every contained test; inline `it.skipIf`/`runIf` add a per-test gate.
 * `pending` (it.skip/todo) stays a separate TODO signal, never a gate.
 * `checkWrapper` sees every callee: the default rejects an unregistered
 * `describeIf*` / `itIf*`, which only this repository's own suites must register.
 */
export function extractTestsFromSource(
  content: string,
  relativePath: string,
  libTests: HelperMap = new Map(),
  requiredTests: HelperMap = new Map(),
  readModule: (relPath: string) => string | null = () => null,
  checkWrapper: (name: string, file: string) => void = assertRegisteredGateWrapper,
): TestFileInfo {
  const fileSourceFile = ts.createSourceFile(relativePath, content, ts.ScriptTarget.ESNext, true);
  let sourceFile = fileSourceFile;
  const helpers = collectHelpers(sourceFile);
  for (const [name, defs] of libTests) helpers.set(name, defs);
  for (const [name, defs] of requiredTests) if (!helpers.has(name)) helpers.set(name, defs);
  const constDecls = collectConstDeclarations(sourceFile, relativePath, readModule);
  const bindings = new Map<string, BoundValue>();

  const fileInfo: TestFileInfo = {
    file: relativePath,
    className: pkgFromPath(relativePath),
    testCases: [],
    testCount: 0,
  };

  const currentAncestors: string[] = [];
  const gateStack: TestGate[] = [];

  const registrars = testRegisteringHelpers(sourceFile, helpers);
  const deferredBodies = new Map<string, ts.Node>();
  const callSiteGates = new Map<string, (TestGate | undefined)[]>();
  const callSiteAncestors = new Map<string, string[][]>();
  // An `it()` whose title stays dynamic inside an expanded `for...of` is
  // visited once per element, but the skeleton is the same every time, so it
  // is recorded once — the Ruby extractor records one row per `test` call
  // site it cannot expand (extract-ruby-tests.rb `process_test_macro_loop`).
  const dynamicSites = new Set<ts.CallExpression>();
  let replayingShared = false;
  const overriddenTitles = new Map<string, Set<string>>();
  let overridden: ReadonlySet<string> = new Set();

  function activeGate(): TestGate | undefined {
    let g: TestGate | undefined;
    for (const s of gateStack) g = mergeGate(g, s);
    return g;
  }

  function addTest(
    node: ts.CallExpression,
    title: string,
    style: "it" | "test",
    pending: boolean,
    inlineGate?: TestGate | null,
    dynamic = false,
  ) {
    if (overridden.has(title)) return;
    if (dynamic) {
      if (dynamicSites.has(node)) return;
      dynamicSites.add(node);
    }
    let gate = activeGate();
    if (inlineGate) gate = mergeGate(gate, inlineGate);
    const finalGate = gate ? finalizeGate(gate) : undefined;
    const { kinds: assertionKinds, values: assertionValues } = collectAssertionKinds(
      node,
      helpers,
      sourceFile,
    );
    fileInfo.testCases.push({
      path: [...currentAncestors, title].join(" > "),
      description: title,
      ancestors: [...currentAncestors],
      file: relativePath,
      line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
      style,
      assertions: [...new Set(assertionKinds)],
      assertionCount: countAssertions(node, helpers),
      assertionKinds,
      assertionValues,
      pending,
      ...(pending && underPermanentSkip(sourceFile, node) ? { permanent: true } : {}),
      ...(dynamic ? { dynamic: true } : {}),
      ...(replayingShared ? { shared: true } : {}),
      ...(finalGate ? { gate: finalGate } : {}),
    });
  }

  function enterSuite(node: ts.CallExpression, title: string, gate: TestGate | null) {
    currentAncestors.push(title);
    if (gate) gateStack.push(gate);
    ts.forEachChild(node, visit);
    if (gate) gateStack.pop();
    currentAncestors.pop();
  }

  /**
   * Walk a `for...of` body once per statically-known element, with the loop
   * variable bound, so each iteration's `it()` title is emitted under its real
   * name. Returns false when the iterable is not statically evaluable, leaving
   * the ordinary single walk (and today's dynamic skeleton) in place.
   */
  function expandForOf(node: ts.ForOfStatement): boolean {
    if (node.awaitModifier) return false;
    const initializer = node.initializer;
    if (!ts.isVariableDeclarationList(initializer) || initializer.declarations.length !== 1) {
      return false;
    }
    const name = initializer.declarations[0].name;
    const elements = staticIterableElements(node.expression, constDecls);
    if (!elements) return false;

    let names: string[];
    const nestedNames: (string[] | null)[] = [];
    if (ts.isIdentifier(name)) {
      names = [name.text];
    } else if (ts.isArrayBindingPattern(name)) {
      names = [];
      for (const element of name.elements) {
        if (ts.isOmittedExpression(element)) return false;
        names.push(ts.isIdentifier(element.name) ? element.name.text : "");
        nestedNames.push(
          ts.isArrayBindingPattern(element.name)
            ? element.name.elements.map((inner) =>
                ts.isBindingElement(inner) && ts.isIdentifier(inner.name) ? inner.name.text : "",
              )
            : null,
        );
      }
    } else {
      return false;
    }

    const mixed = new Set<number>();
    if (!ts.isIdentifier(name)) {
      names.forEach((_, i) => {
        const kinds = new Set(elements.map((element) => boundText(element.tuple?.[i]) !== null));
        if (kinds.size > 1) mixed.add(i);
      });
    }

    const guards = continueGuards(node.statement);
    const bind = (element: IterableElement, run: () => void) => {
      const pairs: [string, BoundValue | null | undefined][] = [];
      const values = ts.isIdentifier(name)
        ? [element.inspected ?? element.scalar]
        : (element.tuple ?? []).map((v, i) => (mixed.has(i) ? null : v));
      names.forEach((n, i) => pairs.push([n, values[i]]));
      nestedNames.forEach((inner, i) => {
        const innerValues = element.nested?.[i] ?? [];
        inner?.forEach((n, j) => pairs.push([n, innerValues[j]]));
      });
      const bound = pairs.filter(([n]) => n !== "");
      const shadowed = bound.map(([n]) => bindings.get(n));
      for (const [n, value] of bound) {
        if (value === null || value === undefined) bindings.delete(n);
        else bindings.set(n, value);
      }
      run();
      bound.forEach(([n], i) => {
        const prior = shadowed[i];
        if (prior === undefined) bindings.delete(n);
        else bindings.set(n, prior);
      });
    };

    const skipped: boolean[] = [];
    for (const element of elements) {
      let skip: boolean | null = false;
      bind(element, () => {
        for (const guard of guards) {
          const value = evalPredicate(guard, bindings, constDecls);
          if (value === null) skip = null;
          else if (value && skip === false) skip = true;
        }
      });
      if (skip === null) return false;
      skipped.push(skip);
    }

    elements.forEach((element, i) => {
      if (!skipped[i]) bind(element, () => visit(node.statement));
    });
    return true;
  }

  function visit(node: ts.Node) {
    if (ts.isForOfStatement(node)) {
      if (expandForOf(node)) return;
    }
    const atFileScope = currentAncestors.length === 0 && gateStack.length === 0;
    const declared = deferrableHelperName(node, atFileScope);
    if (declared !== null && registrars.has(declared)) {
      deferredBodies.set(declared, resolveHelper(helpers, declared, node.pos)!.body);
      return;
    }
    if (ts.isCallExpression(node)) {
      const expression = node.expression;
      const root = calleeRootName(expression);
      if (root) checkWrapper(root, relativePath);
      if (ts.isIdentifier(expression)) {
        const funcName = expression.text;
        if (registrars.has(funcName)) {
          const gates = callSiteGates.get(funcName) ?? [];
          gates.push(activeGate());
          callSiteGates.set(funcName, gates);
          const sites = callSiteAncestors.get(funcName) ?? [];
          sites.push([...currentAncestors]);
          callSiteAncestors.set(funcName, sites);
          const titles = node.arguments[1];
          if (requiredTests.has(funcName) && titles && ts.isArrayLiteralExpression(titles)) {
            const literals = titles.elements.filter(ts.isStringLiteralLike).map((e) => e.text);
            overriddenTitles.set(funcName, new Set(literals));
          }
        }

        if (ADAPTER_SUITE_WRAPPERS.has(funcName)) {
          const title = getSuiteTitle(node, 0, bindings);
          if (title !== null) {
            enterSuite(node, title, gateFromWrapper(funcName));
            return;
          }
        } else if (funcName === "describeIfSupports") {
          // describeIfSupports("feature", "title", fn)
          const title = getSuiteTitle(node, 1, bindings);
          if (title !== null) {
            enterSuite(node, title, gateFromWrapper(funcName, getArgString(node, 0)));
            return;
          }
        } else if (funcName === "itIfSupports") {
          // itIfSupports("feature", "name", fn)
          const t = getArgTitle(node, 1, bindings);
          if (t) {
            addTest(
              node,
              t.title,
              "it",
              false,
              gateFromWrapper(funcName, getArgString(node, 0)),
              t.dynamic,
            );
          }
        } else if (funcName === "it" || funcName === "test") {
          const t = getArgTitle(node, 0, bindings);
          if (t) addTest(node, t.title, funcName, false, null, t.dynamic);
        }
      } else if (
        ts.isCallExpression(expression) &&
        ts.isPropertyAccessExpression(expression.expression)
      ) {
        // Callable-modifier form: it.skipIf(expr)("name", fn) /
        // test.runIf(expr)("name", fn) / describe.skipIf(expr)("suite", fn).
        // The outer CallExpression's expression is itself a CallExpression whose
        // expression is a PropertyAccessExpression like `it.skipIf`.
        //
        // Restricted to gating modifiers (skipIf / runIf) — `each` and friends
        // generate multiple runtime tests from a template title, so static
        // extraction of the template name would add noise to parity:test.
        const inner: ts.PropertyAccessExpression = expression.expression;
        const base = inner.expression;
        const modifier = inner.name.text;
        if (ts.isIdentifier(base) && GATING_MODIFIERS.has(modifier)) {
          const guardExpr = expression.arguments[0]?.getText(sourceFile) ?? "";
          const inlineGate = gateFromGuardExpr(guardExpr, modifier === "runIf");
          if (ADAPTER_SUITE_WRAPPERS.has(base.text)) {
            // describe.skipIf(…) and the adapter wrappers' .skipIf form, e.g.
            // describeIfPg.skipIf(…) — compose the wrapper's adapter gate with
            // the inline guard.
            const title = getSuiteTitle(node, 0, bindings);
            if (title !== null) {
              const wrapperGate = gateFromWrapper(base.text);
              enterSuite(
                node,
                title,
                wrapperGate ? mergeGate(wrapperGate, inlineGate) : inlineGate,
              );
              return;
            }
          } else if (base.text === "describeIfSupports") {
            // describeIfSupports.skipIf(expr)("feature", "title", fn) — title is
            // arg 1. Handle explicitly so we don't fall through and re-register
            // the nested tests with no suite title/gate.
            const title = getSuiteTitle(node, 1, bindings);
            if (title !== null) {
              const wrapperGate = gateFromWrapper(base.text, getArgString(node, 0));
              enterSuite(
                node,
                title,
                wrapperGate ? mergeGate(wrapperGate, inlineGate) : inlineGate,
              );
              return;
            }
          } else if (base.text === "itIfSupports") {
            const t = getArgTitle(node, 1, bindings);
            if (t) {
              const wrapperGate = gateFromWrapper(base.text, getArgString(node, 0));
              addTest(
                node,
                t.title,
                "it",
                false,
                wrapperGate ? mergeGate(wrapperGate, inlineGate) : inlineGate,
                t.dynamic,
              );
            }
          } else if (base.text === "it" || base.text === "test") {
            const t = getArgTitle(node, 0, bindings);
            if (t) addTest(node, t.title, base.text, false, inlineGate, t.dynamic);
          }
        }
      } else if (ts.isPropertyAccessExpression(expression)) {
        // Handle describe.skip, it.skip, it.todo, it.only, etc.
        const base = expression.expression;
        if (ts.isIdentifier(base) && base.text === "describe") {
          const title = getSuiteTitle(node, 0, bindings);
          if (title !== null) {
            enterSuite(node, title, null);
            return;
          }
        } else if (ts.isIdentifier(base) && (base.text === "it" || base.text === "test")) {
          const modifier = expression.name.text;
          const t = getArgTitle(node, 0, bindings);
          if (t) {
            addTest(
              node,
              t.title,
              base.text,
              modifier === "skip" || modifier === "todo",
              null,
              t.dynamic,
            );
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  for (const name of registrars) {
    const def = requiredTests.get(name)?.[0];
    if (def && helpers.get(name)?.[0] === def) deferredBodies.set(name, def.body);
  }
  for (const [name, body] of deferredBodies) {
    sourceFile = requiredTests.get(name)?.[0].sourceFile ?? fileSourceFile;
    overridden = overriddenTitles.get(name) ?? new Set();
    const sites = callSiteAncestors.get(name) ?? [];
    if (sites.some((outer) => sites.some((inner) => extendsSuite(inner, outer)))) {
      sites.forEach((site, i) => {
        const siteGate = callSiteGates.get(name)![i];
        const seen = new Set(dynamicSites);
        currentAncestors.push(...site);
        if (siteGate) gateStack.push(siteGate);
        visit(body);
        for (const node of dynamicSites) if (!seen.has(node)) dynamicSites.delete(node);
        if (siteGate) gateStack.pop();
        currentAncestors.length -= site.length;
      });
      continue;
    }
    const gate = agreedGate(callSiteGates.get(name));
    if (gate) gateStack.push(gate);
    const prev: boolean = replayingShared;
    replayingShared = true;
    try {
      visit(body);
    } finally {
      replayingShared = prev;
      if (gate) gateStack.pop();
    }
  }
  fileInfo.testCount = fileInfo.testCases.length;
  return fileInfo;
}

/** Is suite path `inner` nested strictly inside suite path `outer`? */
function extendsSuite(inner: readonly string[], outer: readonly string[]): boolean {
  return inner.length > outer.length && outer.every((title, i) => inner[i] === title);
}

/**
 * The name a node declares a same-file helper under — the two shapes
 * {@link collectHelpers} records — or null where it declares none or is not at
 * file scope.
 *
 * Only a TOP-LEVEL declaration is deferrable. A helper declared INSIDE a
 * describe is already walked with that suite's gate and ancestors on the stack,
 * and hoisting it out would strip the ancestors Rails does record.
 */
function deferrableHelperName(node: ts.Node, atFileScope: boolean): string | null {
  if (!atFileScope) return null;
  if (ts.isFunctionDeclaration(node) && node.name && node.body) return node.name.text;
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
    const init = node.initializer;
    if ((ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && init.body) {
      return node.name.text;
    }
  }
  return null;
}

/**
 * Same-file helpers whose body registers a test — an `it` / `test` /
 * `itIfSupports` call, in any of its modifier forms. These are the TS analogue
 * of Rails' shared test-case MODULE: Rails records
 * `module PostgresqlJSONSharedTestCases`'s three `def test_*` once, at module
 * scope (`test/cases/adapters/postgresql/json_test.rb:6-39`), and the classes
 * that `include` it supply the gate they run under (`PostgreSQLTestCase`,
 * `test/cases/test_case.rb:303-305`).
 *
 * `enterSuite` builds its gate stack LEXICALLY, so such a helper declared at
 * top level had its `it()`s walked with an empty stack and emitted ungated —
 * three hard `[missing-gate]` rows with no baseline, red in CI while every
 * local vitest run stayed green (PR #7141). So its body is DEFERRED out of the
 * lexical walk and replayed once afterwards, under {@link agreedGate}. Once,
 * not once per call site: Ruby emits the module's cases once too, and replaying
 * per call would invent a second copy of each under an ancestor Rails does not
 * record.
 *
 * Restricted to helpers actually CALLED in the file, so the deferral touches
 * only that shape: an assertion helper (`testCopyTable`) keeps being folded in
 * lexically by `countAssertions`, which is a different reader entirely.
 */
function testRegisteringHelpers(sourceFile: ts.SourceFile, helpers: HelperMap): Set<string> {
  const registers = (body: ts.Node): boolean => {
    let found = false;
    const walk = (n: ts.Node) => {
      if (found) return;
      if (ts.isCallExpression(n)) {
        const root = calleeRootName(n.expression);
        if (root === "it" || root === "test" || root === "itIfSupports") found = true;
      }
      ts.forEachChild(n, walk);
    };
    walk(body);
    return found;
  };
  const called = new Set<string>();
  const walk = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) called.add(n.expression.text);
    ts.forEachChild(n, walk);
  };
  walk(sourceFile);
  const out = new Set<string>();
  for (const [name, defs] of helpers) {
    if (!called.has(name)) continue;
    if (defs.length === 1 && registers(defs[0].body)) out.add(name);
  }
  return out;
}

/** The one gate every call site of a deferred helper carries, or undefined when
 *  they disagree, one of them is ungated, or the helper is never called — a
 *  helper its call sites do not agree on is not provably gated, and a guessed
 *  gate is worse than the absent one. */
function agreedGate(gates: (TestGate | undefined)[] | undefined): TestGate | undefined {
  if (!gates || gates.length === 0) return undefined;
  const first = gates[0];
  if (!first) return undefined;
  const key = JSON.stringify(finalizeGate(first));
  return gates.every((g) => g && JSON.stringify(finalizeGate(g)) === key) ? first : undefined;
}

/**
 * The title a SUITE argument yields, in the same three readings a test title
 * gets ({@link getArgTitle}) plus one more: a bare identifier
 * (`describe(name, …)` inside a `makeSuite(name, …)` helper) has no static text
 * at all, and stands in as the placeholder alone.
 *
 * Reading a suite title with {@link getArgString} only meant a
 * `` describe(`${adapter} quoting`, …) `` returned null, `enterSuite` never
 * ran, and every test inside lost that describe from its `ancestors` — silently
 * REPARENTED onto the enclosing suite, which is not inert: pass 1 keys on the
 * full path, so a wrong path mis-pairs rather than simply missing.
 * `migration/foreign-key.test.ts` generated three suites from a
 * `foreignKeyChangeColumnTest(name, …)` helper and sat on six wrong-describe
 * rows until PR #7252 inlined them by hand.
 *
 * A recovered skeleton is a label for the audit, never a name to match on — a
 * dynamic suite name cannot equal a Rails describe — so `compare.ts` keeps a
 * path carrying the placeholder out of its path indexes.
 */
function getSuiteTitle(
  node: ts.CallExpression,
  index: number,
  bindings: ReadonlyMap<string, BoundValue>,
): string | null {
  const t = getArgTitle(node, index, bindings);
  if (t) return t.title;
  const arg = node.arguments[index];
  if (!arg || ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) return null;
  return DYNAMIC_TITLE_PLACEHOLDER;
}

function getArgString(node: ts.CallExpression, index: number): string | null {
  const arg = node.arguments[index];
  if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
    return arg.text;
  }
  return null;
}

/**
 * Placeholder standing in for one `${...}` of a recovered template title, and
 * for a suite title that is a bare identifier ({@link getSuiteTitle}).
 *
 * It is a label for the audit, never a name to match on, so `compare.ts` keeps
 * a test whose PATH carries it out of the path indexes: no Rails describe can
 * equal a recovered skeleton, and the case is left to match on its own static
 * description instead.
 */
export const DYNAMIC_TITLE_PLACEHOLDER = "<expr>";

/**
 * A dynamic title as the Ruby extractor records the same unexpandable
 * interpolation: every `#{...}` dropped and the literal text kept
 * (`extract_string_content`, extract-ruby-tests.rb), so
 * `` `${loader} serializer can load ${dumper} dump` `` and
 * `"#{loader.inspect} serializer can load #{dumper.inspect} dump"` both read
 * `" serializer can load  dump"`. This is the one key `compare.ts` matches a
 * dynamic case on; the placeholder form stays the audit label.
 */
export function collapseDynamicTitle(title: string): string {
  return title.split(DYNAMIC_TITLE_PLACEHOLDER).join("");
}

/**
 * The static skeleton of a template-literal title, with every `${...}`
 * replaced by {@link DYNAMIC_TITLE_PLACEHOLDER} — `` `${name} raises` `` →
 * `"<expr> raises"`. Returns null when the argument is not an interpolated
 * template.
 *
 * A loop-generated `it()` has no static name, so before this the case was
 * dropped from the manifest entirely: neither matched nor counted as extra,
 * which hid two TS-only groups sitting in a Rails-named arel file from the very
 * gate meant to find them (`visitors/to-sql.test.ts`). The skeleton is a label
 * for the audit, not a name to match on — see `TestCaseInfo.dynamic`.
 */
function getArgTitle(
  node: ts.CallExpression,
  index: number,
  bindings: ReadonlyMap<string, BoundValue>,
): { title: string; dynamic: boolean } | null {
  const staticTitle = getArgString(node, index);
  if (staticTitle !== null) return { title: staticTitle, dynamic: false };
  const resolved = resolveTemplateTitle(node, index, bindings);
  if (resolved !== null) return { title: resolved, dynamic: false };
  const skeleton = getArgTemplateSkeleton(node, index);
  return skeleton === null ? null : { title: skeleton, dynamic: true };
}

/**
 * The title a template-literal `it()` gets when every `${...}` resolves against
 * the loop bindings in scope — `` `rollbacks in ${filter}` `` under
 * `for (const filter of ["validation", "save"])` yields
 * `"rollbacks in validation"` and `"rollbacks in save"`, one manifest entry per
 * iteration, so a loop-generated case matches its Rails name instead of being
 * double-counted as Missing plus extra. Returns null when any span is not
 * statically evaluable, leaving the skeleton-plus-`dynamic` fallback in place.
 */
function resolveTemplateTitle(
  node: ts.CallExpression,
  index: number,
  bindings: ReadonlyMap<string, BoundValue>,
): string | null {
  const arg = node.arguments[index];
  if (!arg || !ts.isTemplateExpression(arg)) return null;
  let out = arg.head.text;
  for (const span of arg.templateSpans) {
    const value = evalBoundExpression(span.expression, bindings);
    if (value === null) return null;
    out += value + span.literal.text;
  }
  return out;
}

/** A `${...}` span's value: a bound loop variable, or `JSON.stringify` / `rbInspect` / `regexpEscape` of one. */
function evalBoundExpression(
  expr: ts.Expression,
  bindings: ReadonlyMap<string, BoundValue>,
): string | null {
  const e = unwrapExpression(expr);
  if (ts.isIdentifier(e)) return boundText(bindings.get(e.text));
  if (
    ts.isCallExpression(e) &&
    ts.isPropertyAccessExpression(e.expression) &&
    e.expression.name.text === "join" &&
    e.arguments.length === 1
  ) {
    const receiver = unwrapExpression(e.expression.expression);
    const separator = literalValue(e.arguments[0]);
    if (
      separator === null ||
      !ts.isCallExpression(receiver) ||
      !ts.isPropertyAccessExpression(receiver.expression) ||
      !ts.isIdentifier(receiver.expression.expression) ||
      receiver.expression.expression.text !== "Object" ||
      receiver.expression.name.text !== "keys" ||
      receiver.arguments.length !== 1
    ) {
      return null;
    }
    const target = unwrapExpression(receiver.arguments[0]);
    const bound = ts.isIdentifier(target) ? bindings.get(target.text) : undefined;
    return bound !== undefined && typeof bound !== "string" && "keys" in bound
      ? bound.keys.join(separator)
      : null;
  }
  if (
    ts.isCallExpression(e) &&
    ts.isPropertyAccessExpression(e.expression) &&
    e.expression.name.text === "replaceAll" &&
    e.arguments.length === 2
  ) {
    const inner = evalBoundExpression(e.expression.expression, bindings);
    const pattern = literalValue(e.arguments[0]) ?? regexpLiteralValue(e.arguments[0]);
    const replacement = literalValue(e.arguments[1]);
    if (inner === null || pattern === null || replacement === null) return null;
    return inner.replaceAll(pattern, replacement);
  }
  if (
    ts.isCallExpression(e) &&
    ts.isPropertyAccessExpression(e.expression) &&
    ts.isIdentifier(e.expression.expression) &&
    e.expression.expression.text === "JSON" &&
    e.expression.name.text === "stringify" &&
    e.arguments.length === 1
  ) {
    const inspected = boundInspected(e.arguments[0], bindings);
    if (inspected !== null) return inspected.text;
    const inner = evalBoundExpression(e.arguments[0], bindings);
    return inner === null ? null : JSON.stringify(inner);
  }
  if (
    ts.isCallExpression(e) &&
    ts.isIdentifier(e.expression) &&
    e.expression.text === "rbInspect" &&
    e.arguments.length === 1
  ) {
    const inspected = boundInspected(e.arguments[0], bindings);
    if (inspected !== null) return inspected.inspect;
    const inner = evalBoundExpression(e.arguments[0], bindings);
    return inner === null || !/^[ -~]*$/.test(inner)
      ? null
      : JSON.stringify(inner).replace(/#(?=[{$@])/g, "\\#");
  }
  if (
    ts.isCallExpression(e) &&
    ts.isIdentifier(e.expression) &&
    e.expression.text === "regexpEscape" &&
    e.arguments.length === 1
  ) {
    const inner = evalBoundExpression(e.arguments[0], bindings);
    return inner === null ? null : inner.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return null;
}

function boundInspected(
  expr: ts.Expression,
  bindings: ReadonlyMap<string, BoundValue>,
): InspectedValue | null {
  const e = unwrapExpression(expr);
  const bound = ts.isIdentifier(e) ? bindings.get(e.text) : undefined;
  return bound !== undefined && typeof bound !== "string" && "text" in bound ? bound : null;
}

/** A global regexp literal's value (`/\W/g`), or null — `replaceAll` rejects a non-global one. */
function regexpLiteralValue(expr: ts.Expression): RegExp | null {
  const e = unwrapExpression(expr);
  if (!ts.isRegularExpressionLiteral(e)) return null;
  const slash = e.text.lastIndexOf("/");
  const flags = e.text.slice(slash + 1);
  return flags.includes("g") ? new RegExp(e.text.slice(1, slash), flags) : null;
}

/** An array literal's length, or null when the expression is not one. */
function arrayLiteralLength(expr: ts.Expression): BoundValue | null {
  const e = unwrapExpression(expr);
  return ts.isArrayLiteralExpression(e) ? { length: e.elements.length } : null;
}

/** A numeric literal, or `x.length` of a loop variable bound to an array literal. */
function evalNumber(expr: ts.Expression, bindings: ReadonlyMap<string, BoundValue>): number | null {
  const e = unwrapExpression(expr);
  if (ts.isNumericLiteral(e)) return Number(e.text);
  if (
    ts.isPropertyAccessExpression(e) &&
    e.name.text === "length" &&
    ts.isIdentifier(e.expression)
  ) {
    const bound = bindings.get(e.expression.text);
    return bound !== undefined && typeof bound !== "string" && "length" in bound
      ? bound.length
      : null;
  }
  return null;
}

/** Strip `as const`, `satisfies`, and parentheses down to the real expression. */
function unwrapExpression(expr: ts.Expression): ts.Expression {
  let e = expr;
  while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e)) {
    e = e.expression;
  }
  return e;
}

/**
 * A table-row member's value as the Ruby extractor records the same member
 * (`array_element_value`, extract-ruby-tests.rb): a literal; a class constant
 * by its name (`[ "nada", ArgumentError ]`); or a template literal with every
 * `${...}` dropped, as `extract_string_content` drops a `#{...}`.
 */
function memberValue(expr: ts.Expression): string | null {
  const literal = literalValue(expr);
  if (literal !== null) return literal;
  const e = unwrapExpression(expr);
  if (ts.isIdentifier(e) && /^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/.test(e.text)) return e.text;
  if (ts.isTemplateExpression(e)) {
    return e.head.text + e.templateSpans.map((span) => span.literal.text).join("");
  }
  return null;
}

/** A string/number literal's value, or null when the expression is not one. */
function literalValue(expr: ts.Expression): string | null {
  const e = unwrapExpression(expr);
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
  if (ts.isNumericLiteral(e)) return e.text;
  return null;
}

/**
 * One iterable element: a scalar for `for (const x of ["a", "b"])`, or a tuple
 * for `for (const [ruby, js] of [["to_fs", "toFs"]])`. A tuple position that is
 * not a literal (an arrow function paired with a name) resolves to null and
 * simply binds nothing, so a title naming it stays dynamic.
 */
type IterableElement = {
  scalar: string | null;
  inspected?: InspectedValue | null;
  tuple: (BoundValue | null)[] | null;
  /**
   * Per tuple position, the tuple that position itself holds, for a nested
   * binding pattern: `for (const [i, [url, params]] of TABLE.entries())` binds
   * `url` from position 1's own tuple.
   */
  nested?: ((BoundValue | null)[] | null)[];
};

/**
 * A bound loop variable: a literal, an object literal's keys, or an array
 * literal's length (so an `if (params.length > 1) continue;` guard can skip
 * the rows a loop does not register).
 */
type BoundValue =
  string | InspectedValue | { readonly keys: readonly string[] } | { readonly length: number };

type InspectedValue = { readonly text: string; readonly inspect: string };

function boundText(bound: BoundValue | null | undefined): string | null {
  if (typeof bound === "string") return bound;
  return bound != null && "text" in bound ? bound.text : null;
}

function inspectedValue(expr: ts.Expression): InspectedValue | null {
  const e = unwrapExpression(expr);
  if (ts.isNumericLiteral(e)) return { text: e.text, inspect: e.text };
  if (e.kind === ts.SyntaxKind.NullKeyword) return { text: "null", inspect: "nil" };
  if (
    ts.isCallExpression(e) &&
    ts.isIdentifier(e.expression) &&
    e.expression.text === "toF" &&
    e.arguments.length === 1
  ) {
    const arg = unwrapExpression(e.arguments[0]);
    if (!ts.isNumericLiteral(arg)) return null;
    return { text: arg.text, inspect: arg.text.includes(".") ? arg.text : `${arg.text}.0` };
  }
  return null;
}

/**
 * The statically-known elements of a `for...of` iterable: an array literal; an
 * identifier declared once in this file whose initializer is itself static
 * (`const DELEGATED_ARRAY_METHODS = [...]`, or a chain such as
 * `const NON_LEGACY = FORMATS.filter(...)`); `Object.keys(X)` /
 * `Object.entries(X)` over an object literal declared once in the file (the TS
 * twin of the Ruby extractor's constant-hash expansion); or `.filter(cb)` /
 * `.map(cb)` over a static array whose callback evaluates for every element.
 * Anything else — an import, a computed key — returns null and the loop is
 * walked once, as before. One unresolved element rejects the whole array, the
 * same way the Ruby extractor's `array_literal_values` does
 * (extract-ruby-tests.rb:686-692), so a partly-computed array keeps its single
 * dynamic skeleton rather than emitting one duplicate skeleton per element.
 */
function staticIterableElements(
  expr: ts.Expression,
  decls: ReadonlyMap<string, ts.Expression>,
  seen: ReadonlySet<string> = new Set(),
): IterableElement[] | null {
  const e = unwrapExpression(expr);
  if (ts.isIdentifier(e)) {
    const declared = decls.get(e.text);
    if (!declared || seen.has(e.text)) return null;
    return staticIterableElements(declared, decls, new Set([...seen, e.text]));
  }
  if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
    const receiver = unwrapExpression(e.expression.expression);
    const method = e.expression.name.text;
    if (ts.isIdentifier(receiver) && receiver.text === "Object") {
      if ((method !== "keys" && method !== "entries") || e.arguments.length !== 1) return null;
      const entries = staticObjectEntries(e.arguments[0], decls);
      if (!entries) return null;
      if (method === "keys") return entries.map(([key]) => ({ scalar: key, tuple: null }));
      return entries.map(([key, value]) => ({ scalar: null, tuple: [key, value] }));
    }
    if (method === "entries" && e.arguments.length === 0) {
      const source = staticIterableElements(receiver, decls, seen);
      if (!source) return null;
      return source.map((element, i) => ({
        scalar: null,
        tuple: [String(i), element.inspected ?? element.scalar],
        nested: [null, element.tuple],
      }));
    }
    if ((method === "filter" || method === "map") && e.arguments.length === 1) {
      const source = staticIterableElements(receiver, decls, seen);
      const callback = unwrapExpression(e.arguments[0]);
      if (!source || !ts.isArrowFunction(callback) || callback.parameters.length !== 1) {
        return null;
      }
      const param = callback.parameters[0].name;
      if (!ts.isIdentifier(param) || !ts.isExpression(callback.body)) return null;
      const out: IterableElement[] = [];
      for (const element of source) {
        if (element.scalar === null) return null;
        const bound = new Map([[param.text, element.scalar]]);
        if (method === "filter") {
          const keep = evalPredicate(callback.body, bound, decls);
          if (keep === null) return null;
          if (keep) out.push(element);
        } else {
          const mapped = evalBoundExpression(callback.body, bound);
          if (mapped === null) return null;
          out.push({ scalar: mapped, tuple: null });
        }
      }
      return out;
    }
    return null;
  }
  if (!ts.isArrayLiteralExpression(e)) return null;
  const out: IterableElement[] = [];
  for (const element of e.elements) {
    const inner = unwrapExpression(element);
    if (ts.isArrayLiteralExpression(inner)) {
      const tuple = inner.elements.map(
        (value) => inspectedValue(value) ?? memberValue(value) ?? arrayLiteralLength(value),
      );
      if (tuple.every((value) => value === null)) return null;
      out.push({ scalar: null, tuple });
    } else {
      const inspected = inspectedValue(inner);
      const scalar = inspected?.text ?? literalValue(inner);
      if (scalar === null) return null;
      out.push({ scalar, inspected, tuple: null });
    }
  }
  return out;
}

/**
 * `[key, value]` pairs of an object literal (inline, or an identifier declared
 * once in the file). A spread, method, or computed key rejects the whole
 * object; a non-literal value is kept as null, so `Object.keys` still resolves.
 */
function staticObjectEntries(
  expr: ts.Expression,
  decls: ReadonlyMap<string, ts.Expression>,
): [string, BoundValue | null][] | null {
  let e = unwrapExpression(expr);
  if (ts.isIdentifier(e)) {
    const declared = decls.get(e.text);
    if (!declared) return null;
    e = unwrapExpression(declared);
  }
  if (!ts.isObjectLiteralExpression(e)) return null;
  const out: [string, BoundValue | null][] = [];
  for (const property of e.properties) {
    if (!ts.isPropertyAssignment(property)) return null;
    const key = property.name;
    if (!(ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNumericLiteral(key))) {
      return null;
    }
    out.push([
      key.text,
      literalValue(property.initializer) ?? staticObjectKeys(property.initializer),
    ]);
  }
  return out;
}

function staticObjectKeys(expr: ts.Expression): BoundValue | null {
  const e = unwrapExpression(expr);
  if (!ts.isObjectLiteralExpression(e)) return null;
  const keys: string[] = [];
  for (const property of e.properties) {
    if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) {
      return null;
    }
    const key = property.name;
    if (!(ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNumericLiteral(key))) {
      return null;
    }
    keys.push(key.text);
  }
  return { keys };
}

/**
 * A boolean over bound loop variables and literals: `!`, `&&`, `||`,
 * `===`/`!==`/`==`/`!=`, and `ARR.includes(x)` / `SET.has(x)` where the
 * receiver is a static array or a `new Set([...])` of one. Null when any part
 * is not statically evaluable.
 */
function evalPredicate(
  expr: ts.Expression,
  bindings: ReadonlyMap<string, BoundValue>,
  decls: ReadonlyMap<string, ts.Expression>,
): boolean | null {
  const e = unwrapExpression(expr);
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = evalPredicate(e.operand, bindings, decls);
    return inner === null ? null : !inner;
  }
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken) {
      const left = evalPredicate(e.left, bindings, decls);
      const right = evalPredicate(e.right, bindings, decls);
      if (left === null || right === null) return null;
      return op === ts.SyntaxKind.AmpersandAmpersandToken ? left && right : left || right;
    }
    const equal =
      op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken;
    const notEqual =
      op === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
      op === ts.SyntaxKind.ExclamationEqualsToken;
    const relational: Partial<Record<ts.SyntaxKind, (a: number, b: number) => boolean>> = {
      [ts.SyntaxKind.GreaterThanToken]: (a, b) => a > b,
      [ts.SyntaxKind.GreaterThanEqualsToken]: (a, b) => a >= b,
      [ts.SyntaxKind.LessThanToken]: (a, b) => a < b,
      [ts.SyntaxKind.LessThanEqualsToken]: (a, b) => a <= b,
    };
    const compare = relational[op];
    if (compare) {
      const left = evalNumber(e.left, bindings);
      const right = evalNumber(e.right, bindings);
      return left === null || right === null ? null : compare(left, right);
    }
    if (!equal && !notEqual) return null;
    const left = literalValue(e.left) ?? evalBoundExpression(e.left, bindings);
    const right = literalValue(e.right) ?? evalBoundExpression(e.right, bindings);
    if (left === null || right === null) return null;
    return equal ? left === right : left !== right;
  }
  if (
    ts.isCallExpression(e) &&
    ts.isPropertyAccessExpression(e.expression) &&
    (e.expression.name.text === "includes" || e.expression.name.text === "has") &&
    e.arguments.length === 1
  ) {
    let receiver = unwrapExpression(e.expression.expression);
    if (ts.isIdentifier(receiver)) {
      const declared = decls.get(receiver.text);
      if (!declared) return null;
      receiver = unwrapExpression(declared);
    }
    if (e.expression.name.text === "has") {
      if (
        !ts.isNewExpression(receiver) ||
        !ts.isIdentifier(receiver.expression) ||
        receiver.expression.text !== "Set" ||
        receiver.arguments?.length !== 1
      ) {
        return null;
      }
      receiver = receiver.arguments[0];
    }
    const members = staticIterableElements(receiver, decls);
    const needle = literalValue(e.arguments[0]) ?? evalBoundExpression(e.arguments[0], bindings);
    if (!members || needle === null || members.some((m) => m.scalar === null)) return null;
    return members.some((m) => m.scalar === needle);
  }
  return null;
}

/**
 * The conditions of the `if (...) continue;` statements that open a loop body,
 * in order — the iterations they skip register no `it()`.
 */
function continueGuards(statement: ts.Statement): ts.Expression[] {
  if (!ts.isBlock(statement)) return [];
  const guards: ts.Expression[] = [];
  for (const s of statement.statements) {
    if (!ts.isIfStatement(s) || s.elseStatement) break;
    const then = s.thenStatement;
    const isContinue =
      ts.isContinueStatement(then) ||
      (ts.isBlock(then) &&
        then.statements.length === 1 &&
        ts.isContinueStatement(then.statements[0]));
    if (!isContinue) break;
    guards.push(s.expression);
  }
  return guards;
}

/**
 * Every `const NAME = <expr>` in the file, keyed by name. A name declared more
 * than once is dropped rather than guessed at.
 */
/**
 * Same-file `const` initializers, plus the named imports a relative import
 * pulls from a sibling module, so a loop over an imported constant table
 * expands as the Ruby extractor expands a `require_relative`d constant.
 */
function collectConstDeclarations(
  sourceFile: ts.SourceFile,
  relativePath = "",
  readModule: (relPath: string) => string | null = () => null,
): ReadonlyMap<string, ts.Expression> {
  const decls = new Map<string, ts.Expression>();
  for (const stmt of sourceFile.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const spec = stmt.moduleSpecifier.text;
    const bindings = stmt.importClause?.namedBindings;
    if (!spec.startsWith(".") || !bindings || !ts.isNamedImports(bindings)) continue;
    const target = getPath().join(getPath().dirname(relativePath), spec.replace(/\.js$/, ".ts"));
    const content = readModule(target);
    if (content === null) continue;
    const imported = collectConstDeclarations(
      ts.createSourceFile(target, content, ts.ScriptTarget.ESNext, true),
    );
    for (const el of bindings.elements) {
      const value = imported.get((el.propertyName ?? el.name).text);
      if (value) decls.set(el.name.text, value);
    }
  }
  const seen = new Set<string>();
  function walk(node: ts.Node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined
    ) {
      if (seen.has(node.name.text)) decls.delete(node.name.text);
      else decls.set(node.name.text, node.initializer);
      seen.add(node.name.text);
    }
    ts.forEachChild(node, walk);
  }
  walk(sourceFile);
  return decls;
}

function getArgTemplateSkeleton(node: ts.CallExpression, index: number): string | null {
  const arg = node.arguments[index];
  if (!arg || !ts.isTemplateExpression(arg)) return null;
  let out = arg.head.text;
  for (const span of arg.templateSpans) {
    out += DYNAMIC_TITLE_PLACEHOLDER + span.literal.text;
  }
  return out;
}

export function pkgFromPath(relPath: string): string {
  const parts = relPath.split(getPath().sep);
  // packages/arel/lib/... -> arel
  if (parts[0] === "packages" && parts[1]) {
    if (parts[1] === "actionpack" && parts[3]) {
      return parts[3]; // actiondispatch, actioncontroller, actionview
    }
    if (parts[1] === "trailties") return "trailties";
    return parts[1];
  }
  return "unknown";
}

/**
 * The receipt in the comment block directly above `node`'s line, read upward
 * past blank lines and one-line `it.skip(...)` siblings: `{ permanent: true }`
 * for `PERMANENT-SKIP:`, `{ blocked: id }` for `BLOCKED: <id>` (an empty `id`
 * when the line names none), or `null`. A `BLOCKED:` line anywhere in the
 * block parks the test as an open gap, even beside `PERMANENT-SKIP:`.
 */
export function skipReceipt(
  sourceFile: ts.SourceFile,
  node: ts.Node,
): { permanent: true } | { blocked: string } | null {
  const starts = sourceFile.getLineStarts();
  const lineAt = (n: number) => sourceFile.text.slice(starts[n], starts[n + 1] ?? undefined).trim();
  let permanent = false;
  let i = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line - 1;
  for (; i >= 0; i--) {
    const line = lineAt(i);
    if (line === "" || /^(it|test)\.skip\(.*\);$/.test(line)) {
      if (permanent) break;
      continue;
    }
    if (!/^(\/\/|\*|\/\*)/.test(line)) break;
    if (line.includes("BLOCKED:")) {
      return { blocked: /BLOCKED:\s*([a-z0-9][a-z0-9-]*)/.exec(line)?.[1] ?? "" };
    }
    if (line.includes("PERMANENT-SKIP:")) permanent = true;
  }
  return permanent ? { permanent: true } : null;
}

/** Whether {@link skipReceipt} finds `PERMANENT-SKIP:` and no `BLOCKED:` above `node`. */
export function underPermanentSkip(sourceFile: ts.SourceFile, node: ts.Node): boolean {
  const receipt = skipReceipt(sourceFile, node);
  return receipt !== null && "permanent" in receipt;
}
