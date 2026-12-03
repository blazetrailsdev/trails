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
 * Flags `super.<name>` in an instance member of a class that seats `<name>`,
 * from its static block or from a same-file call naming the class, through
 * `hasSecurePassword.call(K, "<attr>")` or `K.hasSecurePassword("<attr>")` (every member
 * `InstanceMethodsOnActivation` defines,
 * `vendor/rails/v8.0.5.2/activemodel/lib/active_model/secure_password.rb:186-219`)
 * or `include(K, X)` with `X` an object literal, inline or a `const` in
 * scope. An imported module, a class module or a module instance is not
 * resolved. A superclass in the same file whose method or accessor defines
 * the name, or that seats it, answers `super` and is not reported; one in
 * another file is not read, so a `super` it would answer is still reported.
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
    const classes = new Map();
    const calls = [];
    const supers = [];

    function moduleKeys(mod, node) {
      if (mod?.type === "ObjectExpression") return objectKeys(mod);
      if (mod?.type !== "Identifier") return [];
      let scope = context.sourceCode.getScope(node);
      while (scope) {
        const v = scope.set.get(mod.name);
        if (v) {
          const def = v.defs[0];
          return def?.node.type === "VariableDeclarator" &&
            def.node.init?.type === "ObjectExpression"
            ? objectKeys(def.node.init)
            : [];
        }
        scope = scope.upper;
      }
      return [];
    }

    function hostOf(target, node) {
      if (target?.type === "Identifier") {
        let scope = context.sourceCode.getScope(node);
        while (scope) {
          const v = scope.set.get(target.name);
          if (v) {
            const def = v.defs.find((d) => d.type === "ClassName");
            return def ? (classes.get(def.node) ?? null) : null;
          }
          scope = scope.upper;
        }
        return null;
      }
      if (!isThis(target)) return null;
      const ancestors = context.sourceCode.getAncestors(node);
      for (let i = ancestors.length - 1; i > 0; i--) {
        if (ancestors[i].type === "StaticBlock")
          return classes.get(ancestors[i - 1].parent) ?? null;
        if (ancestors[i].type.startsWith("Function") || ancestors[i].type === "ClassBody")
          return null;
      }
      return null;
    }

    function attributeOf(arg, present) {
      if (!present || (arg.type === "Identifier" && arg.name === "undefined")) return "password";
      return arg.type === "Literal" && typeof arg.value === "string" ? arg.value : null;
    }

    function seat(call) {
      const { callee, arguments: args } = call;
      if (
        callee.type === "MemberExpression" &&
        !callee.computed &&
        callee.property.type === "Identifier"
      ) {
        if (
          callee.object.type === "Identifier" &&
          callee.object.name === "hasSecurePassword" &&
          callee.property.name === "call"
        ) {
          const attr = attributeOf(args[1], args.length >= 2);
          if (attr != null)
            return { target: args[0], by: "hasSecurePassword", names: securePasswordNames(attr) };
        }
        if (callee.property.name === "hasSecurePassword") {
          const attr = attributeOf(args[0], args.length >= 1);
          if (attr != null)
            return {
              target: callee.object,
              by: "hasSecurePassword",
              names: securePasswordNames(attr),
            };
        }
      }
      if (callee.type === "Identifier" && callee.name === "include" && args.length >= 2) {
        return { target: args[0], by: "include()", names: moduleKeys(args[1], call) };
      }
      return null;
    }

    function enclosingInstanceClass(node) {
      const ancestors = context.sourceCode.getAncestors(node);
      for (let i = ancestors.length - 1; i >= 0; i--) {
        const a = ancestors[i];
        if (a.type === "StaticBlock") return null;
        if ((a.type === "MethodDefinition" || a.type === "PropertyDefinition") && a.static)
          return null;
        if (a.type === "ClassDeclaration" || a.type === "ClassExpression") return a;
      }
      return null;
    }

    function classOf(ident) {
      if (ident?.type !== "Identifier") return null;
      let scope = context.sourceCode.getScope(ident);
      while (scope) {
        const v = scope.set.get(ident.name);
        if (v) return v.defs.find((d) => d.type === "ClassName")?.node ?? null;
        scope = scope.upper;
      }
      return null;
    }

    function superclassAnswers(klass, name) {
      for (let parent = classOf(klass.superClass); parent; parent = classOf(parent.superClass)) {
        if (classes.get(parent)?.has(name)) return true;
        const own = parent.body.body.some(
          (el) =>
            !el.static &&
            el.type === "MethodDefinition" &&
            !el.computed &&
            el.key.type === "Identifier" &&
            el.key.name === name,
        );
        if (own) return true;
      }
      return false;
    }

    return {
      "ClassDeclaration, ClassExpression"(node) {
        classes.set(node, new Map());
      },
      CallExpression(node) {
        calls.push(node);
      },
      "MemberExpression[object.type='Super']"(node) {
        if (!node.computed && node.property.type === "Identifier") supers.push(node);
      },
      "Program:exit"() {
        for (const call of calls) {
          const s = seat(call);
          if (!s) continue;
          const host = hostOf(s.target, call);
          if (host) for (const n of s.names) host.set(n, s.by);
        }
        for (const sup of supers) {
          const klass = enclosingInstanceClass(sup);
          const seated = klass && classes.get(klass);
          const name = sup.property.name;
          if (seated?.has(name) && !superclassAnswers(klass, name)) {
            context.report({
              node: sup,
              messageId: "seated",
              data: { name, by: seated.get(name) },
            });
          }
        }
      },
    };
  },
};

export default rule;
