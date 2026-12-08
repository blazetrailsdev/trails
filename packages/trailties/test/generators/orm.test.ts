import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { constSet, constDefined } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet, rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { DescendantsTracker } from "@blazetrails/activesupport";
import { ActiveModel } from "../../lib/generators/active-model.js";
import { Application } from "../../lib/application.js";
import "../../lib/trailties/active-record.js";
import { ScaffoldControllerGenerator } from "../../lib/generators/trails/scaffold-controller/scaffold-controller-generator.js";

class ORMWithGeneratorsActiveModel {
  constructor(_name: string) {}
}

const ORMWithoutGenerators = {};

function generator(name: string, options: { orm?: string } = {}) {
  return new ScaffoldControllerGenerator([name], options, { destinationRoot: "/nonexistent" });
}

describe("ScaffoldOrmTest", () => {
  beforeAll(() => {
    constSet(TopLevel, "ORMWithGenerators", {});
    constSet(constGet(Object, "ORMWithGenerators") as object, "Generators", {});
    constSet(
      constGet(Object, "ORMWithGenerators::Generators") as object,
      "ActiveModel",
      ORMWithGeneratorsActiveModel,
    );
    constSet(TopLevel, "ORMWithoutGenerators", ORMWithoutGenerators);
  });

  afterAll(() => {
    if (constDefined(Object, "ORMWithGenerators::Generators::ActiveModel", false))
      rbModRemoveConst(constGet(Object, "ORMWithGenerators::Generators") as object, "ActiveModel");
    if (constDefined(Object, "ORMWithoutGenerators", false))
      rbModRemoveConst(Object, "ORMWithoutGenerators");
  });

  it("orm class returns custom generator if supported custom orm set", () => {
    const g = generator("Foo", { orm: "ORMWithGenerators" });
    expect(g.ormClass()).toBe(ORMWithGeneratorsActiveModel);
  });

  it("orm class returns trails generator if unsupported custom orm set", () => {
    const g = generator("Foo", { orm: "ORMWithoutGenerators" });
    expect(g.ormClass()).toBe(ActiveModel);
  });

  it("orm instance returns orm class instance with name", () => {
    const g = generator("Foo");
    const ormInstance = g.ormInstance();
    expect(ormInstance instanceof g.ormClass()).toBeTruthy();
    expect(ormInstance.name).toBe("foo");
  });
});

class ModelOrmApp extends Application {}
let ModelGenerator: typeof import("../../lib/generators/trails/model/model-generator.js").ModelGenerator;

describe("ModelOrmTest", () => {
  beforeAll(async () => {
    await ModelOrmApp.instance().loadGenerators();
    ({ ModelGenerator } = await import("../../lib/generators/trails/model/model-generator.js"));
    class TestOrmWithDescriptionModelGenerator extends ModelGenerator {
      protected static override async usagePath(): Promise<string | undefined> {
        return "true";
      }

      static override async desc(): Promise<string | null> {
        return "My description";
      }
    }

    constSet(TopLevel, "TestOrmWithDescription", {});
    constSet(constGet(Object, "TestOrmWithDescription") as object, "Generators", {});
    constSet(
      constGet(Object, "TestOrmWithDescription::Generators") as object,
      "ModelGenerator",
      TestOrmWithDescriptionModelGenerator,
    );
    DescendantsTracker.registerSubclass(ModelGenerator, TestOrmWithDescriptionModelGenerator);
  });

  afterAll(() => {
    if (constDefined(Object, "TestOrmWithDescription", false))
      rbModRemoveConst(Object, "TestOrmWithDescription");
  });

  it("active record description is used by default", async () => {
    expect(await ModelGenerator.desc()).toMatch(/Description:.*/);
  });

  it("orm description is used when configured", async () => {
    await withConfigured("orm", "test_orm_with_description", async () => {
      expect(await ModelGenerator.desc()).toBe("My description");
    });
  });

  async function withConfigured(hook: string, value: unknown, block: () => Promise<void>) {
    const previousDefault = ModelGenerator.classOptions()[hook].default;
    try {
      ModelGenerator.classOptions()[hook].default = value;
      await block();
    } finally {
      ModelGenerator.classOptions()[hook].default = previousDefault;
    }
  }
});
