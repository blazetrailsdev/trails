import { describe, it, expect, beforeEach } from "vitest";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { classAttribute } from "../../../lib/class-attribute.js";
import { assertNotRespondTo, assertPredicate } from "../../../lib/testing/assertions.js";

describe("ClassAttributeTest", () => {
  let Klass: any;
  let Sub: any;

  beforeEach(() => {
    Klass = class {};
    classAttribute.call(Klass, "setting");
    classAttribute.call(Klass, "timeout", { default: 5 });
    classAttribute.call(Klass, "system");
    Sub = class extends Klass {};
  });

  it("defaults to nil", () => {
    expect(Klass.setting).toBeNull();
    expect(Sub.setting).toBeNull();
  });

  it("custom default", () => {
    expect(Klass.timeout).toBe(5);
  });

  it("inheritable", () => {
    Klass.setting = 1;
    expect(Sub.setting).toBe(1);
  });

  it("overridable", () => {
    Sub.setting = 1;
    expect(Klass.setting).toBeNull();
    expect(Sub.setting).toBe(1);

    Klass.setting = 2;
    expect(Klass.setting).toBe(2);
    expect(Sub.setting).toBe(1);

    expect(class extends Sub {}.setting).toBe(1);
    expect(class extends Klass {}.setting).toBe(2);
  });

  it("predicate method", () => {
    expect(Klass.isSetting).toBe(false);
    Klass.setting = 1;
    expect(Klass.isSetting).toBe(true);
  });

  it("instance reader delegates to class", () => {
    expect(new Klass().setting).toBeNull();

    Klass.setting = 1;
    expect(new Klass().setting).toBe(1);
  });

  it("instance override", () => {
    const object = new Klass();
    object.setting = 1;
    expect(Klass.setting).toBeNull();
    Klass.setting = 2;
    expect(object.setting).toBe(1);
  });

  it("instance predicate", () => {
    const object = new Klass();
    expect(object.isSetting).toBe(false);
    object.setting = 1;
    expect(object.isSetting).toBe(true);
  });

  it("disabling instance writer", () => {
    const Cls = class {};
    classAttribute.call(Cls, "setting", { instanceWriter: false });
    const object = new (Cls as any)();
    expect(() => {
      object.setting = "boom";
    }).toThrow(TypeError);
    assertNotRespondTo(object, "setting=");
  });

  it("disabling instance reader", () => {
    const Cls = class {};
    classAttribute.call(Cls, "setting", { instanceReader: false });
    const object = new (Cls as any)();
    expect(() => object.setting()).toThrow(TypeError);
    assertNotRespondTo(object, "setting");
    expect(() => object.isSetting()).toThrow(TypeError);
    assertNotRespondTo(object, "isSetting");
  });

  it("disabling both instance writer and reader", () => {
    const Cls = class {};
    classAttribute.call(Cls, "setting", { instanceAccessor: false });
    const object = new (Cls as any)();
    expect(() => object.setting()).toThrow(TypeError);
    assertNotRespondTo(object, "setting");
    expect(() => object.isSetting()).toThrow(TypeError);
    assertNotRespondTo(object, "isSetting");
    expect(() => object["setting="]("boom")).toThrow(TypeError);
    assertNotRespondTo(object, "setting=");
  });

  it("disabling instance predicate", () => {
    const Cls = class {};
    classAttribute.call(Cls, "setting", { instancePredicate: false });
    const object = new (Cls as any)();
    expect(() => object.isSetting()).toThrow(TypeError);
    assertNotRespondTo(object, "isSetting");
  });

  it("works well with singleton classes", () => {
    const object = new Klass();

    (rbObjSingletonClass(object) as any).setting = "foo";
    expect((rbObjSingletonClass(object) as any).setting).toBe("foo");
    expect(object.setting).toBe("foo");
    expect(Klass.setting).toBeNull();

    (rbObjSingletonClass(object) as any).setting = "bar";
    expect(object.setting).toBe("bar");
    expect(Klass.setting).toBeNull();

    Klass.setting = "plop";
    expect(object.setting).toBe("bar");
    expect(Klass.setting).toBe("plop");
  });

  // PERMANENT-SKIP: a JS class has no metaclass, so `rbObjSingletonClass` raises TypeError for a class receiver (docs/porting/class-model.md, "`singleton_class` is a per-object subclass (`rbObjSingletonClass`)").
  it.skip("when defined in a class's singleton class", () => {});

  it("when defined on an instance's singleton class", () => {
    const object = new Klass();

    classAttribute.call(rbObjSingletonClass(object), "externalAttr", {
      default: "default_value",
    });
    expect(object.externalAttr).toBe("default_value");
    expect((rbObjSingletonClass(object) as any).externalAttr).toBe("default_value");

    object.externalAttr = "new_value";
    expect(object.externalAttr).toBe("default_value");
    expect((rbObjSingletonClass(object) as any).externalAttr).toBe("default_value");

    (rbObjSingletonClass(object) as any).externalAttr = "another_value";
    expect(object.externalAttr).toBe("another_value");
    expect((rbObjSingletonClass(object) as any).externalAttr).toBe("another_value");
  });

  it("works well with module singleton classes", () => {
    const module: any = defineModule({});
    classAttribute.call(rbObjSingletonClass(module), "settings", { default: 42 });

    expect(module.settings).toBe(42);
  });

  it("setter returns set value", () => {
    const val = (Klass.setting = 1);
    expect(val).toBe(1);
  });

  it("works when overriding private methods from an ancestor", () => {
    expect(Klass.system).toBeNull();
    Klass.system = 1;
    expect(Klass.system).toBe(1);

    const instance = new Klass();
    expect(instance.system).toBe(1);
    assertPredicate(new Klass(), (k: any) => k.isSystem);
    instance.system = 2;
    expect(instance.system).toBe(2);
  });

  it("can check if value is set on a sub class", () => {
    expect(Object.hasOwn(Sub, "__class_attr_setting")).toBe(false);
    Sub.setting = true;
    expect(Object.hasOwn(Sub, "__class_attr_setting")).toBe(true);
  });
});
