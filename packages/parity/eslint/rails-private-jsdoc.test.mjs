import { RuleTester } from "eslint";
import * as path from "path";
import { fileURLToPath } from "url";
import rule from "./rails-private-jsdoc.mjs";
import { setManifestForTests } from "./rails-private-jsdoc.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

const FIXTURE = {
  files: {
    // base.ts also lists computeType — the manifest builder adds it via
    // include-graph resolution (Rails Base extends Inheritance::ClassMethods
    // through the Concern `included` hook). Both rules just do a file-scoped
    // lookup.
    "packages/activerecord/lib/inheritance.ts": ["computeType", "tagString"],
    "packages/activerecord/lib/base.ts": ["computeType"],
    // Rails' `Rack::Lock` declares a private `unlock` (rack/lib/rack/lock.rb);
    // lock.ts also hosts a local `Mutex` protocol whose `unlock` mirrors the
    // PUBLIC stdlib `Mutex#unlock`.
    "packages/rack/lib/lock.ts": ["unlock"],
    // `attribute` folds out of the file-wide union: private on the instance
    // half (activemodel/lib/active_model/attributes.rb:161), public on
    // `Attributes::ClassMethods` (attributes.rb:59).
    "packages/activemodel/lib/attributes.ts": [],
    // `loadRecords` folds out of both file-wide unions: private on the nested
    // `LoaderRecords` (activerecord/lib/active_record/associations/preloader/
    // association.rb:91), public on `Association` (:197).
    "packages/activerecord/lib/associations/preloader/association.ts": [],
  },
  ledgered: { "packages/activerecord/lib/inheritance.ts": ["tagString"] },
  entities: {
    "packages/rack/lib/lock.ts": ["Lock", "Rack"],
    "packages/activerecord/lib/associations/preloader/association.ts": [
      "ActiveRecord",
      "Associations",
      "Association",
      "LoaderRecords",
      "Preloader",
    ],
    "packages/activemodel/lib/attributes.ts": ["ActiveModel", "Attributes", "ClassMethods"],
  },
  instanceFiles: {
    "packages/activemodel/lib/attributes.ts": ["attribute"],
    "packages/activerecord/lib/associations/preloader/association.ts": [],
  },
  entityInstanceFiles: {
    "packages/activerecord/lib/associations/preloader/association.ts": {
      LoaderRecords: ["loadRecords", "loaderQuery"],
    },
  },
  ivarFiles: {
    "packages/activerecord/lib/core.ts": ["_newRecord"],
  },
};
setManifestForTests(FIXTURE);
const inheritanceFile = path.join(REPO_ROOT, "packages/activerecord/lib/inheritance.ts");
const baseFile = path.join(REPO_ROOT, "packages/activerecord/lib/base.ts");
const coreFile = path.join(REPO_ROOT, "packages/activerecord/lib/core.ts");
const lockFile = path.join(REPO_ROOT, "packages/rack/lib/lock.ts");
const attributesFile = path.join(REPO_ROOT, "packages/activemodel/lib/attributes.ts");
const preloaderAssociationFile = path.join(
  REPO_ROOT,
  "packages/activerecord/lib/associations/preloader/association.ts",
);

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    parser: (await import("typescript-eslint")).parser,
  },
});

tester.run("rails-private-jsdoc", rule, {
  valid: [
    // `tagString` turned private at a bump whose pair is still ledgered.
    {
      filename: path.join(REPO_ROOT, "packages/activerecord/lib/inheritance.ts"),
      code: `export function tagString() {}\n`,
    },
    // Already tagged.
    {
      filename: inheritanceFile,
      code: `/** @internal */\nexport function computeType() {}\n`,
    },
    // Name not in manifest.
    {
      filename: inheritanceFile,
      code: `export function notARailsName() {}\n`,
    },
    // Already tagged inside multi-line JSDoc.
    {
      filename: inheritanceFile,
      code: `/**\n * Doc.\n * @internal\n */\nexport function computeType() {}\n`,
    },
    // A class Rails does not have: `entities` lists only `Lock` for this file,
    // so `DefaultMutex#unlock` is not gated by `Rack::Lock`'s private `unlock`.
    {
      filename: lockFile,
      code: `class DefaultMutex {\n  unlock() {}\n}\n`,
    },
    // Same for a local protocol interface's method signature.
    {
      filename: lockFile,
      code: `interface Mutex {\n  unlock(): void;\n}\n`,
    },
    // The class-method half of the Concern: `attribute` is PUBLIC on
    // `Attributes::ClassMethods`, so `instanceFiles` must not gate it.
    {
      filename: attributesFile,
      code: `class Attributes {\n  static attribute() {}\n}\n`,
    },
    {
      filename: attributesFile,
      code: `export function attribute() {}\n`,
    },
    // The sibling entity that PUBLISHES the name is not gated by the nested
    // entity's private one.
    {
      filename: preloaderAssociationFile,
      code: `class Association {\n  loadRecords() {}\n}\n`,
    },
    {
      filename: coreFile,
      code: `class Core {\n  private _newRecord = true;\n  /** @internal */\n  declare _x: number;\n}\n`,
    },
    {
      filename: coreFile,
      code: `interface CoreHost {\n  newRecord: boolean;\n}\n`,
    },
    // Class method that's already tagged.
    {
      filename: baseFile,
      code: `class Base {\n  /** @internal */\n  static computeType() {}\n}\n`,
    },
  ],
  invalid: [
    // A public ivar mirror, on the class and on its host interface.
    {
      filename: coreFile,
      code: `class Core {\n  _newRecord = true;\n}\n`,
      errors: [{ messageId: "ivarInternal" }],
      output: `class Core {\n  /** @internal */\n  _newRecord = true;\n}\n`,
    },
    {
      filename: coreFile,
      code: `interface CoreHost {\n  _newRecord: boolean;\n}\n`,
      errors: [{ messageId: "ivarInternal" }],
      output: `interface CoreHost {\n  /** @internal */\n  _newRecord: boolean;\n}\n`,
    },
    // The instance half IS private, and only `instanceFiles` records it.
    {
      filename: attributesFile,
      code: `class Attributes {\n  attribute() {}\n}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `class Attributes {\n  /** @internal */\n  attribute() {}\n}\n`,
    },
    // The nested entity's own fold is the only place its privacy survives.
    {
      filename: preloaderAssociationFile,
      code: `class LoaderRecords {\n  loadRecords() {}\n}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `class LoaderRecords {\n  /** @internal */\n  loadRecords() {}\n}\n`,
    },
    // The entity Rails DOES have in that file is still gated.
    {
      filename: lockFile,
      code: `class Lock {\n  unlock() {}\n}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `class Lock {\n  /** @internal */\n  unlock() {}\n}\n`,
    },
    // File-scoped match: function with no JSDoc.
    {
      filename: inheritanceFile,
      code: `export function computeType() {}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `/** @internal */\nexport function computeType() {}\n`,
    },
    // File-scoped match: function with existing JSDoc — append @internal.
    {
      filename: inheritanceFile,
      code: `/**\n * Does a thing.\n */\nexport function computeType() {}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `/**\n * Does a thing.\n *\n * @internal\n */\nexport function computeType() {}\n`,
    },
    // Package-global match: static method on a class in base.ts (whose
    // host file isn't the Ruby source of `compute_type`).
    {
      filename: baseFile,
      code: `class Base {\n  static computeType() {}\n}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `class Base {\n  /** @internal */\n  static computeType() {}\n}\n`,
    },
    // Single-line JSDoc must be expanded into a multi-line block, not
    // mangled into `/** Foo *\n * @internal\n */`.
    {
      filename: inheritanceFile,
      code: `/** Resolve a name. */\nexport function computeType() {}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `/**\n * Resolve a name.\n *\n * @internal\n */\nexport function computeType() {}\n`,
    },
    // A non-adjacent file header must NOT be treated as the node's
    // JSDoc — autofix should add a fresh `/** @internal */` instead of
    // splicing into the header.
    {
      filename: inheritanceFile,
      code: `/** File header. */\n\nexport function computeType() {}\n`,
      errors: [{ messageId: "missingInternal" }],
      output: `/** File header. */\n\n/** @internal */\nexport function computeType() {}\n`,
    },
  ],
});

console.log("rails-private-jsdoc: ok");
