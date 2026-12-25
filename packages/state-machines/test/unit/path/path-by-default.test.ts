import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";

describe("PathByDefaultTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    object = new klass();
    path = new Path(object, machine);
  });

  it("should have an object", () => {
    expect(path.object).toEqualRuby(object);
  });

  it("should have a machine", () => {
    expect(path.machine).toEqualRuby(machine);
  });

  it("should not have walked anywhere", () => {
    expect(path).toHaveLength(0);
  });

  it("should not have a from name", () => {
    expect(path.fromName).toBeNull();
  });

  it("should have no from states", () => {
    expect(path.fromStates).toHaveLength(0);
  });

  it("should not have a to name", () => {
    expect(path.toName).toBeNull();
  });

  it("should have no to states", () => {
    expect(path.toStates).toHaveLength(0);
  });

  it("should have no events", () => {
    expect(path.events).toHaveLength(0);
  });

  it("should not be able to walk anywhere", async () => {
    let walked: any = false;
    await path.walk(() => {
      walked = true;
    });
    expect(walked).toBeFalsy();
  });

  it("should not be complete", async () => {
    expect(await path.isComplete()).toBeFalsy();
  });
});
