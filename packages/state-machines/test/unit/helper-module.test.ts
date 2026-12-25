import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { newClass } from "../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { HelperModule } from "@blazetrails/state-machines/helper-module";
import { rbModToS } from "@blazetrails/ruby-compat/object";

describe("HelperModuleTest", () => {
  let klass: any;
  let machine: any;
  let helperModule: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    helperModule = new HelperModule(machine, "instance");
  });

  it("should not have a name", () => {
    expect(String(helperModule.name ?? "")).toEqual("");
  });

  it("should provide human readable to s", () => {
    expect(String(helperModule)).toEqual(`${rbModToS(klass)} :state instance helpers`);
  });
});
