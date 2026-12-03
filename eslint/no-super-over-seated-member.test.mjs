import { RuleTester } from "eslint";
import rule from "./no-super-over-seated-member.mjs";

const tester = new RuleTester({
  languageOptions: {
    parser: (await import("typescript-eslint")).parser,
    ecmaVersion: 2022,
    sourceType: "module",
  },
});

tester.run("no-super-over-seated-member", rule, {
  valid: [
    `class User extends Model {
       static { hasSecurePassword.call(this, "password"); }
       set password(v) { rbCallSuper(this, Object.getOwnPropertyDescriptor(User.prototype, "password").set, v); }
     }`,
    `class User extends Model {
       static { hasSecurePassword.call(this, "password"); }
       save() { return super.save(); }
     }`,
    `class Plain extends Model { set password(v) { super.password = v; } }`,
    `class A extends B {
       static { include(this, Mod); }
       foo() { return super.foo(); }
     }`,
    `class User extends Model {
       static { hasSecurePassword.call(this, "password"); }
       static foo() { return super.password; }
     }`,
    `function f() { const Mod = { foo() {} }; return Mod; }
     const Mod = { bar() {} };
     class A extends B {
       static { include(this, Mod); }
       foo() { return super.foo(); }
     }`,
    `function f() { class User extends Model { set password(v) { super.password = v; } } return User; }
     class User extends Model {}
     hasSecurePassword.call(User, "password");`,
    `class Root { greet() { return "root"; } }
     class Base extends Root {}
     class Sub extends Base { greet() { return super.greet(); } }
     const mod = { greet() {} };
     include(Sub, mod);`,
    `class Base {}
     class Sub extends Base { greet() { return super.greet(); } }
     const mod = { greet() {} };
     include(Base, mod);
     include(Sub, mod);`,
  ],
  invalid: [
    {
      code: `class Base extends Model { declare password: string; }
             class User extends Base {
               static { hasSecurePassword.call(this, "password"); }
               set password(v) { super.password = v; }
             }`,
      errors: [{ messageId: "seated", data: { name: "password", by: "hasSecurePassword" } }],
    },
    {
      code: `class User extends Base {
               static { this.hasSecurePassword(undefined, { resetToken: false }); }
               set password(v) { super.password = v; }
             }`,
      errors: [{ messageId: "seated", data: { name: "password", by: "hasSecurePassword" } }],
    },
    {
      code: `class User extends Base {
               static { this.hasSecurePassword(); }
               set password(v) { super.password = v; }
             }`,
      errors: [{ messageId: "seated", data: { name: "password", by: "hasSecurePassword" } }],
    },
    {
      code: `class User extends Model {
               set password(v) { super.password = v; }
             }
             hasSecurePassword.call(User, "password", { validations: false });`,
      errors: [{ messageId: "seated", data: { name: "password", by: "hasSecurePassword" } }],
    },
    {
      code: `class User extends Model {
               static { hasSecurePassword.call(this, "password"); }
               set password(v) { super.password = v; }
             }`,
      errors: [{ messageId: "seated", data: { name: "password", by: "hasSecurePassword" } }],
    },
    {
      code: `class User extends Model {
               static { hasSecurePassword.call(this, "recovery_password", { validations: false }); }
               authenticateRecoveryPassword(v) { return super.authenticateRecoveryPassword(v); }
             }`,
      errors: [
        {
          messageId: "seated",
          data: { name: "authenticateRecoveryPassword", by: "hasSecurePassword" },
        },
      ],
    },
    {
      code: `const Mod = { foo() { return 1; } };
             class A extends B {
               static { include(this, Mod); }
               foo() { return super.foo(); }
             }`,
      errors: [{ messageId: "seated", data: { name: "foo", by: "include()" } }],
    },
  ],
});
