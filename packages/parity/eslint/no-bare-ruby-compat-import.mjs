import { existsSync, readFileSync } from "node:fs";
import { manifestPath, relFromRoot } from "./manifest-dir.mjs";

const BARE = "@blazetrails/ruby-compat";

const lists = new Map();

/** The packages the config that lints `filename` enrolls; none without a list. */
export function enrolledPackages(filename) {
  const file = manifestPath("no-bare-ruby-compat-import.json", filename);
  if (!lists.has(file))
    lists.set(file, existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : []);
  return lists.get(file);
}

/** The enrolled `lib` that holds `filename`, or null: `packages/<dir>/lib`, or the root's for `"."`. */
export function enrolledLib(filename, enrolled) {
  const match = /(?:^|\/)packages\/([^/]+)\/lib\//.exec(filename.replace(/\\/g, "/"));
  if (match !== null) return enrolled.includes(match[1]) ? `packages/${match[1]}/lib` : null;
  return enrolled.includes(".") && relFromRoot(filename).startsWith("lib/") ? "lib" : null;
}

function isErased(node) {
  if (node.importKind === "type" || node.exportKind === "type") return true;
  const specifiers = node.specifiers ?? [];
  return (
    specifiers.length > 0 &&
    specifiers.every((s) => s.importKind === "type" || s.exportKind === "type")
  );
}

/**
 * ESLint rule: no-bare-ruby-compat-import (RFC 0267)
 *
 * A run-time import of the bare `@blazetrails/ruby-compat` specifier in
 * `packages/<pkg>/lib` evaluates the whole barrel; a subpath
 * (`@blazetrails/ruby-compat/object`) evaluates one module. `import x = require()`
 * is reported with the rest. `import type`, an
 * import whose every specifier is `type`, and a `declare module` augmentation
 * are erased and are not reported.
 *
 * The enrolled packages are `no-bare-ruby-compat-import.json`, only-grow: a
 * barrel-migration story adds its packages there in the PR that takes them to
 * zero, and nowhere else. There is no exclude file. A repository that is one gem
 * keeps the list in its own `eslintManifestDir` and enrolls its root `lib/` as `"."`.
 *
 * @type {import("eslint").Rule.RuleModule}
 */
export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "An enrolled package's lib imports @blazetrails/ruby-compat by subpath, never the barrel.",
    },
    schema: [{ type: "array", items: { type: "string" } }],
    messages: {
      bare:
        "{{lib}} is enrolled off the '@blazetrails/ruby-compat' barrel (RFC 0267): " +
        "import the defining subpath ('@blazetrails/ruby-compat/<module>'), or use `import type`.",
    },
  },

  create(context) {
    const enrolled = context.options[0] ?? enrolledPackages(context.filename);
    const lib = enrolledLib(context.filename, enrolled);
    if (lib === null) return {};
    const check = (node) => {
      if (node.source?.value !== BARE || isErased(node)) return;
      context.report({ node: node.source, messageId: "bare", data: { lib } });
    };
    return {
      TSImportEqualsDeclaration(node) {
        const source = node.moduleReference.expression;
        if (node.moduleReference.type !== "TSExternalModuleReference") return;
        if (source.value !== BARE || node.importKind === "type") return;
        context.report({ node: source, messageId: "bare", data: { lib } });
      },
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};
