/**
 * ESLint rule: no-colon-test-in-data-positions (RFC 0466)
 *
 * In a data position a string is always a Ruby String and a Ruby Symbol is
 * `Symbol.for("name")`, so the type decides and never the content (CLAUDE.md,
 * "Symbols vs strings"). A file listed in
 * `no-colon-test-in-data-positions.json` handles only data positions, and may
 * not ask whether a string leads with a colon: `isSymbol`, `symbolToS`,
 * `startsWith(":")` and a regular expression opening with `^:` are reported.
 *
 * The list is only-grow: a file joins it when its last colon test goes. A file
 * that still holds a code-only position is not listed. There is no exclude
 * file, and a listed file takes no `eslint-disable`.
 */
import { readFileSync } from "node:fs";

export const DATA_POSITION_FILES = JSON.parse(
  readFileSync(new URL("./no-colon-test-in-data-positions.json", import.meta.url), "utf8"),
);

const COLON_HELPERS = new Set(["isSymbol", "symbolToS"]);

const isRubyCompat = (source) =>
  source === "@blazetrails/ruby-compat" ||
  source.startsWith("@blazetrails/ruby-compat/") ||
  /^\.{1,2}\/(?:.*\/)?symbol\.js$/.test(source);

const opensWithColon = (pattern) => /^\^\(*(?:\?[:=!])?:/.test(pattern);

const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Forbid testing a string for a leading colon in a data-position file.",
    },
    schema: [],
    messages: {
      colonTest:
        '`{{form}}` reads a colon-led string as a Symbol, but this file handles data. A Symbol here is a JS symbol: test `typeof x === "symbol"` and read `x.description` (RFC 0466).',
    },
  },
  create(context) {
    const report = (node, form) => context.report({ node, messageId: "colonTest", data: { form } });
    return {
      ImportDeclaration(node) {
        if (!isRubyCompat(node.source.value)) return;
        for (const spec of node.specifiers) {
          if (spec.type !== "ImportSpecifier") continue;
          const imported =
            spec.imported.type === "Identifier" ? spec.imported.name : spec.imported.value;
          if (COLON_HELPERS.has(imported)) report(spec, imported);
        }
      },
      CallExpression(node) {
        const { callee, arguments: args } = node;
        if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          callee.property.name === "startsWith" &&
          args[0]?.type === "Literal" &&
          args[0].value === ":"
        ) {
          report(node, 'startsWith(":")');
        }
      },
      Literal(node) {
        if (node.regex !== undefined && opensWithColon(node.regex.pattern)) {
          report(node, node.raw);
        }
      },
    };
  },
};

export default rule;
