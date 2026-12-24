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

function isAdapterCondition(node) {
  switch (node.type) {
    // Rails' `mariadb?` is the same adapter-flavour branch as `current_adapter?`
    // (activerecord/test/cases/adapters/mysql2/check_constraint_quoting_test.rb:28).
    case "Identifier":
      return node.name === "isMariaDb";
    case "CallExpression":
      return isCallTo(node, ADAPTER_PREDICATES);
    case "BinaryExpression":
      if (isCallTo(node.left, VERSION_READERS) && typeof node.right.value === "number") return true;
      return (
        ["===", "!==", "==", "!="].includes(node.operator) &&
        ((isAdapterTypeRef(node.left) && isStringLiteral(node.right)) ||
          (isStringLiteral(node.left) && isAdapterTypeRef(node.right)))
      );
    case "LogicalExpression":
      return isAdapterCondition(node.left) && isAdapterCondition(node.right);
    case "UnaryExpression":
      return node.operator === "!" && isAdapterCondition(node.argument);
    default:
      return false;
  }
}

// The predicates strong_migrations' own test helper answers for the server the
// tests run on (vendor/strong-migrations/v3.0.0/test/support/helpers.rb).
const ADAPTER_PREDICATES = new Set([
  "currentAdapter",
  "inMemoryDb",
  "isPostgresql",
  "isMysql",
  "isMariadb",
  "isTransactionTimeout",
  "isEnforcedOption",
]);
const VERSION_READERS = new Set(["arVersion", "postgresqlVersion"]);

function isCallTo(node, names) {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    names.has(node.callee.name)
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
    schema: [],
  },
  create(context) {
    return {
      IfStatement(node) {
        const call = node.parent?.parent?.parent;
        if (call?.type !== "CallExpression" || !TEST_FNS.has(calleeRoot(call.callee))) return;
        if (isAdapterCondition(node.test) || isPlatformCondition(node.test)) return;
        context.report({ messageId: "noConditionalInTest", node });
      },
    };
  },
};
