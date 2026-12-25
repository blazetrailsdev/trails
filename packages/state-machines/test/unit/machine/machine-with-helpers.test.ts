import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { KeyError } from "@blazetrails/ruby-compat/key-error";

describe("MachineWithHelpersTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    object = new klass();
  });

  it("should throw exception with invalid scope", () => {
    expect(() => {
      machine.defineHelper("invalid", "park", () => {});
    }).toThrow(KeyError);
  });
});
