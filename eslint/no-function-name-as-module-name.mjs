/**
 * ESLint rule: no-function-name-as-module-name
 *
 * Ruby's `Module#name` is the constant path (`"ActiveStorage::Current"`). JS
 * `Function.name` is the short identifier (`"Current"`), so a ported
 * `name.to_sym` read as `this.name` makes two classes with the same short
 * name collide: `CurrentAttributes.current_instances_key`
 * (`vendor/rails/v8.1.4.1/activesupport/lib/active_support/current_attributes.rb:173-175`)
 * did, until trails#10792 read it through `rbModName`. The call gate credits
 * the `.name` read as Ruby's `name`, so only a type-aware check sees it.
 *
 * Reports a `.name` read that resolves to the TypeScript lib's `Function.name`:
 * on a class (`typeof X`), an `AnyClass`-style `new (...) => T`, `this` in a
 * static member, or `x.constructor`. A type declaring its own `name` is not
 * reported: Minitest's spec classes override `name`
 * (`vendor/minitest/v6.0.6/lib/minitest/spec.rb:267-269`), which is not
 * `Module#name`. Write `rbModName(klass)` from `@blazetrails/ruby-compat`.
 * Runs in the packages listed in `no-function-name-as-module-name.json`
 * (only-grow).
 */

const rule = {
  meta: {
    type: "problem",
    docs: {
      requiresTypeChecking: true,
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
        const tsNode = services.esTreeNodeToTSNodeMap.get(node);
        if (tsNode === undefined) return;
        const decls = checker.getSymbolAtLocation(tsNode.name ?? tsNode)?.declarations ?? [];
        if (decls.length === 0) return;
        if (!decls.every((d) => services.program.isSourceFileDefaultLibrary(d.getSourceFile()))) {
          return;
        }
        const receiver =
          node.object.type === "ChainExpression" ? node.object.expression : node.object;
        const isConstructorRead =
          receiver.type === "MemberExpression" &&
          !receiver.computed &&
          receiver.property.type === "Identifier" &&
          receiver.property.name === "constructor";
        if (!isConstructorRead) {
          const objNode = services.esTreeNodeToTSNodeMap.get(node.object);
          const type = checker.getNonNullableType(checker.getTypeAtLocation(objNode));
          const parts = type.isUnion() ? type.types : [type];
          if (!parts.every((part) => part.getConstructSignatures().length > 0)) return;
        }
        context.report({ node, messageId: "functionName" });
      },
    };
  },
};

export default rule;
