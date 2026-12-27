import { afterEach, describe, expect, it } from "vitest";
import { Integrations } from "@blazetrails/state-machines";
import { ActiveRecord } from "@blazetrails/state-machines-activerecord";
import { ActiveModel } from "@blazetrails/state-machines-activemodel";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("IntegrationTest", () => {
  afterEach(() => {
    ActiveRecord.autoConvertIntegerStateAttributes = true;
  });

  it("should have an integration name", () => {
    expect((ActiveRecord as any).integrationName()).toEqual("active-record");
  });

  it("should be before activemodel", () => {
    const integrations = Integrations.list;
    expect(Object.is(integrations[0], ActiveRecord)).toBeTruthy();
    expect(Object.is(integrations.at(-1), ActiveModel)).toBeTruthy();
  });

  it("should match if class inherits from active record", async () => {
    expect((ActiveRecord as any).matches(await newModel())).toBeTruthy();
  });

  it("should not match if class does not inherit from active record", () => {
    expect((ActiveRecord as any).matches(class {})).toBeFalsy();
  });

  it("should have defaults", () => {
    expect((ActiveRecord as any).defaults).toEqual({ action: "save", useTransactions: true });
  });

  it("should auto convert integer state attributes by default", () => {
    expect(ActiveRecord.autoConvertIntegerStateAttributes).toEqual(true);
  });

  it("should allow integer state attribute conversion to be disabled", () => {
    ActiveRecord.autoConvertIntegerStateAttributes = false;
    expect(ActiveRecord.autoConvertIntegerStateAttributes).toEqual(false);
  });
});
