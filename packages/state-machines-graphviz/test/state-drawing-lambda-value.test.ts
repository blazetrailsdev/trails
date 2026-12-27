import { attribute, drawState } from "./test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { NodeModel } from "ts-graphviz";

describe("StateMachines::Graph", () => {
  let node: NodeModel | undefined;

  beforeEach(async () => {
    node = (await drawState({ value: () => null }, { ignite: false })).getNode("parked");
  });

  it("should have a node", () => {
    expect(node).toBeTruthy();
  });

  it("should use description as label", () => {
    expect(attribute(node, "label")).toBe("parked (*)");
  });
});
