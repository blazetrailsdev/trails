/**
 * ESLint rule: no-function-name-as-module-name
 *
 * Ruby's `Module#name` is the constant path (`"ActiveStorage::Current"`). JS
 * `Function.name` is the short identifier (`"Current"`), so a ported
 * `name.to_sym` read as `this.name` makes two classes with the same short
 * name collide: `CurrentAttributes.current_instances_key`
 * (`vendor/rails/v8.0.5.2/activesupport/lib/active_support/current_attributes.rb:174-176`)
 * did, until trails#10792 read it through `rbModName`. The call gate credits
 * the `.name` read as Ruby's `name`, so only a type-aware check sees it.
 *
 * Reports a `.name` read whose receiver's type has a construct signature: a
 * class (`typeof X`), an `AnyClass`-style `new (...) => T`, or `this` in a
 * static member, and `x.constructor.name`, which TypeScript types as
 * `Function` but which is always the receiver's class. Write `rbModName(klass)` from `@blazetrails/ruby-compat`.
 * Runs in the packages listed in `no-function-name-as-module-name.json`
 * (only-grow).
 */

const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow reading a class's JS `.name` where Ruby reads `Module#name`.",
    },
    schema: [],
    messages: {
      functionName:
        "`.name` on a class is JS `Function.name`, the short name; Ruby's `Module#name` is the constant path. Use `rbModName(…)`.",
    },
  },
  create(context) {
    const services = context.sourceCode?.parserServices ?? context.parserServices;
    if (!services?.program || !services.esTreeNodeToTSNodeMap) return {};
    const checker = services.program.getTypeChecker();
    return {
      MemberExpression(node) {
        if (node.computed || node.property.type !== "Identifier") return;
        if (node.property.name !== "name") return;
        if (node.parent.type === "AssignmentExpression" && node.parent.left === node) return;
        const receiver =
          node.object.type === "ChainExpression" ? node.object.expression : node.object;
        if (
          receiver.type === "MemberExpression" &&
          !receiver.computed &&
          receiver.property.type === "Identifier" &&
          receiver.property.name === "constructor"
        ) {
          context.report({ node, messageId: "functionName" });
          return;
        }
        const tsNode = services.esTreeNodeToTSNodeMap.get(node.object);
        if (tsNode === undefined) return;
        const type = checker.getNonNullableType(checker.getTypeAtLocation(tsNode));
        const parts = type.isUnion() ? type.types : [type];
        if (!parts.every((part) => part.getConstructSignatures().length > 0)) return;
        context.report({ node, messageId: "functionName" });
      },
    };
  },
};

export default rule;
