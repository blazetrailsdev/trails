import { readFileSync } from "node:fs";

const BARE = "@blazetrails/ruby-compat";

export const ENROLLED = JSON.parse(
  readFileSync(new URL("./no-bare-ruby-compat-import.json", import.meta.url), "utf8"),
);

/** The enrolled package whose `lib` holds `filename`, or null. */
export function enrolledPackage(filename, enrolled = ENROLLED) {
  const match = /(?:^|\/)packages\/([^/]+)\/lib\//.exec(filename.replace(/\\/g, "/"));
  return match !== null && enrolled.includes(match[1]) ? match[1] : null;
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
 * zero, and nowhere else. There is no exclude file.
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
        "packages/{{pkg}}/lib is enrolled off the '@blazetrails/ruby-compat' barrel (RFC 0267): " +
        "import the defining subpath ('@blazetrails/ruby-compat/<module>'), or use `import type`.",
    },
  },

  create(context) {
    const pkg = enrolledPackage(context.filename, context.options[0] ?? ENROLLED);
    if (pkg === null) return {};
    const check = (node) => {
      if (node.source?.value !== BARE || isErased(node)) return;
      context.report({ node: node.source, messageId: "bare", data: { pkg } });
    };
    return {
      TSImportEqualsDeclaration(node) {
        const source = node.moduleReference.expression;
        if (node.moduleReference.type !== "TSExternalModuleReference") return;
        if (source.value !== BARE || node.importKind === "type") return;
        context.report({ node: source, messageId: "bare", data: { pkg } });
      },
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};
