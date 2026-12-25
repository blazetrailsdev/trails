import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";

describe("TransitionCollectionEmptyWithBlockTest", () => {
  let transitions: any;

  beforeEach(() => {
    transitions = new TransitionCollection();
  });

  it("should raise exception if perform raises exception", async () => {
    await expect(
      (async () => {
        await transitions.perform(() => raise(new ArgumentError()));
      })(),
    ).rejects.toThrow(ArgumentError);
  });

  it("should use block result if non boolean", async () => {
    expect(await transitions.perform(() => 1)).toEqual(1);
  });

  it("should use block result if false", async () => {
    expect(await transitions.perform(() => false)).toBeFalsy();
  });

  it("should use block reslut if nil", async () => {
    expect(await transitions.perform(() => null)).toBeNull();
  });
});
