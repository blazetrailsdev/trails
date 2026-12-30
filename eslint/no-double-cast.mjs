/**
 * ESLint rule: no-double-cast
 *
 * Reports `x as unknown as T`: a cast through `unknown` that discards every
 * check the compiler had on `x`. Reports a cast to `never`, `never[]` or
 * `Record<K, never>` too, which is assignable to anything and so discards every
 * check of the place it is passed to; `x as never as T` counts once. Held at `warn` in the type-polish packages'
 * `lib/` (RFC 0242) and counted per file against `origin/main` by
 * `pnpm parity:lint:counts` (packages/parity/lib/eslint-count.ts), so a file's
 * count may only shrink.
 */

function isUnknownCast(node) {
  return (
    (node.type === "TSAsExpression" || node.type === "TSTypeAssertion") &&
    node.typeAnnotation.type === "TSUnknownKeyword"
  );
}

function isNever(type) {
  if (type === undefined) return false;
  if (type.type === "TSNeverKeyword") return true;
  if (type.type === "TSArrayType") return isNever(type.elementType);
  if (type.type === "TSTypeOperator") return isNever(type.typeAnnotation);
  if (type.type !== "TSTypeReference" || type.typeName.type !== "Identifier") return false;
  const args = type.typeArguments?.params ?? [];
  if (type.typeName.name === "Record") return isNever(args[1]);
  return ["Array", "ReadonlyArray"].includes(type.typeName.name) && isNever(args[0]);
}

export default {
  meta: {
    type: "problem",
    docs: { description: "Disallow `x as unknown as T` double casts and casts to `never`" },
    schema: [],
    messages: {
      doubleCast:
        "`as unknown as` discards the type of the cast value. Type it so one cast, or none, suffices.",
      neverCast:
        "A cast to `never` is assignable to anything, so the place it is passed to is not checked. Cast to the type that place takes, or type the value.",
    },
  },
  create(context) {
    function check(node) {
      if (isNever(node.typeAnnotation)) {
        context.report({ node, messageId: "neverCast" });
        return;
      }
      if (node.typeAnnotation.type === "TSUnknownKeyword") return;
      if (isUnknownCast(node.expression)) context.report({ node, messageId: "doubleCast" });
    }
    return { TSAsExpression: check, TSTypeAssertion: check };
  },
};
