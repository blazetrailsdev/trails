import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { MachineCollection } from "@blazetrails/state-machines/machine-collection";

describe("MachineCollectionByDefaultTest", () => {
  let machines: any;

  beforeEach(() => {
    machines = new MachineCollection();
  });

  it("should not have any machines", () => {
    expect(machines).toHaveLength(0);
  });
});
