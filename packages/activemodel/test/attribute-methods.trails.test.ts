/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type --
   Each model below spells `include ActiveModel::Attributes` in its class body, the way the Rails
   test model it mirrors does (attributes_test.rb:6-8); the empty class/interface merge beside it is
   how `include()` surfaces those members on the type side. */
import { describe, expect, it } from "vitest";

import {
  AttrNames,
  AttributeMethods,
  AttributeMethodPattern,
  MissingAttributeError,
  defineMethodAttribute,
} from "../lib/attribute-methods.js";
import { Attribute } from "../lib/attribute.js";
import { StringType } from "../lib/type/string.js";
import { Model } from "../lib/index.js";
import { Attributes, type AttributesClassHalf } from "../lib/attributes.js";
import { include } from "@blazetrails/activesupport";
import { NoMethodError } from "../lib/attribute-assignment.js";

describe("AttributeMethodsTest (trails)", () => {
  it("generating alias attribute methods clears the attribute method patterns cache", () => {
    class Person extends Model {
      declare name: string;
      declare static attributeMethodPatternsCache: AttributesClassHalf["attributeMethodPatternsCache"];
      declare static attributeMethodPatternsMatching: AttributesClassHalf["attributeMethodPatternsMatching"];
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeAliases: AttributesClassHalf["attributeAliases"];
      declare static attributeMethodPatterns: AttributesClassHalf["attributeMethodPatterns"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    Person.attributeMethodSuffix("Short");
    Person.attributeMethodPatternsMatching("nameShort");
    expect(Person.attributeMethodPatternsCache().size()).toBeGreaterThan(0);

    Person.aliasAttribute("nickname", "name");

    expect(Person.attributeMethodPatternsCache().size()).toBe(0);
  });

  it("an alias of a reader property is a property carrying both halves", () => {
    class Person extends Model {
      declare name: string | null;
      declare nickname: string | null;
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.aliasAttribute("nickname", "name");
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    class Plain {
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static defineAttributeMethods: AttributesClassHalf["defineAttributeMethods"];
      declare nickname: () => unknown;

      static {
        include(this, AttributeMethods);
        this.defineAttributeMethods("name");
        this.aliasAttribute("nickname", "name");
      }
      attributes(): Record<string, unknown> {
        return { name: "plain" };
      }
      attribute(name: string): unknown {
        return this.attributes()[name];
      }
    }

    const person = new Person({ name: "Alexander" });
    expect(person.nickname).toBe("Alexander");
    person.nickname = "Alex";
    expect(person.name).toBe("Alex");
    expect(new Plain().nickname()).toBe("plain");
  });

  it("two classes sharing a canonical name each get the shape their own pattern asks for", () => {
    class Getter {
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];
      declare static defineAttributeMethods: AttributesClassHalf["defineAttributeMethods"];
      declare name_shape_probe: unknown;

      static {
        include(this, AttributeMethods);
        this.attributeMethodSuffix("_shape_probe", { parameters: false });
        this.defineAttributeMethods("name");
      }
      attribute_shape_probe(attr: string): string {
        return `getter ${attr}`;
      }
    }

    class Method {
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];
      declare static defineAttributeMethods: AttributesClassHalf["defineAttributeMethods"];
      declare name_shape_probe: (...args: unknown[]) => unknown;

      static {
        include(this, AttributeMethods);
        this.attributeMethodSuffix("_shape_probe");
        this.defineAttributeMethods("name");
      }
      attribute_shape_probe(attr: string, extra: string): string {
        return `method ${attr} ${extra}`;
      }
    }

    expect(new Getter().name_shape_probe).toBe("getter name");
    expect(new Method().name_shape_probe("x")).toBe("method name x");
  });

  it("an alias of a method that is not an attribute sends the target and its writer", () => {
    class Person extends Model {
      declare shout: string;
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];

      static {
        include(this, Attributes);
        this.aliasAttribute("shout", "yell");
      }
      yell(): string {
        return "AHOY";
      }
    }
    interface Person extends Attributes {}

    const person = new Person();
    expect(person.shout).toBe("AHOY");
    expect(() => {
      person.shout = "quiet";
    }).toThrow(NoMethodError);
  });

  it("alias attribute overrides a method inherited from a parent class", () => {
    class Person extends Model {
      declare name: string;
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
        this.attributeMethodSuffix("Short");
      }
      attributeShort(attrName: string): string {
        return String(this._readAttribute(attrName)).slice(0, 3);
      }
      nicknameShort(): string {
        return "parent";
      }
    }
    interface Person extends Attributes {}

    class Employee extends Person {
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static attributeAliases: AttributesClassHalf["attributeAliases"];
      declare static attributeMethodPatterns: AttributesClassHalf["attributeMethodPatterns"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];

      static {
        this.aliasAttribute("nickname", "name");
      }
    }

    expect(new Person({ name: "Alexander" }).nicknameShort()).toBe("parent");
    expect(new Employee({ name: "Alexander" }).nicknameShort()).toBe("Ale");
  });

  it("the bare pattern generates the reader through the define_method_attribute hook", () => {
    const seen: string[] = [];
    class Person extends Model {
      declare name: string;
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
      }
      static defineMethodAttribute = function (
        this: unknown,
        canonicalName: string,
        options: Parameters<typeof defineMethodAttribute>[1],
      ) {
        seen.push(canonicalName);
        return defineMethodAttribute.call(this, canonicalName, options);
      };
      static {
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    expect(seen).toEqual(["name"]);
    const person = new Person({ name: "Alexander" });
    expect(person.name).toBe("Alexander");
    person.name = "Bob";
    expect(person._readAttribute("name")).toBe("Bob");
  });

  it("alias_attribute and attribute_method_suffix write only the declaring class", () => {
    class Person extends Model {
      declare name: string;
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeAliases: AttributesClassHalf["attributeAliases"];
      declare static attributeMethodPatterns: AttributesClassHalf["attributeMethodPatterns"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    class Employee extends Person {
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static attributeAliases: AttributesClassHalf["attributeAliases"];
      declare static attributeMethodPatterns: AttributesClassHalf["attributeMethodPatterns"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];

      static {
        this.aliasAttribute("nickname", "name");
        this.attributeMethodSuffix("Short");
      }
    }

    expect(Employee.attributeAliases).toEqual({ nickname: "name" });
    expect(Person.attributeAliases).toEqual({});
    expect(Employee.attributeMethodPatterns.length).toBe(Person.attributeMethodPatterns.length + 1);
  });

  it("inherited leaves a subclass without its parent's method caches and generated module", () => {
    class Person extends Model {
      declare name: string;
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static aliasesByAttributeName: AttributesClassHalf["aliasesByAttributeName"];
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeMethodPatternsCache: AttributesClassHalf["attributeMethodPatternsCache"];
      declare static attributeMethodPatternsMatching: AttributesClassHalf["attributeMethodPatternsMatching"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];
      declare static generatedAttributeMethods: AttributesClassHalf["generatedAttributeMethods"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
        this.attributeMethodSuffix("Short");
      }
    }
    interface Person extends Attributes {}

    Person.aliasesByAttributeName().set("name", ["nickname"]);
    Person.attributeMethodPatternsMatching("nameShort");
    expect(Person.attributeMethodPatternsCache().size()).toBeGreaterThan(0);
    const generated = Person.generatedAttributeMethods();

    class Employee extends Person {}

    expect(Employee.attributeMethodPatternsCache()).not.toBe(Person.attributeMethodPatternsCache());
    expect(Employee.attributeMethodPatternsCache().size()).toBe(0);
    expect(Employee.aliasesByAttributeName()).not.toBe(Person.aliasesByAttributeName());
    expect(Employee.aliasesByAttributeName().size).toBe(0);
    expect(Employee.generatedAttributeMethods()).not.toBe(generated);
    expect(Person.generatedAttributeMethods()).toBe(generated);
    expect(Person.aliasesByAttributeName().get("name")).toEqual(["nickname"]);
  });

  it("_read_attribute raises for a name with no reader, as __send__ does", () => {
    class Person extends Model {
      declare name: string;
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    const person = new Person({ name: "Alexander" });

    expect(person._readAttribute("name")).toBe("Alexander");
    expect(() => person._readAttribute("nope")).toThrow(
      /undefined method 'nope' for an instance of Person/,
    );
  });

  it("reads an attribute through method_missing after undefine_attribute_methods", () => {
    class Person extends Model {
      declare name: string;
      declare static attribute: AttributesClassHalf["attribute"];
      declare static undefineAttributeMethods: AttributesClassHalf["undefineAttributeMethods"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    const person = new Person({ name: "Alexander" });
    Person.undefineAttributeMethods();

    expect(person.methodMissing("name")).toBe("Alexander");
    expect(person._readAttribute("name")).toBe("Alexander");
    expect(person.isRespondTo("name")).toBe(true);
  });

  it("undefine_attribute_methods on a subclass with no generated methods leaves the parent's", () => {
    class Person extends Model {
      declare name: string;
      declare static attribute: AttributesClassHalf["attribute"];
      declare static undefineAttributeMethods: AttributesClassHalf["undefineAttributeMethods"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    class Employee extends Person {}

    Employee.undefineAttributeMethods();

    expect(Object.hasOwn(Employee, "_generatedAttributeMethods")).toBe(false);
    expect(new Person({ name: "Alexander" }).name).toBe("Alexander");
  });

  it("assigns through a generated writer when the class body defines the reader", () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }

      get name(): string {
        return `OVERRIDE:${this.attribute("name") as string}`;
      }
    }
    interface Person extends Attributes {}

    const person = new Person();
    (person as { name: unknown }).name = "Alexander";

    expect(person.attribute("name")).toBe("Alexander");
    expect(person.name).toBe("OVERRIDE:Alexander");
  });
  it("#missing_attribute applies the supplied stack to the raised error", () => {
    class Person extends Model {
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeAliases: AttributesClassHalf["attributeAliases"];
      declare static attributeMethodPrefix: AttributesClassHalf["attributeMethodPrefix"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];
      declare static undefineAttributeMethods: AttributesClassHalf["undefineAttributeMethods"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    const p = new Person({ name: "test" });
    const stack = ["at custom (backtrace.ts:1:1)"];
    const call = () =>
      (
        AttributeMethods.missingAttribute as (
          this: unknown,
          attrName: string,
          stack: string[],
        ) => never
      ).call(p, "title", stack);
    let caught: Error | undefined;
    try {
      call();
    } catch (err) {
      caught = err as Error;
    }
    expect(caught?.message).toContain("missing attribute 'title'");
    expect(caught?.stack).toBe(
      "MissingAttributeError: missing attribute 'title' for Person\n    at custom (backtrace.ts:1:1)",
    );
  });

  it("a generated reader raises an uninitialized attribute through #missing_attribute with the caller's frames", () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    const person = new Person();
    person._attributes.set("name", Attribute.uninitialized("name", new StringType()));
    const readName = function readName() {
      return (person as unknown as { name: unknown }).name;
    };
    let caught: Error | undefined;
    try {
      readName();
    } catch (err) {
      caught = err as Error;
    }
    expect(caught).toBeInstanceOf(MissingAttributeError);
    expect(caught?.message).toBe("missing attribute 'name' for Person");
    const frames = caught!.stack!.split("\n");
    expect(frames[0]).toBe("MissingAttributeError: missing attribute 'name' for Person");
    expect(frames[1]).toContain("readName");
  });

  it("forwards a named parameter through a proxy call and through its alias", () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];
      declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
      declare static attributeAliases: AttributesClassHalf["attributeAliases"];
      declare static attributeMethodPatterns: AttributesClassHalf["attributeMethodPatterns"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];
      declare static aliasesByAttributeName: AttributesClassHalf["aliasesByAttributeName"];
      declare nameJoined: (other: string) => string;
      declare nicknameJoined: (other: string) => string;

      static {
        include(this, Attributes);
        this.attributeMethodSuffix("Joined", { parameters: "other" });
        this.attribute("name", "string");
        this.aliasAttribute("nickname", "name");
      }
      attributeJoined(attrName: string, other: string): string {
        return `${attrName} ${other}`;
      }
    }
    interface Person extends Attributes {}

    const person = new Person({ name: "Alexander" });
    expect(person.nameJoined("x")).toBe("name x");
    expect(person.nicknameJoined("x")).toBe("name x");
    expect(Person.aliasesByAttributeName().get("name")).toEqual(["nickname"]);
    expect(Person.aliasesByAttributeName().get("age")).toEqual([]);
  });
});

describe("attribute method prefix/suffix/affix", () => {
  it("defines prefixed methods for attributes", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeMethodAffix: AttributesClassHalf["attributeMethodAffix"];
      declare static attributeMethodPrefix: AttributesClassHalf["attributeMethodPrefix"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];
      declare static attributeNames: AttributesClassHalf["attributeNames"];

      static {
        include(this, Attributes);
        this.attributeMethodPrefix("clear_");
        this.attribute("name", "string");
      }
      clear_attribute(attr: string): unknown {
        return this._readAttribute(attr);
      }
    }
    interface User extends Attributes {}

    const u = new User({ name: "Alice" });
    expect((u as any)["clear_name"]()).toBe("Alice");
  });

  it("binds a trailing null as a prefix or suffix, not as the keywords", () => {
    class User extends Model {
      declare static attributeMethodPrefix: AttributesClassHalf["attributeMethodPrefix"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];

      static {
        include(this, Attributes);
      }
    }

    for (const bind of [
      () => User.attributeMethodPrefix("clear_", null as never),
      () => User.attributeMethodSuffix(null as never),
    ]) {
      expect(bind).toThrow(TypeError);
      expect(bind).not.toThrow(/parameters/);
    }
  });

  it("defines suffixed methods for attributes", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];

      static {
        include(this, Attributes);
        this.attributeMethodSuffix("_before_type_cast");
        this.attribute("name", "string");
      }
      attribute_before_type_cast(attr: string): unknown {
        return this._readAttribute(attr);
      }
    }
    interface User extends Attributes {}

    const u = new User({ name: "Alice" });
    expect((u as any)["name_before_type_cast"]()).toBe("Alice");
  });

  it("defines affix methods with both prefix and suffix", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeMethodAffix: AttributesClassHalf["attributeMethodAffix"];

      static {
        include(this, Attributes);
        this.attributeMethodAffix({ prefix: "reset_", suffix: "_to_default" });
        this.attribute("name", "string");
      }
      reset_attribute_to_default(attr: string): unknown {
        return this._readAttribute(attr);
      }
    }
    interface User extends Attributes {}

    const u = new User({ name: "Alice" });
    expect((u as any)["reset_name_to_default"]()).toBe("Alice");
  });
});

describe("respondTo", () => {
  it("returns true for defined methods", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface User extends Attributes {}

    const u = new User({ name: "Alice" });
    expect(u.isRespondTo("_readAttribute")).toBe(true);
    expect(u.isRespondTo("isValid")).toBe(true);
  });

  it("returns true for attributes", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface User extends Attributes {}

    const u = new User({ name: "Alice" });
    expect(u.isRespondTo("name")).toBe(true);
  });

  it("returns false for non-existent methods/attributes", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface User extends Attributes {}

    const u = new User({ name: "Alice" });
    expect(u.isRespondTo("nonExistentMethod")).toBe(false);
  });
});

describe("attributeMissing", () => {
  it("returns null by default for unknown attributes", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
      }
      constructor(attrs: Record<string, unknown> = {}) {
        super(attrs);
      }
    }
    interface User extends Attributes {}
    User.attribute("name", "string");

    const u = new User({ name: "Alice" });
    expect(u.attribute("nonexistent")).toBeNull();
  });
});

describe("attributeNames (instance)", () => {
  it("returns the same names as the class method", () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];
      declare static attributeNames: AttributesClassHalf["attributeNames"];

      static {
        include(this, Attributes);
      }
      constructor(attrs: Record<string, unknown> = {}) {
        super(attrs);
      }
    }
    interface User extends Attributes {}
    User.attribute("name", "string");
    User.attribute("age", "integer");

    const u = new User({ name: "Alice", age: 25 });
    expect(u.attributeNames()).toEqual(User.attributeNames());
    expect(u.attributeNames()).toContain("name");
    expect(u.attributeNames()).toContain("age");
  });
});

describe("AttrNames.defineAttributeAccessorMethod (attribute_methods.rb:577-589)", () => {
  const yielded = (attrName: string, writer: boolean): [string, string] => {
    let seen: [string, string] | undefined;
    AttrNames.defineAttributeAccessorMethod(null, attrName, { writer }, (name, expr) => {
      seen = [name, expr];
    });
    return seen!;
  };

  it("yields the method name and a quoted literal for a def-safe name", () => {
    expect(yielded("title", false)).toEqual(["title", "'title'"]);
    expect(yielded("title", true)).toEqual(["title=", "'title'"]);
  });

  it("yields a __temp__ name and a constant reference for any other name", () => {
    const [reader, expr] = yielded("my_column(omg)", false);
    expect(reader).toBe("__temp__d697f536f6c657d6e682f6d67692");
    expect(expr).toBe(
      `::ActiveModel::AttributeMethods::AttrNames::ATTR_${reader.slice("__temp__".length)}`,
    );
    expect(yielded("my_column(omg)", true)[0]).toBe(`${reader}=`);
  });

  it("sets the ATTR_ constant the expression names, once", () => {
    const constants = AttrNames as unknown as Record<string, string>;
    const [, expr] = yielded("my other column", false);
    const constName = expr.split("::").at(-1)!;
    expect(constants[constName]).toBe("my other column");

    constants[constName] = "already defined";
    yielded("my other column", true);
    expect(constants[constName]).toBe("already defined");
  });

  it("generates a working reader and writer for a name that is not def-safe", () => {
    class Odd extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("foo-bar", "string");
        this.attribute("\u00e9", "integer");
      }
    }
    const odd = new Odd({ "foo-bar": "a" }) as unknown as Record<string, unknown>;

    expect(odd["foo-bar"]).toBe("a");
    odd["foo-bar"] = "b";
    odd["\u00e9"] = "7";
    expect(odd["foo-bar"]).toBe("b");
    expect(odd["\u00e9"]).toBe(7);
  });

  it("generated accessors do not depend on the order colliding classes are defined in", () => {
    const define = (prefix: string, aliasTarget: string, type: string) => {
      class Klass extends Model {
        declare static aliasAttribute: AttributesClassHalf["aliasAttribute"];
        declare static attribute: AttributesClassHalf["attribute"];

        static {
          include(this, Attributes);
          this.attribute(`${prefix}Shared`, type);
          this.attribute(`${prefix}Other`, "string");
          this.aliasAttribute(`${prefix}Alias`, `${prefix}${aliasTarget}`);
        }
      }
      return Klass as unknown as new (attrs?: Record<string, unknown>) => Record<string, unknown>;
    };

    for (const [prefix, order] of [
      ["ab", ["a", "b"]],
      ["ba", ["b", "a"]],
    ] as const) {
      const classes: Record<string, ReturnType<typeof define>> = {};
      for (const which of order) {
        classes[which] =
          which === "a" ? define(prefix, "Shared", "integer") : define(prefix, "Other", "string");
      }

      const a = new classes.a({ [`${prefix}Shared`]: "12", [`${prefix}Other`]: "x" });
      const b = new classes.b({ [`${prefix}Shared`]: "12", [`${prefix}Other`]: "y" });

      expect(a[`${prefix}Shared`]).toBe(12);
      expect(a[`${prefix}Alias`]).toBe(12);
      expect(b[`${prefix}Shared`]).toBe("12");
      expect(b[`${prefix}Alias`]).toBe("y");

      a[`${prefix}Alias`] = "34";
      b[`${prefix}Alias`] = "z";
      expect(a[`${prefix}Shared`]).toBe(34);
      expect(b[`${prefix}Other`]).toBe("z");
      expect(b[`${prefix}Shared`]).toBe("12");
    }
  });

  it("a ? suffix pattern answers has-prefixed members and matches them back", () => {
    const pattern = new AttributeMethodPattern({ suffix: "?" });
    for (const attr of ["title", "_foo", "URL", "string_value"]) {
      expect(pattern.match(pattern.methodName(attr))?.attrName).toBe(attr);
    }
    expect(pattern.match(pattern.methodName("A"))?.attrName).toBe("a");
    expect(pattern.match(pattern.methodName("Title"))?.attrName).toBe("title");
    expect(pattern.methodName("title")).toBe("hasTitle");
    expect(pattern.match("hasTitle")?.proxyTarget).toBe("isAttribute");

    class Topic {
      declare static attributeMethodSuffix: AttributesClassHalf["attributeMethodSuffix"];
      declare static defineAttributeMethods: AttributesClassHalf["defineAttributeMethods"];
      static {
        include(this, AttributeMethods);
        this.attributeMethodSuffix("?");
        this.defineAttributeMethods("title", "body");
      }
      get hasBody(): string {
        return "own";
      }
      isAttribute(_name: string): string {
        return "generated";
      }
    }
    const topic = new Topic() as unknown as { hasTitle(): string; hasBody: string };
    expect(topic.hasTitle()).toBe("generated");
    expect(topic.hasBody).toBe("own");
    expect("title?" in topic).toBe(false);
  });
});
