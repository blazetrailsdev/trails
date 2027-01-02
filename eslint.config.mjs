// @ts-check

import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import { keepWideningDefaultCasts } from "./eslint/keep-widening-default-casts.mjs";
import {
  prefilterNoFloatingPromises,
  prefilterNoMisusedPromises,
} from "./eslint/promise-rule-prefilters.mjs";
import unusedImports from "eslint-plugin-unused-imports";
import vitest from "@vitest/eslint-plugin";
import noSuperOverSeatedMember from "./eslint/no-super-over-seated-member.mjs";
import perfTagPlacement from "./eslint/perf-tag-placement.mjs";
import nieRequiresAnnotation from "./eslint/nie-requires-annotation.mjs";
import noConditionalInTest from "./eslint/no-conditional-in-test.mjs";
import noFunctionNameAsModuleName from "./eslint/no-function-name-as-module-name.mjs";
import asyncQueryingEmpty from "./eslint/async-querying-empty.mjs";
import noClassExpressionShadowingAliasedImport from "./eslint/no-class-expression-shadowing-aliased-import.mjs";
import sqliteDriverAwait from "./eslint/sqlite-driver-await.mjs";
import preferAwaitRelation from "./eslint/prefer-await-relation.mjs";
import manifestComplete from "./eslint/manifest-complete.mjs";
import requireTableTeardown from "./eslint/require-table-teardown.mjs";
import requireCanonicalRebuild from "./eslint/require-canonical-rebuild.mjs";
import noRawSql from "./eslint/no-raw-sql.mjs";
import { noRawSqlFiles, noRawSqlIgnores } from "./eslint/no-raw-sql-scope.mjs";
import {
  canonicalLoaderEnforcedGlobs,
  testInfraExemptIgnores,
} from "./eslint/test-infra-scope.mjs";
import noStandaloneAssociations from "./eslint/no-standalone-associations.mjs";
import noColonTestInDataPositions, {
  DATA_POSITION_FILES,
} from "./eslint/no-colon-test-in-data-positions.mjs";
import rubyCompatNativeRequired from "./eslint/ruby-compat-native-required.mjs";
import rubyCompatNativeFormTag from "./eslint/ruby-compat-native-form-tag.mjs";
import noInternalCanonicalLoaders from "./eslint/no-internal-canonical-loaders.mjs";
import noLoadSchemaWithStubbedDdl from "./eslint/no-load-schema-with-stubbed-ddl.mjs";
import thorImportBoundary from "./eslint/thor-import-boundary.mjs";
import thorCommandRegistration from "./eslint/thor-command-registration.mjs";
import noExplicitAnyDisable from "./eslint/no-explicit-any-disable.mjs";
import noDoubleCast from "./eslint/no-double-cast.mjs";
import noJsRenderingInRailsMessages from "./eslint/no-js-rendering-in-rails-messages.mjs";
import { readFileSync } from "node:fs";
import { tsImport } from "tsx/esm/api";
import parityPlugin, {
  configureParityPlugin,
  noRubyCompatReimplementationFiles,
  noRubyCompatReimplementationIgnores,
  railsFileStructureManifestAvailable,
  railsTestNamesManifestAvailable,
  sweptFilesInsideUnsweptTrees,
} from "@blazetrails/parity/eslint";

const { default: parityConfig } = await tsImport("./parity.config.ts", import.meta.url);
configureParityPlugin(parityConfig, import.meta.dirname);

// See the rails-file-structure-method-order block below: without real order
// data the rule passes every file, so we register it only when the manifest
// has data, and announce the skip instead of pretending to enforce.
const railsFileStructureManifestReady = railsFileStructureManifestAvailable();
// Same contract for rails-test-name-parity: without the Rails test names the
// rule accepts every test, so it registers only where the manifest is real.
const railsTestNamesManifestReady = railsTestNamesManifestAvailable();
if (!railsTestNamesManifestReady) {
  console.warn(
    "[eslint.config] rails-test-name-parity NOT registered: " +
      "packages/parity/eslint/rails-test-names.json has no Rails test names " +
      "(run packages/parity/lib/test-compare/extract-ruby-tests.rb, then " +
      "`pnpm tsx scripts/build-rails-test-names-manifest.ts`). Test-name parity " +
      "is enforced by the Rails API/Test Comparison CI job, not this run.",
  );
}
if (!railsFileStructureManifestReady) {
  console.warn(
    "[eslint.config] rails-file-structure-method-order NOT registered: " +
      "packages/parity/eslint/rails-file-structure-method-order.json has no order data " +
      "(run `pnpm parity:api` to build it). Method order is enforced by the " +
      "Rails API/Test Comparison CI job, not this run.",
  );
}

// AR test files with a backlog of un-torn-down raw `CREATE TABLE` SQL strings.
// They keep the createTable/dropTable helper check but opt out of the raw-SQL
// balance (`rawSql: false`) until ported. Ratchet this to zero — see
// eslint/require-table-teardown.mjs.
/** @type {string[]} */
const noFunctionNameAsModuleNameEnrolled = JSON.parse(
  readFileSync(new URL("./eslint/no-function-name-as-module-name.json", import.meta.url), "utf8"),
);
const requireTableTeardownRawSqlExclude = JSON.parse(
  readFileSync(
    new URL("./eslint/require-table-teardown-raw-sql-exclude.json", import.meta.url),
    "utf8",
  ),
);
/**
 * The canonical table names — the top-level keys of `TEST_SCHEMA` in
 * test-helpers/test-schema.ts, which the lint rule needs but cannot import
 * (it is TypeScript). Read from the source so the list can never drift: the
 * object's table keys are the only ones at two-space indent, column keys
 * nesting one level deeper. A parse that comes back near-empty would silently
 * disable the rule, so it fails loudly instead.
 */
function canonicalTableNames() {
  const source = readFileSync(
    new URL("./packages/activerecord/test/support/test-schema.ts", import.meta.url),
    "utf8",
  );
  const declaration = source.slice(source.indexOf("export const TEST_SCHEMA"));
  const body = declaration.slice(0, declaration.indexOf("\n};"));
  const names = [...body.matchAll(/^ {2}"?([\w.]+)"?: [{[]/gm)].map((m) => m[1]);
  if (names.length < 100) {
    throw new Error(
      `canonicalTableNames(): parsed only ${names.length} tables from test-schema.ts — the TEST_SCHEMA layout changed and require-canonical-rebuild would silently stop guarding.`,
    );
  }
  return names;
}
/** @type {string[]} */
const canonicalTables = canonicalTableNames();

// Linting the whole repo (`pnpm lint`) needs more than node's ~4.5 GB default
// heap now that `scripts/**` is in scope — 500 extra files, several of them
// thousands of lines. package.json's `lint` script raises it to 10240 MB; a
// bare `eslint .` OOMs.
const typescriptEslintRules = tseslint.plugin.rules;
const typescriptEslintPlugin = {
  ...tseslint.plugin,
  rules: {
    ...typescriptEslintRules,
    "no-floating-promises": prefilterNoFloatingPromises(
      typescriptEslintRules["no-floating-promises"],
    ),
    "no-misused-promises": prefilterNoMisusedPromises(typescriptEslintRules["no-misused-promises"]),
    "no-unnecessary-type-assertion": keepWideningDefaultCasts(
      typescriptEslintRules["no-unnecessary-type-assertion"],
    ),
  },
};
const typescriptEslintRecommended = tseslint.configs.recommended.map((config) =>
  config.plugins?.["@typescript-eslint"]
    ? { ...config, plugins: { ...config.plugins, "@typescript-eslint": typescriptEslintPlugin } }
    : config,
);

const VITE_APP_ASSETS_MESSAGE =
  "@blazetrails/vite-assets and @blazetrails/vite-trails handle only an app's browser assets; of trails' other packages, only @blazetrails/vite-plugin-trails may import them (see docs/porting/out-of-scope.md, \"importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)\").";

const VITE_PLUGIN_TRAILS_MESSAGE =
  '@blazetrails/vite-plugin-trails hosts a trails application in Vite; an application\'s vite config imports it, and no framework package imports it statically (see docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)").';

export default defineConfig(
  {
    ignores: [
      "vendor/**",
      "packages/libxml2-wasm/**",
      "**/.svelte-kit/**",
      "examples/homepage/hero/**",
      "**/dist/**",
      "**/*.tt.js",
      "**/*.tse.js",
      "packages/ember-cli-trails/test/dummy/my-app*/**",
      "packages/ember-cli-trails/test/assets/dummy/my-app/**",
      "packages/ember-cli-trails/test/**/dummy/tmp/**",
      "packages/ember-cli-trails/lib/generators/ember/init/templates/**",
      "packages/thor/test/fixtures/doc/*.rb.js",
      "packages/vite-assets/test/test_app/**",
      "scripts/standalone-ar-install-smoke/fixture/**",
      "packages/vite-assets/templates/**",
      "packages/pagy/javascripts/**",
      "packages/pagy/client/**",
      "packages/flipper/lib/ui/public/**",
      "packages/devise-webauthn/app/assets/javascript/**",
      "packages/pagy/config/**",
      "packages/vite-trails/templates/**",
      "packages/solid-queue/lib/generators/solid-queue/update/templates/**",
      "packages/solid-cable/lib/generators/solid-cable/update/templates/**",
      "packages/devise-passwordless/test/generators/templates/**",
      "packages/inertia/test/fixtures/**",
      // The Journey visualizer's shipped assets: fsm.js and fsm.css are
      // byte-for-byte copies of
      // vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/journey/visualizer/, and
      // index.html.tse is that directory's index.html.erb. TransitionTable#visualizer
      // reads all three off disk (transition_table.rb:131-134).
      "packages/actionpack/lib/action-dispatch/journey/visualizer/**",
      // Byte-for-byte copies of vendor/rails/v8.1.4.1/actionpack/test/fixtures/{public,公共}.
      "packages/actionpack/test/fixtures/public/**",
      "packages/actionpack/test/fixtures/公共/**",
      "examples/electron-writebook/app/javascript/**",
      "examples/electron-writebook/vendor/javascript/**",
      "examples/electron-writebook/public/vite*/**",
      "examples/chat/app/javascript/**",
      "examples/chat/vendor/javascript/**",
      "examples/chat/public/**",
      // Byte-for-byte copies of vendor/marcel/v1.1.1/test/fixtures.
      "packages/marcel/test/fixtures/**",
      // Generator destination fixtures, mirroring vendor/solid_cache/v1.0.10/test/fixtures/generators.
      "packages/solid-cache/test/fixtures/generators/**",
      // A declare-free app trails-tsc checks only through the models plugin.
      "packages/trails-tsc/test/plugins/fixtures/declare-free/**",
      "packages/trails-tsc/test/plugins/fixtures/model-outside-app/**",
      "packages/trails-tsc/test/plugins/fixtures/record-as-json/**",
      "packages/trails-tsc/test/plugins/fixtures/virtualized-controller/**",
      // Byte-for-byte copies of vendor/mini_magick/v5.3.1/spec/fixtures.
      "packages/mini-magick/test/fixtures/**",
      // Byte-for-byte copies of vendor/stimulus-rails/v1.3.4/test/fixtures/controllers.
      "packages/stimulus/test/fixtures/**",
      // Copies of vendor/stimulus-rails/v1.3.4/lib/install/app, bin/rails spelled bin/trails.
      "packages/stimulus/lib/install/app/**",
      // Byte-for-byte copies of vendor/rails/v8.1.4.1/activestorage/test/fixtures/files.
      "packages/activestorage/test/fixtures/files/**",
      // Byte-for-byte copies of vendor/rack/v3.2.8/test/cgi/assets.
      "packages/rack/test/cgi/assets/**",
      "**/dist-test/**",
      "**/.trails/**",
      "packages/website/static/**",
      "packages/website/build/**",
      // Vite/Vitest config files outside any tsconfig program — the typed
      // parser's project service cannot resolve them when linted by path.
      "packages/website/vite.sw.config.ts",
      "packages/website/vitest.config.ts",
      "packages/activerecord-cli/test/type-virtualization/fixtures/**",
      // `strip-asany`'s input sample is a file full of `as any` by
      // construction — linting it would be linting the codemod's test data.
      "scripts/__fixtures__/**",
      // Each parity fixture is a Ruby/TS twin pair (models.rb + models.ts,
      // query.rb + query.ts), part machine-generated by parity/translate and
      // part hand-edited, and its whole job is to stay shaped like the Ruby it
      // mirrors. Linting the TS half would pull it away from its twin.
      "packages/parity/lib/pipeline/fixtures/**",
      "packages/activerecord-cli/test/fixtures/**",
    ],
  },
  eslint.configs.recommended,
  typescriptEslintRecommended,
  {
    rules: { "@typescript-eslint/no-namespace": ["error", { allowDeclarations: true }] },
  },
  {
    // The rule tests run under vitest, where RuleTester picks up the injected
    // describe/it globals; the hooks around them are equally global.
    files: ["eslint/*.test.mjs", "packages/parity/eslint/*.test.mjs"],
    languageOptions: {
      globals: {
        describe: "readonly",
        it: "readonly",
        beforeEach: "readonly",
        afterEach: "readonly",
        beforeAll: "readonly",
        afterAll: "readonly",
      },
    },
  },
  {
    files: [".pnpmfile.cjs", "scripts/parity-standalone/fixture/standalone.pnpmfile.cjs"],
    languageOptions: { sourceType: "commonjs", globals: { module: "writable" } },
  },
  {
    files: ["packages/*/ts-plugin/index.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { module: "writable", require: "readonly" },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    files: ["examples/chat/app/views/pwa/service-worker.js"],
    languageOptions: { globals: { self: "readonly", clients: "readonly" } },
  },
  {
    files: ["packages/lexxy/test/dummy/app/javascript/**/*.js"],
    languageOptions: {
      globals: {
        document: "readonly",
        window: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
      },
    },
  },
  {
    files: ["examples/devise-gallery/app/javascript/**/*.js"],
    languageOptions: { globals: { document: "readonly" } },
  },
  {
    files: ["examples/chatter/app/javascript/**/*.js"],
    languageOptions: {
      globals: { document: "readonly", window: "readonly", MutationObserver: "readonly" },
    },
  },
  {
    files: [
      "packages/browser-runtime/public/*.js",
      "packages/website/playground/public/*.js",
      "packages/website/playground/scripts/*.mjs",
      "examples/browser-sqlite/scripts/*.mjs",
    ],
    languageOptions: {
      globals: {
        Headers: "readonly",
        self: "readonly",
        Response: "readonly",
        caches: "readonly",
        fetch: "readonly",
        MessageChannel: "readonly",
        document: "readonly",
        localStorage: "readonly",
      },
    },
  },
  {
    files: [
      "examples/react-native-notes/*.config.js",
      "examples/react-native-notes/{babel,shims,headless}/*.js",
    ],
    languageOptions: {
      sourceType: "commonjs",
      globals: { module: "writable", require: "readonly", __dirname: "readonly" },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },

  {
    plugins: {
      "unused-imports": unusedImports,
    },
    languageOptions: {
      globals: {
        Buffer: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        process: "readonly",
        console: "readonly",
        performance: "readonly",
        TextEncoder: "readonly",
        TextDecoder: "readonly",
        btoa: "readonly",
        atob: "readonly",
        Blob: "readonly",
        URL: "readonly",
      },
    },
    rules: {
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },

  // ── no-node-builtins (browser compat) ──
  {
    files: [
      "packages/arel/lib/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/activerecord/{lib,test}/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
      "packages/rack/lib/**/*.ts",
      "packages/actionpack/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
      "packages/ruby-compat/{lib,test}/**/*.ts",
    ],
    ignores: [
      "**/*.test.ts",
      // Adapter implementations — these ARE the abstraction layer
      "packages/ruby-compat/lib/async-context-adapter.ts",
      "packages/ruby-compat/lib/child-process-adapter.ts",
      "packages/ruby-compat/lib/crypto-adapter.ts",
      "packages/ruby-compat/lib/fs-adapter.ts",
      "packages/ruby-compat/lib/http-adapter.ts",
      "packages/ruby-compat/lib/os-adapter.ts",
      "packages/ruby-compat/lib/process-adapter.ts",
      "packages/ruby-compat/lib/repl-adapter.ts",
      "packages/ruby-compat/lib/worker-adapter.ts",
      "packages/ruby-compat/lib/zlib-adapter.ts",
      "packages/activesupport/lib/http-adapter.ts",
      // Node-only modules exposed via subpath imports (no browser equivalent)
      "packages/activerecord-cli/lib/tsc-wrapper/**",
      "packages/sqlite3/lib/node-sqlite.ts",
      "packages/sqlite3/lib/expo-sqlite.ts",
      "packages/activerecord/lib/encryption/config.ts",
      "packages/activerecord/lib/encryption/context.ts",
      "packages/activerecord/lib/connection-handling.ts",
      // MigrationProxy uses createRequire for synchronous file loading — Node-only
      "packages/activerecord/lib/deprecator.ts",
      // Migrator.fromDir scans filesystem and uses pathToFileURL for ESM import — Node-only
      "packages/activerecord/lib/migration.ts",
    ],
    rules: {
      "blazetrails/no-node-builtins": "error",
    },
  },

  // ── ruby-compat leaf: no Node AMBIENT globals ──
  // An import guard cannot see these — they are globals, not imports — and
  // `types: []` does not fence them either, because vitest's own types
  // re-reference @types/node transitively for the whole program.
  {
    files: ["packages/ruby-compat/{lib,test}/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "Buffer", message: "ruby-compat is a browser-safe leaf (RFC 0129)." },
        { name: "process", message: "ruby-compat is a browser-safe leaf (RFC 0129)." },
        { name: "__dirname", message: "ruby-compat is a browser-safe leaf (RFC 0129)." },
        { name: "__filename", message: "ruby-compat is a browser-safe leaf (RFC 0129)." },
      ],
    },
  },

  // ── blazetrails plugin (no-node-builtins + no-process-bypass + rails-private-jsdoc + no-native-date + sqlite-driver-await) ──
  // Registered without a `files` restriction so any block below can
  // reference its rules without re-declaring the plugin.
  {
    plugins: {
      blazetrails: {
        rules: {
          ...parityPlugin.rules,
          "no-super-over-seated-member": noSuperOverSeatedMember,
          "perf-tag-placement": perfTagPlacement,
          "no-conditional-in-test": noConditionalInTest,
          "no-function-name-as-module-name": noFunctionNameAsModuleName,
          "async-querying-empty": asyncQueryingEmpty,
          "no-class-expression-shadowing-aliased-import": noClassExpressionShadowingAliasedImport,
          "sqlite-driver-await": sqliteDriverAwait,
          "prefer-await-relation": preferAwaitRelation,
          "nie-requires-annotation": nieRequiresAnnotation,
          "require-table-teardown": requireTableTeardown,
          "require-canonical-rebuild": requireCanonicalRebuild,
          "no-raw-sql": noRawSql,
          "no-standalone-associations": noStandaloneAssociations,
          "no-colon-test-in-data-positions": noColonTestInDataPositions,
          "ruby-compat-native-required": rubyCompatNativeRequired,
          "ruby-compat-native-form-tag": rubyCompatNativeFormTag,
          "no-internal-canonical-loaders": noInternalCanonicalLoaders,
          "no-load-schema-with-stubbed-ddl": noLoadSchemaWithStubbedDdl,
          "thor-import-boundary": thorImportBoundary,
          "thor-command-registration": thorCommandRegistration,
          "no-explicit-any-disable": noExplicitAnyDisable,
          "no-double-cast": noDoubleCast,
          "no-js-rendering-in-rails-messages": noJsRenderingInRailsMessages,
          // Off by default — opt in per project (see eslint/manifest-complete.mjs).
          "manifest-complete": manifestComplete,
        },
      },
    },
  },

  // ── no-process-bypass: forbid direct process.* in browser-target src ──
  // process.* must go through @blazetrails/ruby-compat
  // so these packages can run on browser/non-Node hosts. Test files are
  // always exempt (legit mocking/inspection of the host process).
  // Per-package exemptions noted inline.
  {
    files: [
      "packages/trailties/lib/**/*.ts",
      "packages/thor/{lib,test}/**/*.ts",
      "packages/actionpack/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
      "packages/arel/lib/**/*.ts",
      "packages/rack/lib/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
    ],
    ignores: [
      "**/*.test.ts",
      // trailties: app-generator.ts contains template strings emitting
      // user-app code (which legitimately uses process.* at runtime in
      // the user's app).
      "packages/trailties/lib/generators/trails/app/app-generator.ts",
    ],
    rules: {
      "blazetrails/no-process-bypass": "error",
    },
  },

  // ── no-native-date (Temporal migration safety net) ──
  {
    files: [
      "packages/arel/lib/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/activerecord/{lib,test}/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
      "packages/rack/lib/**/*.ts",
      "packages/actionpack/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
      "packages/trailties/lib/**/*.ts",
      "packages/thor/{lib,test}/**/*.ts",
      "packages/website/src/**/*.ts",
    ],
    ignores: [
      "**/*.test.ts",
      "**/*.test-d.ts",
      // Temporal bridge — the canonical Date↔Instant adapter.
      "packages/activesupport/lib/temporal.ts",
      // Test infrastructure: travelTo, fixture helpers, etc.
      "packages/activesupport/lib/testing/**",
      "packages/activesupport/lib/testing-helpers.ts",
    ],
    rules: {
      "blazetrails/no-native-date": "error",
    },
  },

  // ── no-function-name-as-module-name: a class's `.name` is not `Module#name` (RFC 0260) ──
  {
    files: noFunctionNameAsModuleNameEnrolled.map((pkg) => `packages/${pkg}/lib/**/*.ts`),
    rules: {
      "blazetrails/no-function-name-as-module-name": "error",
    },
  },

  // ── no-getter-called-as-method ──
  // `hasChangesToSave` is a getter on Model.prototype, but Ruby's
  // uniform-access principle means a port transcribed from Rails'
  // `record.has_changes_to_save?` naturally comes out as a call. `tsc` cannot
  // catch it behind an `as any`, which is how six association call sites drifted
  // (four dead `typeof … === "function"` gates, two raising `?.()`).
  {
    files: ["packages/*/{src,lib,test}/**/*.ts"],
    rules: {
      "blazetrails/no-getter-called-as-method": "error",
    },
  },

  {
    files: ["packages/**/*.ts"],
    rules: {
      "blazetrails/no-class-expression-shadowing-aliased-import": "error",
    },
  },

  // ── no-super-over-seated-member ──
  // A member include() seats beneath a class has no JS `super` link; reach it
  // with rbCallSuper (docs/porting/modules.md, "A module included by an open set of classes
  // binds `super` at include time").
  {
    files: ["packages/**/*.ts"],
    rules: {
      "blazetrails/no-super-over-seated-member": "error",
    },
  },

  {
    files: ["packages/*/{src,lib,test}/**/*.ts"],
    ignores: ["**/*.test.ts", "**/*.test-d.ts"],
    rules: {
      "blazetrails/no-q-suffix-predicate": "error",
    },
  },

  // ── async-querying-empty ──
  // `Object#blank?`'s probe (core_ext/object/blank.rb:19) invokes every
  // non-`async` `empty?`, holding out the querying ones by their
  // `AsyncFunction` tag. A non-`async` promise-returning `isEmpty` carries no
  // such tag, so its query would be issued before anything could see it.
  {
    files: ["packages/*/{src,lib,test}/**/*.ts"],
    rules: {
      "blazetrails/async-querying-empty": "error",
    },
  },

  // ── rails-private-jsdoc (per-package rollout; widen as packages adopt) ──
  {
    files: [
      "packages/arel/lib/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/actionpack/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
      "packages/actioncable/lib/**/*.ts",
      "packages/activejob/lib/**/*.ts",
      "packages/activerecord/{lib,test}/**/*.ts",
      "packages/rack/lib/**/*.ts",
      "packages/rack-cache/lib/**/*.ts",
      "packages/globalid/{lib,test}/**/*.ts",
      "packages/i18n/lib/**/*.ts",
      "packages/listen/lib/**/*.ts",
      "packages/mysql2/lib/**/*.ts",
      "packages/pg/lib/**/*.ts",
      "packages/did-you-mean/lib/**/*.ts",
      "packages/bcrypt/lib/**/*.ts",
      "packages/trailties/lib/**/*.ts",
      "packages/thor/{lib,test}/**/*.ts",
      "packages/useragent/lib/**/*.ts",
      "packages/connection-pool/lib/**/*.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      "blazetrails/rails-private-jsdoc": "error",
    },
  },

  // ── unbacked-internal-needs-receipt (RFC 0121): the reverse direction of
  //    rails-private-jsdoc — an `@internal` with no Rails-private counterpart
  //    needs a `@noRailsEquivalent` receipt. Per-package enrollment, ONLY-GROW:
  //    a package joins this list once its tags are burnt down, and a package is
  //    never removed to turn a red run green. Keep in sync with the same block
  //    in packages/parity/eslint/rails-private-jsdoc.config.mjs.
  {
    files: [
      "packages/trailties/lib/**/*.ts",
      "packages/thor/{lib,test}/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
      "packages/globalid/{lib,test}/**/*.ts",
      "packages/i18n/lib/**/*.ts",
      "packages/activerecord/lib/**/*.ts",
      "packages/rack/lib/**/*.ts",
      "packages/did-you-mean/lib/**/*.ts",
      "packages/bcrypt/lib/**/*.ts",
      "packages/arel/lib/**/*.ts",
      "packages/actioncable/lib/**/*.ts",
      // Absent from the rails-private manifest by construction, so the
      // receipt pairing is mandatory package-wide there (RFC 0129).
      "packages/ruby-compat/{lib,test}/**/*.ts",
      "packages/useragent/lib/**/*.ts",
      "packages/connection-pool/lib/**/*.ts",
    ],
    // test-helpers/ mirrors Rails' test/ code, which the Ruby extractor never
    // reads, so the manifest cannot back an `@internal` there by construction
    // and `parity:api:extra` holds the tree out of scoring entirely.
    ignores: ["**/*.test.ts", "**/test-helpers/**"],
    rules: {
      "blazetrails/unbacked-internal-needs-receipt": "error",
    },
  },

  // ── rails-error-parity: every in-scope file must mirror Rails' error-class
  //    hierarchy (name + parent) for the manifest classes mapped to it — not
  //    just errors.ts, since ActiveSupport scatters error classes across many
  //    files — and Rails-mirroring source must throw
  //    ported error classes rather than the bare global `Error`. Manifest:
  //    packages/parity/eslint/rails-error-classes.json (built by
  //    `pnpm tsx scripts/build-rails-error-manifest.ts`). At `warn` here:
  //    pre-existing violations are counted per file against origin/main by
  //    `pnpm parity:lint:counts` (packages/parity/lib/eslint-count.ts), which reds
  //    any increase. ──
  {
    files: [
      "packages/activerecord/{lib,test}/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      "blazetrails/rails-error-parity": "warn",
    },
  },

  // arel's enrollment carries one extra ignore: `test-helpers/` mirrors Rails'
  // `test/` tree, which the error-class manifest never reads, so its throws
  // (assertion failures, test-double guards) have no ported class to reach for.
  // Kept as its own block so the three packages above stay strictly gated.
  {
    files: ["packages/arel/lib/**/*.ts"],
    ignores: ["**/*.test.ts", "**/test-helpers/**"],
    rules: {
      "blazetrails/rails-error-parity": "error",
    },
  },

  {
    files: [
      "packages/actionpack/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
      "packages/rack/lib/**/*.ts",
      "packages/trailties/lib/**/*.ts",
      "packages/thor/{lib,test}/**/*.ts",
      "packages/activejob/lib/**/*.ts",
      "packages/bcrypt/lib/**/*.ts",
      "packages/date/lib/**/*.ts",
      "packages/did-you-mean/lib/**/*.ts",
      "packages/globalid/{lib,test}/**/*.ts",
      "packages/i18n/lib/**/*.ts",
      "packages/msgpack/lib/**/*.ts",
      "packages/rack-cors/lib/**/*.ts",
      "packages/rack-protection/lib/**/*.ts",
      "packages/rack-attack/lib/**/*.ts",
      "packages/rack-contrib/lib/**/*.ts",
      "packages/rack-timeout/lib/**/*.ts",
      "packages/redis/lib/**/*.ts",
      "packages/redis-client/lib/**/*.ts",
      "packages/rack-proxy/lib/**/*.ts",
      "packages/rack-session/lib/**/*.ts",
      "packages/rack-test/lib/**/*.ts",
    ],
    ignores: ["**/*.test.ts", "**/test-helpers/**"],
    rules: {
      "blazetrails/rails-error-parity": "error",
    },
  },

  // ── rails-callback-invocations: a ported ActiveRecord method whose Rails
  //    counterpart fires lifecycle callbacks (`_run_<event>_callbacks` /
  //    `run_callbacks(:event)`) must keep firing them via
  //    `runCallbacks("<event>")` / `runAllCallbacks`. Manifest:
  //    packages/parity/eslint/rails-callback-invocations.json (built by
  //    `pnpm tsx packages/parity/lib/api-compare/build-rails-privates-manifest.ts`, refreshed on
  //    `pnpm parity:api`). ──
  {
    files: ["packages/activerecord/{lib,test}/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "blazetrails/rails-callback-invocations": "error",
    },
  },

  // ── rails-arel-tosql: a class may define `toSql`/`toSqlAndBinds` only if
  //    its Rails counterpart defines `to_sql`/`to_sql_and_binds`. Enforces
  //    Arel fidelity — build SQL through real Arel AST nodes + visitors, not
  //    hand-mashed strings. Allow-set: packages/parity/eslint/rails-tosql-classes.json (built
  //    by `pnpm tsx scripts/build-rails-tosql-manifest.ts` from the api-compare
  //    manifest). ──
  {
    files: [
      "packages/activerecord/{lib,test}/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/arel/lib/**/*.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      "blazetrails/rails-arel-tosql": "error",
    },
  },

  {
    files: ["packages/*/{src,lib,test}/**/*.ts"],
    rules: {
      "blazetrails/inlined-from-placement": "error",
      "blazetrails/perf-tag-placement": "error",
    },
  },

  // ── rails-deprecated-jsdoc (deprecation parity) ──
  // Requires `@deprecated` JSDoc where Rails deprecates the same method.
  {
    files: [
      "packages/arel/lib/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/actionpack/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
      "packages/activerecord/{lib,test}/**/*.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      "blazetrails/rails-deprecated-jsdoc": "error",
    },
  },

  // ── rails-file-structure-method-order (per-package rollout) ──
  // Method-order slice of the rails-file-structure rule family
  // (the tasks repo's `archive/trails-docs/infrastructure/rails-file-structure-mirror-plan.md`). Enforces that class
  // members + top-level functions match the Rails source order
  // documented in `packages/parity/eslint/rails-file-structure-method-order.json` (built
  // by `pnpm tsx packages/parity/lib/api-compare/build-rails-file-structure-manifest.ts`,
  // invoked by `pnpm parity:api`). Autofixable.
  //
  // Enforcement lives in the Rails API/Test Comparison job, the only job that
  // builds rails-api.json. Everywhere else (the Lint job, a local `pnpm lint`
  // without a compare run) the manifest is the builder's empty fallback, under
  // which the rule passes every file. Registering it there would advertise
  // enforcement that cannot happen, so we skip the block and say so out loud.
  ...(railsFileStructureManifestReady
    ? [
        {
          files: [
            "packages/arel/lib/**/*.ts",
            "packages/activemodel/lib/**/*.ts",
            "packages/actioncable/lib/**/*.ts",
            "packages/activerecord/lib/connection-adapters/**/*.ts",
            "packages/activerecord/{lib,test/cases}/adapters/**/*.ts",
          ],
          ignores: ["**/*.test.ts"],
          rules: {
            "blazetrails/rails-file-structure-method-order": "error",
          },
        },
      ]
    : []),

  // ── rails-test-name-parity (per-package rollout, only-shrink) ──
  // Every non-skipped test in a Rails-named test file must carry a Rails test
  // name; TS-only tests belong in the file's `.trails.test.ts` twin. Marks in
  // `packages/parity/eslint/rails-test-name-parity-mark.json` carry today's extras and only
  // shrink (`pnpm parity:test:names:tighten`).
  ...(railsTestNamesManifestReady
    ? [
        {
          files: [
            "packages/actionview/{lib,test}/**/*.test.ts",
            "packages/arel/{lib,test}/**/*.test.ts",
            "packages/date/test/**/*.test.ts",
            "packages/did-you-mean/test/**/*.test.ts",
            "packages/globalid/test/**/*.test.ts",
            "packages/i18n/test/**/*.test.ts",
          ],
          rules: {
            "blazetrails/rails-test-name-parity": "error",
          },
        },
      ]
    : []),

  // ── nie-requires-annotation: every `throw new NotImplementedError` must
  // carry a `// @nie disposition=…` comment. Tracks the elimination
  // initiative (tracked as stories in the tasks repo; see `pnpm tasks`).
  {
    files: [
      "packages/activerecord/{lib,test}/**/*.ts",
      "packages/actionpack/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
      "packages/arel/lib/**/*.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      "blazetrails/nie-requires-annotation": "error",
    },
  },

  // ── expected-fixtures: activerecord test files must load Rails-declared
  //    fixture sets via useFixtures({...}). Files currently lacking it are
  //    tracked in packages/parity/eslint/expected-fixtures-exclude.json and ratcheted down
  //    as porters migrate. See packages/parity/eslint/expected-fixtures.mjs. ──
  {
    files: ["packages/activerecord/test/**/*.test.ts"],
    rules: {
      "blazetrails/expected-fixtures": "error",
    },
  },

  // ── test-fixture-parity: hard-gate active tests whose Rails counterpart
  //    uses fixtures but which call no fixture accessor in their it() body.
  //    Skipped tests (it.skip/.todo, describe.skip) are exempt — they are the
  //    migration backlog. Files not yet ported off inline models are listed in
  //    packages/parity/eslint/test-fixture-parity-exclude.json and ratcheted down as porters
  //    adopt useFixtures. Mapping: packages/parity/eslint/test-fixture-parity.json (committed). ──
  {
    files: ["packages/activerecord/test/**/*.test.ts"],
    rules: {
      "blazetrails/test-fixture-parity": "error",
    },
  },
  // ── require-table-teardown: every createTable("foo") in an AR test must be
  //    balanced by an explicit dropTable("foo") in the same file, and the
  //    carpet-bomb dropAllTables() is forbidden. Leaked tables collide with
  //    sibling files under parallel forks. test-helpers/** is exempt — those
  //    tests exercise createTable/dropTable/dropAllTables as the subject under
  //    test. Each drop must also sit where a failed assertion still reaches it
  //    — an afterEach/afterAll or a finally (`failureSafe`, on by default), as
  //    Rails' `teardown` does. See eslint/require-table-teardown.mjs. ──
  {
    files: ["packages/activerecord/test/**/*.test.ts"],
    ignores: testInfraExemptIgnores,
    rules: {
      "blazetrails/require-table-teardown": ["error", { rawSql: true }],
    },
  },
  // Grandfathered: files with an un-torn-down raw `CREATE TABLE` backlog keep
  // the helper check but opt out of raw-SQL balancing. Ratchet to zero. Spread
  // conditionally — flat config rejects an empty `files` array once the list is
  // burned down.
  ...(requireTableTeardownRawSqlExclude.length
    ? [
        {
          files: requireTableTeardownRawSqlExclude,
          rules: {
            "blazetrails/require-table-teardown": ["error", { rawSql: false }],
          },
        },
      ]
    : []),

  // ── require-canonical-rebuild: a test file that drops a canonical table
  //    (a TEST_SCHEMA key) must restore it in the same file, via
  //    loadCanonicalSchema() (support/canonical-schema.ts). A canonical table left
  //    dropped drifts the shared per-worker database for the next file.
  //    test-helpers/** is exempt — the canonical loaders are its subject under
  //    test. See eslint/require-canonical-rebuild.mjs. ──
  {
    files: ["packages/activerecord/test/**/*.test.ts"],
    ignores: testInfraExemptIgnores,
    rules: {
      "blazetrails/require-canonical-rebuild": ["error", { canonicalTables }],
    },
  },

  // ── no-raw-sql: ban raw SQL strings passed to execution sinks (and the
  //    RFC-0022 `sql.replace`/`sql.concat` string-surgery pattern) outside the
  //    adapter/DDL layer. Build queries with @blazetrails/arel. The adapter
  //    layer, migrations, and schema dumpers legitimately render SQL and are
  //    excluded. The scope globs are the single source of truth shared with the
  //    rule's own filename check — see eslint/no-raw-sql-scope.mjs. ──
  {
    files: noRawSqlFiles,
    ignores: noRawSqlIgnores,
    rules: {
      "blazetrails/no-raw-sql": "error",
    },
  },

  // ── no-standalone-associations: associations must be declared in-class via
  //    `this.<macro>(…)` in a `static {}` block, not bolted on after the class
  //    with the standalone `Associations.<macro>.call(Model, …)` form. The
  //    in-class form lets materialize-model-declares.ts generate the `declare`
  //    accessors so `parent.children` reads naturally. Autofixable when the
  //    target class is same-file with a static block (else report-only).
  //    At `warn` here: pre-existing sites are counted per file against
  //    origin/main by `pnpm parity:lint:counts`, so only NEW standalone usages
  //    fail. See eslint/no-standalone-associations.mjs. ──
  {
    files: ["packages/*/{src,lib,test}/**/*.ts"],
    rules: {
      "blazetrails/no-standalone-associations": "warn",
    },
  },

  // ── no-ruby-compat-reimplementation: a Ruby primitive is declared once, in
  //    @blazetrails/ruby-compat, and called everywhere else. Today's copies
  //    hold one row each in the ONLY-SHRINK exclude JSON. ──
  {
    files: noRubyCompatReimplementationFiles,
    ignores: noRubyCompatReimplementationIgnores,
    rules: {
      "blazetrails/no-ruby-compat-reimplementation": "error",
    },
  },

  // ── ruby-compat-needs-mri-citation: `parity:api` can never enroll
  //    ruby-compat (MRI's surface is C), so its anchor is a RESOLVED
  //    `vendor/ruby/<file>:<line>` citation plus a `@noRailsEquivalent
  //    PERMANENT` receipt on every export. ──
  //    The platform adapters (RFC 0135) are the one shape in the package that
  //    is NOT an MRI primitive: `crypto-adapter.ts`, `fs-adapter.ts` and the
  //    four small adapters beside them are the backend contracts the Ruby
  //    classes register against, so `registerCryptoAdapter`, `registerFsAdapter`
  //    and friends have
  //    no `vendor/ruby/` line to cite. They still carry their receipts; only
  //    the citation half is out of scope for them. `lib/racc/` is exempt
  //    whole: it is the racc gem port, which `parity:api` scores against
  //    `vendor/racc/`, so its exports need neither. This ignores list must stay
  //    in sync with the same block in packages/parity/eslint/rails-private-jsdoc.config.mjs,
  //    which is the enforcing run (it is the CI job that fetches vendor/ruby).
  {
    files: ["packages/ruby-compat/{lib,test}/**/*.ts"],
    ignores: [
      "**/*.test.ts",
      "packages/ruby-compat/lib/async-context-adapter.ts",
      "packages/ruby-compat/lib/child-process-adapter.ts",
      "packages/ruby-compat/lib/crypto-adapter.ts",
      "packages/ruby-compat/lib/fs-adapter.ts",
      "packages/ruby-compat/lib/http-adapter.ts",
      "packages/ruby-compat/lib/os-adapter.ts",
      "packages/ruby-compat/lib/process-adapter.ts",
      "packages/ruby-compat/lib/racc/**",
      "packages/ruby-compat/lib/repl-adapter.ts",
      "packages/ruby-compat/lib/worker-adapter.ts",
      "packages/ruby-compat/lib/zlib-adapter.ts",
    ],
    rules: {
      "blazetrails/ruby-compat-needs-mri-citation": "error",
    },
  },

  // ── no-internal-canonical-loaders: a *.test.ts must not import the internal
  //    canonical loaders (loadCanonicalSchema in support/canonical-schema.ts,
  //    ensureCanonicalTables in support/canonical-table-rebuild.ts)
  //    directly — wire the canonical schema + fixtures through `fixtures({ ... })`.
  //    Only canonical-schema.trails.test.ts / canonical-table-rebuild.trails.test.ts may
  //    import them, to test them directly (allowlisted in the rule).
  //    Enforced across every workspace package, not just activerecord: the
  //    loaders are matched by module basename, so a test file in another
  //    package reaching for one would otherwise never be linted at all.
  //    scripts/ is covered too: its tests are as able to reach for a loader as
  //    a package's, and nothing in the tree is globally ignored any more.
  //    See eslint/no-internal-canonical-loaders.mjs. ──
  {
    files: canonicalLoaderEnforcedGlobs,
    rules: {
      "blazetrails/no-internal-canonical-loaders": "error",
    },
  },

  {
    files: ["packages/thor/{lib,test}/**/*.ts"],
    rules: {
      "blazetrails/thor-import-boundary": "error",
    },
  },

  {
    files: ["packages/thor/{lib,test}/**/*.ts"],
    rules: {
      "blazetrails/thor-command-registration": "error",
    },
  },

  {
    files: ["packages/trailties/lib/**/*.ts"],
    rules: {
      "blazetrails/thor-command-registration": [
        "error",
        {
          baseClasses: ["NamedBase", "AppBase", "ModelGenerator", "ResourceGenerator"],
          baseImports: [
            "command/base.js",
            "/base.js",
            "generators/tse.js",
            "/tse.js",
            "@blazetrails/trailties/generators",
          ],
        },
      ],
    },
  },

  // ── no-load-schema-with-stubbed-ddl: a test that stubs any DDL emitter the
  //    canonical half goes through (see
  //    packages/activerecord/test/support/stubbed-ddl-methods.ts) lays
  //    nothing on the database, so `loadSchema`'s canonical half would query
  //    tables that were never created (PR #5676). Those arm-content covers must
  //    call `loadAdapterSpecificSchema` directly. The self-test allowlist in
  //    no-internal-canonical-loaders lets `loadSchema` into exactly these
  //    files, so this rule is what closes the hole.
  //    See eslint/no-load-schema-with-stubbed-ddl.mjs. ──
  {
    files: ["packages/activerecord/test/**/*.test.ts"],
    // The guard cover is the one file that must do exactly what the rule
    // forbids: it stubs those emitters to assert `loadSchema` *refuses* such an
    // adapter (support/load-schema-helper.ts, assertNotArmProbe) instead of
    // running its canonical half.
    ignores: [
      "packages/activerecord/test/cases/support/load-schema-helper-arm-guard.trails.test.ts",
    ],
    rules: {
      "blazetrails/no-load-schema-with-stubbed-ddl": "error",
    },
  },

  // ── sqlite-driver-await: driver call sites must be awaited ──
  {
    files: [
      "packages/activerecord/{lib,test/cases}/connection-adapters/sqlite3/**/*.ts",
      "packages/activerecord/lib/connection-adapters/sqlite3-adapter.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      "blazetrails/sqlite-driver-await": "error",
    },
  },

  // ── prefer-await-relation: await relations directly, don't call .toArray() ──
  // Applies to both app code and test files across the ported packages.
  {
    files: [
      "packages/arel/{lib,test}/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/activerecord/{lib,test}/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
    ],
    rules: {
      // `warn`, not `error`: `.toArray()` is the established relation
      // materializer across ~1700 call sites. Surfacing it advisory-only
      // (autofixable via `--fix`) lets the codebase converge to direct awaits
      // without breaking lint or forcing a mass rewrite in one PR.
      "blazetrails/prefer-await-relation": "error",
    },
  },

  // ── no-colon-test-in-data-positions: a data Symbol is a JS symbol, never colon text (RFC 0466) ──
  {
    files: DATA_POSITION_FILES,
    rules: {
      "blazetrails/no-colon-test-in-data-positions": "error",
    },
  },

  // ── ruby-compat-native-required: the native form where it is the same operation (RFC 0194) ──
  {
    files: ["packages/*/{src,lib,test}/**/*.ts"],
    rules: {
      "blazetrails/ruby-compat-native-required": "error",
    },
  },

  // ── ruby-compat-native-form-tag: every ruby-compat export names its native form (RFC 0194) ──
  {
    files: ["packages/ruby-compat/lib/**/*.ts"],
    rules: {
      "blazetrails/ruby-compat-native-form-tag": "error",
    },
  },

  {
    files: ["packages/*/lib/**/*.{ts,tsx,mts,cts}"],
    rules: {
      "blazetrails/no-bare-ruby-compat-import": "error",
    },
  },

  // ── activemodel ──
  {
    files: ["packages/activemodel/{lib,test}/**/*.ts"],
    rules: {
      "unused-imports/no-unused-vars": "off",
    },
  },
  {
    files: ["packages/activemodel/test/**/*.test.ts"],
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      "vitest/no-disabled-tests": "off",
      "vitest/no-identical-title": "off",
      "vitest/expect-expect": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },

  // ── activerecord ──
  // Package-wide rule relaxations (src + tests). no-explicit-any is handled
  // separately below so it can ratchet per-area.
  {
    files: ["packages/{activerecord,sqlite3}/{lib,test}/**/*.ts"],
    rules: {
      "@typescript-eslint/no-this-alias": "off",
      "unused-imports/no-unused-vars": "off",
      "no-empty": "off",
      "no-useless-assignment": "off",
    },
  },
  // no-explicit-any is a burndown (RFC 0037), held at `warn` here and counted
  // per file against origin/main by `pnpm parity:lint:counts`
  // (packages/parity/lib/eslint-count.ts): a file above its base count, or a new
  // file with any `any`, is red. Fix the `any`.
  {
    files: ["packages/activerecord/{lib,test}/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "warn" },
  },
  // ── no-explicit-any-disable: forbid silencing `no-explicit-any` inline.
  //    With the rule at `error`, the workaround shifts from `as any` to an
  //    inline `eslint-disable`. Disabling the rule must itself be an error —
  //    fix the `any`. No allowlist; applies to src and tests. ──
  {
    files: ["packages/activerecord/{lib,test}/**/*.ts", "packages/arel/{lib,test}/**/*.ts"],
    rules: {
      "blazetrails/no-explicit-any-disable": "error",
    },
  },

  {
    files: [
      "packages/arel/lib/**/*.ts",
      "packages/globalid/{lib,test}/**/*.ts",
      "packages/i18n/lib/**/*.ts",
      "packages/rack/lib/**/*.ts",
      "packages/rack-session/lib/**/*.ts",
    ],
    ignores: ["**/*.test.ts", "**/test-helpers/**"],
    rules: {
      "blazetrails/no-js-rendering-in-rails-messages": "error",
    },
  },

  // ── no-raw-control-bytes: keep every source greppable. A raw NUL makes
  //    grep/ripgrep classify the file as binary and skip it silently, so an
  //    audit for a symbol gets a wrong answer (this happened to
  //    canonical-table-rebuild.ts). Write control characters as escapes. ──
  {
    files: ["**/*.ts", "**/*.mts", "**/*.mjs", "**/*.js"],
    rules: {
      "blazetrails/no-raw-control-bytes": "error",
    },
  },

  // ── no-freeform-comments, repo-wide default. trails is a line-by-line Rails
  //    port, so a comment that restates the TS competes with the Ruby for
  //    authority and rots independently of both. The autofix DELETES; it keeps
  //    the repo's own JSDoc receipts and tool directives, and nothing else —
  //    Rails' own comments and `.rb:LINE` citations included.
  //
  //    The rule is `error` everywhere. What follows is an EXCLUSION list of
  //    trees. It began as the backlog, measured by running the rule in
  //    report mode
  //    (`--rule '{"blazetrails/no-freeform-comments":["warn",{"report":true}]}'`)
  //    over the repo on 2026-08-28: 3790 files scanned, 2421 with violations,
  //    24185 violations. That backlog is swept, and the rows left are
  //    PERMANENT.
  //
  //    The list is ONLY-SHRINK, on the same discipline as every other ratchet
  //    here: a row is never added, never
  //    widened, and never extended to cover new work. Landing a new file under
  //    an excluded tree does not earn it a pass — write it without prose.
  //    Rows are trees rather than files because the backlog was 2421 files
  //    deep. Nothing that linted clean then rides on a row: every
  //    individually-clean file inside an excluded tree is re-enrolled by the
  //    block below
  //    (`sweptFilesInsideUnsweptTrees`).
  {
    files: ["**/*.ts", "**/*.mts", "**/*.mjs", "**/*.js"],
    ignores: [
      // PERMANENT. packages/parity/lib/test-compare/output/ is generator output — the
      // missing-*-stubs.test.ts files hold Rails test names verbatim and are
      // rewritten by `packages/parity/lib/test-compare/generate-stubs.ts` on every run.
      // This row never shrinks; there is nothing to sweep.
      "packages/parity/lib/test-compare/output/**",

      // PERMANENT. The tooling and site trees stay out for good (operator
      // ruling, 2026-12-28). CLAUDE.md gives them their own rule: comment
      // only context the code cannot show.
      "packages/website/**",
      "examples/**",
      "eslint/**",
      "scripts/**",
      "packages/parity/**",
      "packages/app-parity/lib/test-compare/{assertion-kinds,extract-ts-core,gates,types}.ts",
      "eslint.config.mjs",
      "vitest.config.ts",
      "vitest.dx-tests.config.ts",
    ],
    rules: {
      "blazetrails/no-freeform-comments": "error",
    },
  },
  // ── no-freeform-comments, individually-clean files inside an excluded tree.
  //    An exclusion row above is a tree, so it would otherwise hand a pass to
  //    the files under it that carry no comment today. These 65 do, measured
  //    with the rest of the list, and they are re-enrolled here so the flip
  //    costs no coverage. A file is never removed from the list to turn a run
  //    green. ──
  {
    files: sweptFilesInsideUnsweptTrees,
    rules: {
      "blazetrails/no-freeform-comments": "error",
    },
  },

  // ── no conditionals in tests (all packages except activerecord) ──
  {
    files: ["packages/*/{src,lib,test}/**/*.test.ts", "packages/*/dx-tests/**/*.test.ts"],
    ignores: ["packages/activerecord/**", "packages/sqlite3/**", "packages/parity/**"],
    plugins: { vitest },
    rules: {
      "vitest/no-conditional-in-test": "error",
      "vitest/no-conditional-expect": "error",
      "vitest/no-conditional-tests": "error",
    },
  },

  {
    files: [
      "packages/marcel/test/extension.test.ts",
      "packages/nokogiri/test/html5/test-tree-construction.test.ts",
    ],
    rules: {
      "vitest/no-conditional-tests": "off",
    },
  },
  {
    files: ["packages/marcel/test/support/test-helper.ts"],
    rules: {
      "no-useless-assignment": "off",
      "prefer-const": ["error", { destructuring: "all" }],
    },
  },

  {
    files: [
      "packages/rake/test/test-rake-path-map-explode.test.ts",
      "packages/rake/test/test-rake-path-map.test.ts",
    ],
    rules: {
      "vitest/no-conditional-in-test": "off",
      "vitest/no-conditional-expect": "off",
      "blazetrails/no-conditional-in-test": "error",
    },
  },

  // The gem's own tests branch on its test helper's predicates
  // (vendor/strong-migrations/v3.0.0/test/support/helpers.rb).
  {
    files: ["packages/strong-migrations/test/*.test.ts"],
    ignores: ["packages/strong-migrations/test/*.trails.test.ts"],
    rules: {
      "vitest/no-conditional-in-test": "off",
      "vitest/no-conditional-expect": "off",
      "blazetrails/no-conditional-in-test": [
        "error",
        {
          adapterPredicates: [
            "isPostgresql",
            "isMysql",
            "isMariadb",
            "isTransactionTimeout",
            "isEnforcedOption",
          ],
          versionReaders: ["arVersion", "postgresqlVersion"],
        },
      ],
    },
  },

  // ── activerecord: no-conditional-tests and no-conditional-in-test are
  // clean. no-conditional-expect still has outstanding violations; enable
  // it in a follow-up PR as the sites are driven to zero.
  {
    files: [
      "packages/activerecord/test/**/*.test.ts",
      "packages/sqlite3/test/**/*.test.ts",
      "packages/activerecord/dx-tests/**/*.test.ts",
    ],
    plugins: { vitest },
    rules: {
      "vitest/no-conditional-tests": "error",
      "blazetrails/no-conditional-in-test": "error",
    },
  },

  // ── activesupport ──
  {
    files: ["packages/activesupport/{lib,test}/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-this-alias": "off",
      "@typescript-eslint/no-namespace": "off",
      "unused-imports/no-unused-vars": "off",
      "no-empty": "off",
    },
  },
  {
    files: ["packages/activesupport/{lib,test}/**/*.test.ts"],
    rules: {
      "@typescript-eslint/no-unused-expressions": "off",
    },
  },

  // ── state-machines ──
  {
    files: [
      "packages/state-machines{,-activemodel,-activerecord,-audit-trail}/test/**/*.ts",
      "packages/vitest-matchers/test/state-machines-rspec/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },

  // ── rack ──
  {
    files: ["packages/rack/{lib,test}/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["packages/rack/lib/common-logger.ts"],
    rules: {
      "no-control-regex": "off",
    },
  },

  // ── actionpack + trailties ──
  {
    files: [
      "packages/actionpack/{lib,test}/**/*.ts",
      "packages/trailties/{lib,test}/**/*.ts",
      "packages/thor/{lib,test}/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "unused-imports/no-unused-vars": "off",
      "no-undef": "off",
    },
  },

  // Held at `warn` and counted per file against origin/main by
  // `pnpm parity:lint:counts`, so every package's casts only fall (RFC 0476).
  {
    files: ["packages/*/lib/**/*.ts"],
    ignores: ["packages/{activerecord,arel}/lib/**/*.ts"],
    rules: { "blazetrails/no-explicit-any-disable": "warn" },
  },
  {
    files: ["packages/*/lib/**/*.ts"],
    rules: { "blazetrails/no-double-cast": "warn" },
  },
  {
    files: ["examples/*/{app,config,lib,electron}/**/*.{ts,tsx}"],
    rules: {
      "blazetrails/no-double-cast": "warn",
      "blazetrails/no-explicit-any-disable": "warn",
    },
  },
  {
    files: ["packages/{rack,thor,trailties}/lib/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "warn" },
  },
  {
    files: [
      "packages/activerecord/lib/**/*.ts",
      "packages/actionpack/lib/**/*.ts",
      "packages/activesupport/lib/**/*.ts",
      "packages/activemodel/lib/**/*.ts",
      "packages/actionview/lib/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "blazetrails/no-explicit-any-disable": "error",
    },
  },

  // ── website ──
  {
    files: ["packages/website/src/**/*.ts", "packages/website/server/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "no-useless-assignment": "off",
      "no-undef": "off",
    },
  },

  // ── no-unnecessary-type-assertion: scoped typed-lint block (projectService only, not recommendedTypeChecked) ──
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unnecessary-type-assertion": "warn",
    },
  },

  {
    files: ["packages/*/parity.config.ts", "packages/*/parity/assertion-receipts.ts"],
    languageOptions: {
      parserOptions: { projectService: false, project: "eslint/tsconfig.parity-config.json" },
    },
  },

  // ── dropped-Promise guards (RFC 0063, widened by RFC 0234) ──
  // Both rules need type info, supplied by the projectService block above,
  // which covers every `**/*.ts` but the parity configs and assertion receipts,
  // whose own program supplies it.
  //
  //  - no-misused-promises (all three sub-checks on), over the two packages
  //    RFC 0063's async-validation flip touched: `checksConditionals` catches a
  //    Promise in a boolean position (`if (record.isValid())` is always
  //    truthy); `checksVoidReturn` catches an async callback / adapter override
  //    passed where a void return is expected; `checksSpreads` catches a
  //    Promise spread into an object.
  {
    files: ["packages/**/*.ts"],
    rules: {
      "@typescript-eslint/no-misused-promises": [
        "warn",
        { checksConditionals: true, checksVoidReturn: true, checksSpreads: true },
      ],
    },
  },
  {
    files: [
      "packages/activemodel/lib/**/*.ts",
      "packages/activerecord/{lib,test}/**/*.ts",
      "scripts/**/*.ts",
      "packages/parity/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksConditionals: true, checksVoidReturn: true, checksSpreads: true },
      ],
    },
  },
  {
    files: ["packages/parity/**/*.ts"],
    rules: {
      "blazetrails/no-getter-called-as-method": "off",
      "blazetrails/no-class-expression-shadowing-aliased-import": "off",
      "blazetrails/no-q-suffix-predicate": "off",
      "blazetrails/async-querying-empty": "off",
      "blazetrails/inlined-from-placement": "off",
      "blazetrails/perf-tag-placement": "off",
      "blazetrails/no-standalone-associations": "off",
      "blazetrails/ruby-compat-native-required": "off",
      "blazetrails/no-bare-ruby-compat-import": "off",
    },
  },
  //  - no-floating-promises, over every package's sources and tests and
  //    `scripts/`, with `ignoreVoid: false` so `void <promise>` is a finding
  //    (RFC 0234 § 1); no-floating-maybe-promise, the thenable unions upstream
  //    skips; no-swallowed-rejection (RFC 0234 § 1); and
  //    constructor-creates-no-promise (RFC 0234 § 2). All four, and
  //    no-misused-promises above, are `warn`: `pnpm parity:promises` holds each package to its
  //    only-shrink mark in its `parity/promise-count-mark.json`, so a new
  //    finding reds CI there.
  {
    files: ["packages/**/*.ts", "scripts/**/*.ts"],
    rules: {
      "@typescript-eslint/no-floating-promises": ["warn", { ignoreVoid: false }],
      "blazetrails/constructor-creates-no-promise": "warn",
      "blazetrails/no-swallowed-rejection": "warn",
      "blazetrails/no-floating-maybe-promise": "warn",
    },
  },
  {
    files: ["packages/website/playground/**/*.ts", "packages/browser-runtime/**/*.ts"],
    rules: {
      "@typescript-eslint/no-floating-promises": ["error", { ignoreVoid: false }],
      "blazetrails/constructor-creates-no-promise": "error",
      "blazetrails/no-swallowed-rejection": "error",
      "blazetrails/no-floating-maybe-promise": "error",
    },
  },
  {
    files: [
      "packages/**/*.{ts,tsx,mts,cts,js,mjs,cjs}",
      "scripts/**/*.{ts,tsx,mts,cts,js,mjs,cjs}",
      "*.config.{ts,mts,cts,js,mjs,cjs}",
    ],
    ignores: [
      "packages/vite-assets/**",
      "packages/vite-trails/**",
      "packages/vite-plugin-trails/**",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@blazetrails/vite-assets",
                "@blazetrails/vite-assets/*",
                "@blazetrails/vite-trails",
                "@blazetrails/vite-trails/*",
                "**/vite-assets/lib/**",
                "**/vite-trails/lib/**",
                "**/vite-assets/dist/**",
                "**/vite-trails/dist/**",
              ],
              message: VITE_APP_ASSETS_MESSAGE,
            },
            {
              group: [
                "@blazetrails/vite-plugin-trails",
                "**/vite-plugin-trails/lib/**",
                "**/vite-plugin-trails/dist/**",
              ],
              message: VITE_PLUGIN_TRAILS_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    files: ["vitest.config.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@blazetrails/vite-assets",
                "@blazetrails/vite-assets/*",
                "@blazetrails/vite-trails",
                "@blazetrails/vite-trails/*",
                "**/vite-assets/lib/**",
                "**/vite-trails/lib/**",
                "**/vite-assets/dist/**",
                "**/vite-trails/dist/**",
              ],
              message: VITE_APP_ASSETS_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "packages/vite-assets/**/*.{ts,tsx,mts,cts,js,mjs,cjs}",
      "packages/vite-trails/**/*.{ts,tsx,mts,cts,js,mjs,cjs}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@blazetrails/vite-plugin-trails",
                "**/vite-plugin-trails/lib/**",
                "**/vite-plugin-trails/dist/**",
              ],
              message: VITE_PLUGIN_TRAILS_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/activerecord-cli/lib/**/*.{ts,tsx,mts,cts,js,mjs,cjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@blazetrails/vite-assets",
                "@blazetrails/vite-assets/*",
                "@blazetrails/vite-trails",
                "@blazetrails/vite-trails/*",
                "**/vite-assets/lib/**",
                "**/vite-trails/lib/**",
                "**/vite-assets/dist/**",
                "**/vite-trails/dist/**",
              ],
              message: VITE_APP_ASSETS_MESSAGE,
            },
            {
              group: [
                "@blazetrails/vite-plugin-trails",
                "**/vite-plugin-trails/lib/**",
                "**/vite-plugin-trails/dist/**",
              ],
              message: VITE_PLUGIN_TRAILS_MESSAGE,
            },
            {
              group: [
                "@blazetrails/trails-tsc",
                "@blazetrails/trails-tsc/*",
                "@blazetrails/actionview",
                "@blazetrails/actionview/*",
                "@blazetrails/actionpack",
                "@blazetrails/actionpack/*",
                "@blazetrails/zeitwerk",
                "@blazetrails/zeitwerk/*",
                "@blazetrails/tse-compiler",
                "@blazetrails/tse-compiler/*",
              ],
              allowTypeImports: true,
              message:
                "activerecord-cli installs without the views stack (RFC 0264): load it with a dynamic import() where the tsconfig asks for it.",
            },
          ],
        },
      ],
    },
  },
  // docs/porting/modules.md, "Module mixins": an `interface X extends Included<typeof M> {}` merged
  // with its class is the typed form of `include(X, M)`; conduit is the example app that ships it
  // without per-line suppressions.
  {
    files: ["examples/conduit/app/{controllers,models}/**/*.ts"],
    rules: {
      "@typescript-eslint/no-empty-object-type": [
        "error",
        { allowInterfaces: "with-single-extends" },
      ],
    },
  },
  {
    files: [
      "examples/chat/**/*.{ts,tsx,mts,cts}",
      "examples/chatter/**/*.{ts,tsx,mts,cts}",
      "examples/electron-writebook/**/*.{ts,tsx,mts,cts}",
      "packages/actioncable/**/*.{ts,tsx,mts,cts}",
      "packages/actionmailbox/**/*.{ts,tsx,mts,cts}",
      "packages/actionmailer/**/*.{ts,tsx,mts,cts}",
      "packages/actionpack/**/*.{ts,tsx,mts,cts}",
      "packages/actiontext/**/*.{ts,tsx,mts,cts}",
      "packages/actionview/**/*.{ts,tsx,mts,cts}",
      "packages/activejob/**/*.{ts,tsx,mts,cts}",
      "packages/activemodel/**/*.{ts,tsx,mts,cts}",
      "packages/activerecord/**/*.{ts,tsx,mts,cts}",
      "packages/activestorage/**/*.{ts,tsx,mts,cts}",
      "packages/activesupport/**/*.{ts,tsx,mts,cts}",
      "packages/arel/**/*.{ts,tsx,mts,cts}",
      "packages/builder/**/*.{ts,tsx,mts,cts}",
      "packages/chronic/**/*.{ts,tsx,mts,cts}",
      "packages/crass/**/*.{ts,tsx,mts,cts}",
      "packages/date/**/*.{ts,tsx,mts,cts}",
      "packages/devise/**/*.{ts,tsx,mts,cts}",
      "packages/devise-i18n/**/*.{ts,tsx,mts,cts}",
      "packages/trails-i18n/**/*.{ts,tsx,mts,cts}",
      "packages/devise-invitable/**/*.{ts,tsx,mts,cts}",
      "packages/devise-passwordless/**/*.{ts,tsx,mts,cts}",
      "packages/devise-security/**/*.{ts,tsx,mts,cts}",
      "packages/devise-two-factor/**/*.{ts,tsx,mts,cts}",
      "packages/devise-webauthn/**/*.{ts,tsx,mts,cts}",
      "packages/aasm/**/*.{ts,tsx,mts,cts}",
      "packages/discard/**/*.{ts,tsx,mts,cts}",
      "packages/ember-cli-trails/**/*.{ts,tsx,mts,cts}",
      "packages/flipper/**/*.{ts,tsx,mts,cts}",
      "packages/fugit/**/*.{ts,tsx,mts,cts}",
      "packages/hashie/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-rails-csrf-protection/**/*.{ts,tsx,mts,cts}",
      "packages/paper-trail/**/*.{ts,tsx,mts,cts}",
      "packages/strong-migrations/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-openid/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-openid-connect/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-saml/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-auth0/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-gitlab/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-entra-id/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-google-oauth2/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-oauth2/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-facebook/**/*.{ts,tsx,mts,cts}",
      "packages/omniauth-github/**/*.{ts,tsx,mts,cts}",
      "packages/oauth2/**/*.{ts,tsx,mts,cts}",
      "packages/lograge/**/*.{ts,tsx,mts,cts}",
      "packages/letter-opener/**/*.{ts,tsx,mts,cts}",
      "packages/html-sanitizer/**/*.{ts,tsx,mts,cts}",
      "packages/i18n/**/*.{ts,tsx,mts,cts}",
      "packages/image-processing/**/*.{ts,tsx,mts,cts}",
      "packages/jbuilder/**/*.{ts,tsx,mts,cts}",
      "packages/jwt/**/*.{ts,tsx,mts,cts}",
      "packages/libxml/**/*.{ts,tsx,mts,cts}",
      "packages/listen/**/*.{ts,tsx,mts,cts}",
      "packages/mail/**/*.{ts,tsx,mts,cts}",
      "packages/mini-magick/**/*.{ts,tsx,mts,cts}",
      "packages/mysql2/**/*.{ts,tsx,mts,cts}",
      "packages/nokogiri/**/*.{ts,tsx,mts,cts}",
      "packages/pagy/**/*.{ts,tsx,mts,cts}",
      "packages/inertia/**/*.{ts,tsx,mts,cts}",
      "packages/kaminari/**/*.{ts,tsx,mts,cts}",
      "packages/pundit/**/*.{ts,tsx,mts,cts}",
      "packages/rotp/**/*.{ts,tsx,mts,cts}",
      "packages/state-machines/**/*.{ts,tsx,mts,cts}",
      "packages/state-machines-activemodel/**/*.{ts,tsx,mts,cts}",
      "packages/state-machines-activerecord/**/*.{ts,tsx,mts,cts}",
      "packages/state-machines-audit-trail/**/*.{ts,tsx,mts,cts}",
      "packages/state-machines-diagram/**/*.{ts,tsx,mts,cts}",
      "packages/state-machines-graphviz/**/*.{ts,tsx,mts,cts}",
      "packages/sanitize/**/*.{ts,tsx,mts,cts}",
      "packages/rack/**/*.{ts,tsx,mts,cts}",
      "packages/rack-attack/**/*.{ts,tsx,mts,cts}",
      "packages/rack-contrib/**/*.{ts,tsx,mts,cts}",
      "packages/rack-timeout/**/*.{ts,tsx,mts,cts}",
      "packages/rack-cache/**/*.{ts,tsx,mts,cts}",
      "packages/rack-test/**/*.{ts,tsx,mts,cts}",
      "packages/rackup/**/*.{ts,tsx,mts,cts}",
      "packages/rake/**/*.{ts,tsx,mts,cts}",
      "packages/redis/**/*.{ts,tsx,mts,cts}",
      "packages/redis-client/**/*.{ts,tsx,mts,cts}",
      "packages/ruby-compat/**/*.{ts,tsx,mts,cts}",
      "packages/solid-cable/**/*.{ts,tsx,mts,cts}",
      "packages/solid-cache/**/*.{ts,tsx,mts,cts}",
      "packages/solid-queue/**/*.{ts,tsx,mts,cts}",
      "packages/sqlite3/**/*.{ts,tsx,mts,cts}",
      "packages/tpm-key-attestation/**/*.{ts,tsx,mts,cts}",
      "packages/trailties/**/*.{ts,tsx,mts,cts}",
      "packages/tzinfo/**/*.{ts,tsx,mts,cts}",
      "packages/useragent/**/*.{ts,tsx,mts,cts}",
      "packages/vite-assets/**/*.{ts,tsx,mts,cts}",
      "packages/warden/**/*.{ts,tsx,mts,cts}",
      "packages/webauthn/**/*.{ts,tsx,mts,cts}",
      "packages/zeitwerk/**/*.{ts,tsx,mts,cts}",
      "examples/conduit/app/{controllers,models}/**/*.ts",
      "examples/devise-gallery/app/models/**/*.ts",
      "examples/twitter-clone/app/models/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-unsafe-declaration-merging": "off",
    },
  },

  // The project service looks for a `tsconfig.json`, and one program holds every type test.
  // A type test compiles and never runs, so it leaves no promise floating.
  {
    files: ["packages/*/dx-tests/**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: "eslint/tsconfig.dx-tests.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
      "blazetrails/no-floating-maybe-promise": "off",
    },
  },
);
