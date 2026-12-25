import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { captureStderr, restoreStderr } from "../../support/stderr.js";

describe("StateWithConflictingHelpersTest", () => {
  class SuperKlass {
    [key: string]: any;
    constructor() {
      this.initializeStateMachines?.();
    }
    isParked() {
      return true;
    }
  }
  let klass: any;
  let machine: any;
  let object: any;
  let output: any;
  let stderr: any;

  beforeEach(() => {
    try {
      klass = newClass(SuperKlass);
      machine = new Machine(klass);
      object = new klass();
      stderr = captureStderr();
      try {
        machine.state("parked");
        output = stderr.string();
      } finally {
        restoreStderr();
      }
    } finally {
      restoreStderr();
    }
  });

  afterEach(() => {});

  it("should output warning", () => {
    expect(output).toMatch(/Instance method "isParked" is already defined/);
  });
});
