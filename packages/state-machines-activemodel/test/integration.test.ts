import { describe, expect, it } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Integrations } from "@blazetrails/state-machines";
import { ActiveModel } from "@blazetrails/state-machines-activemodel";
import { newModel, newPlainModel } from "./test-helper.js";

describe("IntegrationTest", () => {
  it("should be registered", () => {
    expect(Integrations.list).toContain(ActiveModel);
  });

  it("should register one integration", () => {
    expect(Integrations.list.length).toEqual(1);
  });

  it("should have an integration name", () => {
    expect((ActiveModel as any).integrationName()).toEqual("active-model");
  });

  it("should match if class includes validations feature", () => {
    expect(
      (ActiveModel as any).matches(
        newModel((klass: any) => {
          include(klass, Validations);
        }),
      ),
    ).toBeTruthy();
  });

  it("should not match if class does not include active model features", () => {
    expect((ActiveModel as any).matches(newPlainModel())).toBeFalsy();
  });

  it("should have no defaults", () => {
    expect((ActiveModel as any).defaults).toEqual({});
  });
});
