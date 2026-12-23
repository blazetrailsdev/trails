import "./helper.js";
import { afterEach, describe, expect, it } from "vitest";
import { resetConstants, TopLevel, constSet } from "@blazetrails/ruby-compat";
import { GlobalID } from "../lib/global-id.js";
import { Locator, type LocatorModel } from "../lib/locator.js";

class MixedIdModel {
  static primaryKey: string[] = ["tenant", "key"];
  constructor(public id: string | string[]) {}
  static async find(): Promise<MixedIdModel[]> {
    return [new MixedIdModel(["a", "b"]), new MixedIdModel("a,b")];
  }
}

describe("Locator (trails)", () => {
  afterEach(() => resetConstants());

  it("use without a locator or a block raises", () => {
    expect(() => Locator.use("app")).toThrow(
      "No locator provided. Pass a block or an object that responds to #locate.",
    );
  });

  it("locate_many keeps a composite id distinct from its String spelling", async () => {
    constSet(TopLevel, "MixedIdModel", MixedIdModel as unknown as LocatorModel);
    const composite = GlobalID.create(new MixedIdModel(["a", "b"]), { app: "bcx" });
    const scalar = GlobalID.create(new MixedIdModel("a,b"), { app: "bcx" });
    const located = (await Locator.locateMany([composite, scalar])) as MixedIdModel[];
    expect(located.map((record) => record.id)).toStrictEqual([["a", "b"], "a,b"]);
  });
});
