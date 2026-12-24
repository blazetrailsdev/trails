import { RuleTester } from "eslint";
import * as path from "path";
import { fileURLToPath } from "url";
import rule from "./unbacked-internal-needs-receipt.mjs";
import { setManifestForTests } from "./rails-private-jsdoc.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

const FIXTURE = {
  files: {
    // base.ts also lists computeType — the manifest builder adds it via
    // include-graph resolution (Rails Base extends Inheritance::ClassMethods
    // through the Concern `included` hook). Both rules just do a file-scoped
    // lookup.
    "packages/activerecord/lib/inheritance.ts": ["computeType"],
    "packages/activerecord/lib/base.ts": ["computeType"],
    "packages/activemodel/lib/attributes.ts": [],
    "packages/activerecord/lib/associations/preloader/association.ts": [],
  },
  // `attribute` folds out of the file-wide union: private on the instance half
  // (activemodel/lib/active_model/attributes.rb:161), public on
  // `Attributes::ClassMethods` (attributes.rb:59).
  instanceFiles: {
    "packages/activemodel/lib/attributes.ts": ["attribute"],
    "packages/activerecord/lib/associations/preloader/association.ts": [],
  },
  // `loadRecords` folds out of both file-wide unions: private on the nested
  // `LoaderRecords` (activerecord/lib/active_record/associations/preloader/
  // association.rb:91), public on `Association` (:197).
  entityInstanceFiles: {
    "packages/activerecord/lib/associations/preloader/association.ts": {
      LoaderRecords: ["loadRecords", "loaderQuery"],
    },
  },
  ledgered: { "packages/activerecord/lib/base.ts": ["lookupCastType"] },
};
setManifestForTests(FIXTURE);
const inheritanceFile = path.join(REPO_ROOT, "packages/activerecord/lib/inheritance.ts");
const baseFile = path.join(REPO_ROOT, "packages/activerecord/lib/base.ts");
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

tester.run("unbacked-internal-needs-receipt", rule, {
  valid: [
    {
      filename: baseFile,
      code: `/** @internal */\nexport function lookupCastType() {}\n`,
    },
    // The Rails counterpart IS private: `@internal` alone is the right tag.
    {
      filename: inheritanceFile,
      code: `/** @internal */\nexport function computeType() {}\n`,
    },
    // Backed by `instanceFiles` alone: the `@internal` the forward rule
    // requires on the instance reader needs no receipt.
    {
      filename: attributesFile,
      code: `class Attributes {\n  /** @internal */\n  attribute() {}\n}\n`,
    },
    // Backed by the nested entity's own fold alone: no receipt needed, and
    // claiming one would be a false claim — `load_records` DOES have a Rails
    // counterpart, private on the entity that owns the TS declaration.
    {
      filename: preloaderAssociationFile,
      code: `class LoaderRecords {\n  /** @internal */\n  loadRecords() {}\n}\n`,
    },
    // Unbacked, but carries the receipt.
    {
      filename: inheritanceFile,
      code: `/**\n * @internal\n * @noRailsEquivalent PERMANENT — a language fact.\n */\nexport function seam() {}\n`,
    },
    // A file-level receipt in a DETACHED block — one a blank line separates from
    // what follows — covers every name in an import-less file. TypeScript binds
    // such a block to no declaration, so reading it as file-level widens no
    // declaration's doc block (RFC 0121).
    {
      filename: inheritanceFile,
      code: `/**\n * @noRailsEquivalent PERMANENT — no Rails file maps onto this one.\n */\n\n/** @internal */\nexport function seam() {}\n`,
    },
    // A file-level receipt above the imports covers every name in the file.
    {
      filename: inheritanceFile,
      code: `/**\n * @noRailsEquivalent PERMANENT — no Rails file maps onto this one.\n */\nimport { x } from "./x.js";\n\n/** @internal */\nexport function seam() {}\n`,
    },
    // `_`-prefixed names are dropped from the measured surface by name alone.
    {
      filename: inheritanceFile,
      code: `/** @internal */\nexport function _seam() {}\n`,
    },
    // A non-exported file-local helper is internal from its lack of an export.
    {
      filename: inheritanceFile,
      code: `/** @internal */\nfunction seam() {}\nseam();\n`,
    },
    // Interface members are exempt by kind in parity:api:extra.
    {
      filename: inheritanceFile,
      code: `export interface Host {\n  /** @internal */\n  seam(): void;\n}\n`,
    },
    // The class member's name IS in the manifest for this file.
    {
      filename: baseFile,
      code: `class Base {\n  /** @internal */\n  static computeType() {}\n}\n`,
    },
  ],
  invalid: [
    // Exported function, `@internal`, absent from the manifest.
    {
      filename: inheritanceFile,
      code: `/** @internal */\nexport function seam() {}\n`,
      errors: [{ messageId: "unbackedInternal" }],
    },
    // Same, in a file the manifest does not cover at all.
    {
      filename: path.join(REPO_ROOT, "packages/trailties/lib/engine.ts"),
      code: `/** @internal */\nexport function seam() {}\n`,
      errors: [{ messageId: "unbackedInternal" }],
    },
    // Public class method.
    {
      filename: baseFile,
      code: `class Base {\n  /** @internal */\n  static seam() {}\n}\n`,
      errors: [{ messageId: "unbackedInternal" }],
    },
    // A DETACHED header WITHOUT a receipt covers nothing — the declaration below
    // it is still unbacked. (With a receipt it IS the file-level form; see the
    // valid case above.)
    {
      filename: inheritanceFile,
      code: `/**\n * A file header, and nothing more.\n */\n\n/** @internal */\nexport function seam() {}\n`,
      errors: [{ messageId: "unbackedInternal" }],
    },
  ],
});

// `prelint` builds the manifest with `--allow-missing`, and with no Ruby on the
// standalone Lint job that WRITES `{"files":{}}` rather than skipping — the
// builder says outright that the rules reading it "will report nothing" for
// that run. Both spellings of "no data" must leave this rule inert: its
// polarity otherwise turns them into "every `@internal` is unbacked", which is
// how it reported 4 false positives on names that ARE Rails-private.
//
// The `{ files: {} }` case is the one that matters — an earlier fix keyed
// presence off the file EXISTING, which passed the `null` case here while CI
// still failed on the empty file the builder actually writes.
for (const [label, manifest] of [
  ["empty manifest — what --allow-missing writes", { files: {} }],
  ["manifest absent", null],
]) {
  tester.run(`unbacked-internal-needs-receipt (${label})`, rule, {
    valid: [
      {
        filename: inheritanceFile,
        code: `/** @internal */\nexport function seam() {}\n`,
        // Scoped to this case: the manifest cache is module-global, and
        // RuleTester runs every case after the module body, so setting it at
        // import time would silently apply to the suite above too.
        before: () => setManifestForTests(manifest),
        after: () => setManifestForTests(FIXTURE),
      },
    ],
    invalid: [],
  });
}

// A build from a scoped extraction holds one package's private methods, so an
// `@internal` anywhere else is not known to be unbacked.
const SCOPED = {
  files: { "packages/activemodel/lib/attributes.ts": [] },
  scope: "packages/activemodel/lib",
};
tester.run("unbacked-internal-needs-receipt (scoped manifest)", rule, {
  valid: [
    {
      filename: baseFile,
      code: `/** @internal */\nexport function computeType() {}\n`,
      before: () => setManifestForTests(SCOPED),
      after: () => setManifestForTests(FIXTURE),
    },
  ],
  invalid: [
    {
      filename: attributesFile,
      code: `/** @internal */\nexport function seam() {}\n`,
      errors: [{ messageId: "unbackedInternal" }],
      before: () => setManifestForTests(SCOPED),
      after: () => setManifestForTests(FIXTURE),
    },
  ],
});

console.log("unbacked-internal-needs-receipt: ok");
