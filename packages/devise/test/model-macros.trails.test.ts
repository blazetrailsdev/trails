import { describe, expect, it } from "vitest";
import { devise } from "../lib/model-macros.js";

describe("the devise class macro's registration", () => {
  it("maps each module name to its interface and class methods", () => {
    const { interfaces, members, imports } = devise(["timeoutable", { timeoutIn: 5 }]);
    expect(interfaces).toEqual([
      { from: "@blazetrails/devise", name: "Devise.Models.Authenticatable" },
      { from: "@blazetrails/devise", name: "Devise.Models.Timeoutable" },
    ]);
    expect(members).toContainEqual({
      name: "timeoutIn",
      type: 'import("@blazetrails/devise").Devise.Models.Timeoutable.ClassMethods["timeoutIn"]',
      static: true,
    });
    expect(members.map(({ name }) => name)).not.toContain("maximumAttempts");
    expect(imports).toEqual([]);
  });

  it("leaves another package's module to that package", () => {
    expect(devise(["invitable", Symbol("unknown")])).toEqual(devise([]));
  });
});
