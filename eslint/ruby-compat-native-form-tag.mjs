/**
 * Every exported ruby-compat function carries `@nativeForm`: the native JS
 * form it may be replaced by (`` @nativeForm `xs.includes(x)` kinds=array ``)
 * or `@nativeForm none` (RFC 0194, `packages/ruby-compat/README.md`). The tags
 * generate `ruby-compat-native-required.json` and
 * `ruby-compat-native-candidates.json` (`pnpm parity:ruby-compat:native-forms`),
 * so a new helper is asked the question when it is written.
 *
 * `ruby-compat-native-form-untagged.json` holds the files not yet back-filled.
 * It is only-shrink: `ruby-compat-native-form-tag.test.mjs` reds a listed file
 * with no untagged export left.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const LIB = `${path.sep}packages${path.sep}ruby-compat${path.sep}lib${path.sep}`;

export const UNTAGGED_FILES = new Set(
  JSON.parse(
    readFileSync(new URL("./ruby-compat-native-form-untagged.json", import.meta.url), "utf8"),
  ),
);

function isFunctionBinding(decl, functions) {
  if (decl.type === "FunctionDeclaration" || decl.type === "TSDeclareFunction") return true;
  if (decl.type !== "VariableDeclaration" || decl.kind !== "const") return false;
  return decl.declarations.every(
    (d) =>
      d.init?.type === "ArrowFunctionExpression" ||
      d.init?.type === "FunctionExpression" ||
      (d.init?.type === "Identifier" && functions.has(d.init.name)),
  );
}

function names(decl) {
  return decl.type === "VariableDeclaration"
    ? decl.declarations.map((d) => d.id.name)
    : [decl.id.name];
}

function declarationOf(stmt) {
  return stmt.type === "ExportNamedDeclaration" ? stmt.declaration : stmt;
}

/** @type {import("eslint").Rule.RuleModule & { meta: { held?: boolean } }} */
const rule = {
  meta: {
    type: "problem",
    schema: [{ type: "object", properties: { held: { type: "boolean" } } }],
    messages: {
      missing:
        "Exported ruby-compat function `{{name}}` has no `@nativeForm` tag: name its native form, or `@nativeForm none`.",
    },
  },
  create(context) {
    const file = context.filename;
    const at = file.lastIndexOf(LIB);
    if (at === -1 || file.endsWith(".test.ts")) return {};
    const rel = file
      .slice(at + LIB.length)
      .split(path.sep)
      .join("/");
    if ((context.options[0]?.held ?? true) && UNTAGGED_FILES.has(rel)) return {};
    const sourceCode = context.sourceCode;
    return {
      Program(program) {
        const isTagged = (stmt) => {
          const doc = sourceCode
            .getCommentsBefore(stmt)
            .filter((c) => c.type === "Block" && c.value.startsWith("*"))
            .at(-1);
          return doc !== undefined && /(^|\s)@nativeForm\b/u.test(doc.value);
        };
        const functions = new Map();
        for (const stmt of program.body) {
          const decl = declarationOf(stmt);
          if (decl == null || !isFunctionBinding(decl, functions)) continue;
          for (const name of names(decl)) {
            functions.set(name, (functions.get(name) ?? false) || isTagged(stmt));
          }
        }
        const tagged = new Map();
        const mark = (name, node, has) => {
          const seen = tagged.get(name);
          tagged.set(name, { node: seen?.node ?? node, has: (seen?.has ?? false) || has });
        };
        for (const stmt of program.body) {
          if (stmt.type !== "ExportNamedDeclaration") continue;
          if (stmt.declaration == null) {
            if (stmt.source != null) continue;
            for (const spec of stmt.specifiers) {
              const local = spec.local.name;
              if (functions.has(local)) mark(spec.exported.name, spec, functions.get(local));
            }
            continue;
          }
          if (!isFunctionBinding(stmt.declaration, functions)) continue;
          for (const name of names(stmt.declaration)) mark(name, stmt, isTagged(stmt));
        }
        for (const [name, { node, has }] of tagged) {
          if (!has) context.report({ node, messageId: "missing", data: { name } });
        }
      },
    };
  },
};

export default rule;
