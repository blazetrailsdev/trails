/**
 * Wraps the upstream `no-unnecessary-type-assertion` rule and drops its
 * report, and so its autofix, on a cast that is a parameter or destructuring
 * default (`{ fallback = null as unknown }`). The default's type is the
 * binding's declared type there, so the cast widens a signature and removing
 * it narrows one.
 */
const wrapped = new WeakSet();

const CASTS = new Set(["TSAsExpression", "TSTypeAssertion"]);

function isDefaultValue(node) {
  return (
    CASTS.has(node?.type) && node.parent?.type === "AssignmentPattern" && node.parent.right === node
  );
}

export function keepWideningDefaultCasts(rule) {
  if (wrapped.has(rule)) return rule;
  const wrappedRule = {
    ...rule,
    create(context) {
      return rule.create(
        Object.create(context, {
          report: {
            value(descriptor) {
              if (!isDefaultValue(descriptor.node)) context.report(descriptor);
            },
          },
        }),
      );
    },
  };
  wrapped.add(wrappedRule);
  return wrappedRule;
}
