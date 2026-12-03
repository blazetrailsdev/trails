/**
 * ESLint rule: no-super-over-seated-member
 *
 * `include()` copies a plain-module member onto the class and seats the
 * method it displaces beneath it (`seatDisplaced`,
 * `packages/ruby-compat/lib/include.ts`), so nothing in the JS prototype
 * chain above the class holds the module's member. Ruby's `super` from an
 * override of that member (`def password=(v); ...; super; end`,
 * `vendor/rails/v8.0.5.2/activemodel/test/models/user.rb:19-23`) is
 * `rbCallSuper(this, <own member>, ...args)`. A JS `super.password = v`
 * finds no setter and writes an own data property, silently; a
 * `super.authenticate(v)` is a `TypeError` far from the cause.
 *
 * Flags `super.<name>` inside a class whose static block seats `<name>`
 * through `hasSecurePassword.call(this, "<attr>")` (every member
 * `InstanceMethodsOnActivation` defines,
 * `vendor/rails/v8.0.5.2/activemodel/lib/active_model/secure_password.rb:186-219`)
 * or `include(this, X)` with `X` an object literal, inline or a `const` in
 * the same file.
 */

function camelize(attr) {
  return attr
    .split("_")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");
}

function securePasswordNames(attr) {
  const names = [
    attr,
    `${attr}Confirmation`,
    `${attr}Challenge`,
    `${attr}Salt`,
    `${attr}ResetToken`,
    `authenticate${camelize(attr)}`,
  ];
  if (attr === "password") names.push("authenticate");
  return names;
}

function objectKeys(node) {
  const keys = [];
  for (const p of node.properties) {
    if (p.type !== "Property" || p.computed) continue;
    if (p.key.type === "Identifier") keys.push(p.key.name);
    else if (p.key.type === "Literal" && typeof p.key.value === "string") keys.push(p.key.value);
  }
  return keys;
}

function isThis(node) {
  return node?.type === "ThisExpression";
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Reach a member include() seated beneath a class through rbCallSuper, not JS super",
    },
    messages: {
      seated:
        '`super.{{name}}` finds nothing: `{{name}}` is seated by {{by}} and is reached with `rbCallSuper(this, <own {{name}}>, ...args)` (CLAUDE.md, "A module included by an open set of classes binds `super` at include time").',
    },
    schema: [],
  },
  create(context) {
    const objectConsts = new Map();
    const classes = [];

    function seatedBy(call) {
      const { callee, arguments: args } = call;
      if (
        callee.type === "MemberExpression" &&
        !callee.computed &&
        callee.object.type === "Identifier" &&
        callee.object.name === "hasSecurePassword" &&
        callee.property.type === "Identifier" &&
        callee.property.name === "call" &&
        isThis(args[0])
      ) {
        const attr =
          args.length < 2
            ? "password"
            : args[1].type === "Literal" && typeof args[1].value === "string"
              ? args[1].value
              : null;
        if (attr != null) return { by: "hasSecurePassword", names: securePasswordNames(attr) };
      }
      if (callee.type === "Identifier" && callee.name === "include" && isThis(args[0])) {
        const mod = args[1];
        if (mod?.type === "ObjectExpression") return { by: "include()", names: objectKeys(mod) };
        if (mod?.type === "Identifier") return { by: "include()", ident: mod.name };
      }
      return null;
    }

    return {
      VariableDeclarator(node) {
        if (node.id.type === "Identifier" && node.init?.type === "ObjectExpression") {
          objectConsts.set(node.id.name, objectKeys(node.init));
        }
      },
      "ClassDeclaration, ClassExpression"(node) {
        const seats = [];
        for (const el of node.body.body) {
          if (el.type !== "StaticBlock") continue;
          for (const stmt of el.body) {
            if (stmt.type === "ExpressionStatement" && stmt.expression.type === "CallExpression") {
              const s = seatedBy(stmt.expression);
              if (s) seats.push(s);
            }
          }
        }
        classes.push({ node, seats, supers: [] });
      },
      "MemberExpression[object.type='Super']"(node) {
        if (node.computed || node.property.type !== "Identifier") return;
        const ancestors = context.sourceCode.getAncestors(node);
        for (let i = ancestors.length - 1; i >= 0; i--) {
          const a = ancestors[i];
          if (a.type === "ClassDeclaration" || a.type === "ClassExpression") {
            classes.find((c) => c.node === a)?.supers.push(node);
            return;
          }
        }
      },
      "Program:exit"() {
        for (const { seats, supers } of classes) {
          if (seats.length === 0) continue;
          const seated = new Map();
          for (const s of seats) {
            for (const n of s.names ?? objectConsts.get(s.ident) ?? []) seated.set(n, s.by);
          }
          for (const sup of supers) {
            const name = sup.property.name;
            if (seated.has(name)) {
              context.report({
                node: sup,
                messageId: "seated",
                data: { name, by: seated.get(name) },
              });
            }
          }
        }
      },
    };
  },
};

export default rule;
