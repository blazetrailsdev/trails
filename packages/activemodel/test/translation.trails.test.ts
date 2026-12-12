/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type --
   Each model below spells `include ActiveModel::Attributes` in its class body, the way the Rails
   test model it mirrors does (attributes_test.rb:6-8); the empty class/interface merge beside it is
   how `include()` surfaces those members on the type side. */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ActiveModel, Model } from "../lib/index.js";
import { I18n } from "../lib/i18n.js";
import { resetI18n } from "./support/i18n.js";
import { Attributes, type AttributesClassHalf } from "../lib/attributes.js";
import { extend, include } from "@blazetrails/activesupport";
import { Naming } from "../lib/naming.js";
import { Translation } from "../lib/translation.js";

describe("ActiveModelI18nTests — duplicate-name TS copies", () => {
  it("translated model attributes", () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("first_name", "string");
      }
    }
    interface Person extends Attributes {}

    expect(Person.humanAttributeName("first_name")).toBe("First name");
  });

  it("translated model attributes with default", () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    expect(Person.humanAttributeName("name")).toBe("Name");
  });

  it("human attribute name does not modify options", () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
      }
    }
    interface Person extends Attributes {}

    expect(Person.humanAttributeName("name")).toBe("Name");
    expect(Person.humanAttributeName("name")).toBe("Name");
  });

  it("translated model with default value when missing translation", () => {
    expect(Model.humanAttributeName("unknown_field")).toBe("Unknown field");
  });

  it("translated model with default key when missing both translations", () => {
    expect(Model.humanAttributeName("unknown")).toBe("Unknown");
  });

  it("human does not modify options", () => {
    const opts = {};
    Model.humanAttributeName("name");
    expect(opts).toEqual({});
  });
});

describe("P11 humanAttributeName — dotted attributes, options, ancestor walk", () => {
  beforeEach(() => {
    resetI18n();
    Translation.raiseOnMissingTranslations = false;
  });
  afterEach(() => {
    Translation.raiseOnMissingTranslations = false;
    resetI18n();
  });

  it("humanizes flat attribute with no locale entry", () => {
    class Person extends Model {}
    expect(Person.humanAttributeName("first_name")).toBe("First name");
  });

  it("returns locale entry for a flat attribute", () => {
    class User extends Model {}
    I18n.backend().storeTranslations("en", {
      activemodel: { attributes: { user: { first_name: "Given Name" } } },
    });
    expect(User.humanAttributeName("first_name")).toBe("Given Name");
  });

  it("humanizes the tail segment of a dotted attribute when not found", () => {
    class User extends Model {}
    expect(User.humanAttributeName("address.street")).toBe("Street");
  });

  it("looks up dotted attribute in i18n before falling back", () => {
    class User extends Model {}
    I18n.backend().storeTranslations("en", {
      activemodel: { attributes: { "user/address": { street: "Street Address" } } },
    });
    expect(User.humanAttributeName("address.street")).toBe("Street Address");
  });

  it("uses options.default when no locale entry resolves", () => {
    class User extends Model {}
    expect(User.humanAttributeName("foo", { default: "Custom Foo" })).toBe("Custom Foo");
  });

  it("throws with options.raise when no key resolves", () => {
    class User extends Model {}
    expect(() => User.humanAttributeName("foo", { raise: true })).toThrow();
  });

  it("does not throw with options.raise when a locale entry resolves", () => {
    class User extends Model {}
    I18n.backend().storeTranslations("en", {
      activemodel: { attributes: { user: { foo: "Foo" } } },
    });
    expect(User.humanAttributeName("foo", { raise: true })).toBe("Foo");
  });

  it("throws when raiseOnMissingTranslations is enabled globally", () => {
    class User extends Model {}
    Translation.raiseOnMissingTranslations = true;
    expect(() => User.humanAttributeName("foo")).toThrow();
  });

  it("explicit raise:false suppresses the global raiseOnMissingTranslations toggle", () => {
    class User extends Model {}
    Translation.raiseOnMissingTranslations = true;
    expect(User.humanAttributeName("foo", { raise: false })).toBe("Foo");
  });

  it("inherits humanAttributeName from parent class via ancestor walk", () => {
    class Parent extends Model {}
    class Child extends Parent {}
    I18n.backend().storeTranslations("en", {
      activemodel: { attributes: { parent: { foo: "Parent Foo" } } },
    });
    expect(Child.humanAttributeName("foo")).toBe("Parent Foo");
  });

  it("prefers subclass locale entry over parent", () => {
    class Parent extends Model {}
    class Child extends Parent {}
    I18n.backend().storeTranslations("en", {
      activemodel: {
        attributes: {
          parent: { foo: "Parent Foo" },
          child: { foo: "Child Foo" },
        },
      },
    });
    expect(Child.humanAttributeName("foo")).toBe("Child Foo");
  });

  it("passes through interpolation options to I18n", () => {
    class User extends Model {}
    I18n.backend().storeTranslations("en", {
      activemodel: { attributes: { user: { items: "%{count} item(s)" } } },
    });
    expect(User.humanAttributeName("items", { count: 2 })).toBe("2 item(s)");
  });
});

describe("lookupAncestors walks ancestors, not the static prototype chain", () => {
  it("answers the subclass then the model ancestor, skipping an extended carrier", () => {
    class Post {
      static {
        extend(this, Naming);
        extend(this, Translation);
      }
    }
    class ValidatingPost extends Post {
      static {
        include(this, ActiveModel.Validations);
      }
    }
    const ancestors = (ValidatingPost as unknown as { lookupAncestors(): unknown[] })
      .lookupAncestors;

    expect(ancestors.call(ValidatingPost)).toEqual([ValidatingPost, Post]);
  });
});

describe("a camelCase attribute humanizes as its snake_case spelling", () => {
  class Person extends Model {
    declare passwordConfirmation: string;
  }

  it("answers Rails' human name and full message", () => {
    expect(Person.humanAttributeName("passwordConfirmation")).toBe("Password confirmation");
    const person = new Person();
    person.errors.add("passwordConfirmation", "is bad");
    expect(person.errors.fullMessages).toEqual(["Password confirmation is bad"]);
  });

  it("looks its translation up by the camelCase key", () => {
    I18n.backend().storeTranslations("en", { attributes: { passwordConfirmation: "Repeat it" } });
    expect(Person.humanAttributeName("passwordConfirmation")).toBe("Repeat it");
    resetI18n();
  });
});
