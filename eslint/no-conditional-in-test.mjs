const TEST_FNS = new Set(["it", "test"]);

function calleeRoot(callee) {
  let node = callee;
  while (node) {
    if (node.type === "Identifier") return node.name;
    if (node.type === "MemberExpression") node = node.object;
    else if (node.type === "CallExpression") node = node.callee;
    else return null;
  }
  return null;
}

function isAdapterTypeRef(node) {
  return node.type === "Identifier" && node.name === "adapterType";
}

function isStringLiteral(node) {
  return node.type === "Literal" && typeof node.value === "string";
}

function isPlatformCondition(node) {
  return (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.object.type === "Identifier" &&
    node.object.name === "File" &&
    node.property.name === "ALT_SEPARATOR"
  );
}

function isAdapterCondition(node, predicates, versionReaders) {
  switch (node.type) {
    // Rails' `mariadb?` is the same adapter-flavour branch as `current_adapter?`
    // (activerecord/test/cases/adapters/mysql2/check_constraint_quoting_test.rb:28).
    case "Identifier":
      return node.name === "isMariaDb";
    case "CallExpression":
      return isCallTo(node, predicates);
    case "BinaryExpression":
      if (isCallTo(node.left, versionReaders) && typeof node.right.value === "number") return true;
      return (
        ["===", "!==", "==", "!="].includes(node.operator) &&
        ((isAdapterTypeRef(node.left) && isStringLiteral(node.right)) ||
          (isStringLiteral(node.left) && isAdapterTypeRef(node.right)))
      );
    case "LogicalExpression":
      return (
        isAdapterCondition(node.left, predicates, versionReaders) &&
        isAdapterCondition(node.right, predicates, versionReaders)
      );
    case "UnaryExpression":
      return node.operator === "!" && isAdapterCondition(node.argument, predicates, versionReaders);
    default:
      return false;
  }
}

const ADAPTER_PREDICATES = ["currentAdapter", "inMemoryDb"];

function isCallTo(node, names) {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    names.includes(node.callee.name)
  );
}

export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "disallow conditionals in tests, except a branch on the adapter or its version, or a File::ALT_SEPARATOR branch",
    },
    messages: { noConditionalInTest: "Remove conditional tests" },
    schema: [
      {
        type: "object",
        properties: {
          // The predicates the package's own test helper answers for the server under test.
          adapterPredicates: { type: "array", items: { type: "string" } },
          // Its server-version readers, allowed only against a number literal.
          versionReaders: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { adapterPredicates = [], versionReaders = [] } = context.options[0] ?? {};
    const predicates = [...ADAPTER_PREDICATES, ...adapterPredicates];
    return {
      IfStatement(node) {
        const call = node.parent?.parent?.parent;
        if (call?.type !== "CallExpression" || !TEST_FNS.has(calleeRoot(call.callee))) return;
        if (
          isAdapterCondition(node.test, predicates, versionReaders) ||
          isPlatformCondition(node.test)
        )
          return;
        context.report({ messageId: "noConditionalInTest", node });
      },
    };
  },
};
