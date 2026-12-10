import { describe, expectTypeOf, it } from "vitest";
import { TopLevel } from "../lib/object.js";
import { constGet } from "../lib/variable.js";

declare module "../lib/classpath.js" {
  interface ConstantTable {
    "Typed::Post": typeof Date;
  }
}

class Admin {}

describe("constGet types a literal through ConstantTable", () => {
  it("answers the table's class for a literal on TopLevel", () => {
    const get = () => constGet(TopLevel, "Typed::Post");
    expectTypeOf(get).returns.toEqualTypeOf<typeof Date>();
  });

  it("answers the table's class for a ::-prefixed literal on any receiver", () => {
    const get = () => constGet(Admin, "::Typed::Post");
    expectTypeOf(get).returns.toEqualTypeOf<typeof Date>();
  });

  it("answers unknown for a non-literal name", () => {
    const get = () => constGet(TopLevel, "Typed::Post" as string);
    expectTypeOf(get).returns.toBeUnknown();
  });

  it("answers unknown for a nested receiver", () => {
    const get = () => constGet(Admin, "Typed::Post");
    expectTypeOf(get).returns.toBeUnknown();
  });
});
