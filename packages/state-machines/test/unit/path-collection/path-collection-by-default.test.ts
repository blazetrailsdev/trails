import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { PathCollection } from "@blazetrails/state-machines/path-collection";

describe("PathCollectionByDefaultTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let paths: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked");
    object = new klass();
    object.state = "parked";
    paths = await PathCollection.new(object, machine);
  });

  it("should have an object", () => {
    expect(paths.object).toEqualRuby(object);
  });

  it("should have a machine", () => {
    expect(paths.machine).toEqualRuby(machine);
  });

  it("should have a from name", () => {
    expect(paths.fromName).toEqual("parked");
  });

  it("should not have a to name", () => {
    expect(paths.toName).toBeNull();
  });

  it("should have no from states", () => {
    expect(paths.fromStates).toHaveLength(0);
  });

  it("should have no to states", () => {
    expect(paths.toStates).toHaveLength(0);
  });

  it("should have no events", () => {
    expect(paths.events).toHaveLength(0);
  });

  it("should have no paths", () => {
    expect(paths).toHaveLength(0);
  });
});
