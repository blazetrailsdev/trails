import { describe, it, expect } from "vitest";
import { IntegerType } from "@blazetrails/activemodel";
import { Text } from "../../../../lib/type/text.js";
import { DateTime } from "../../../../lib/type/date-time.js";
import { Array as OIDArray } from "../../../../lib/connection-adapters/postgresql/oid/array.js";
import { RangeType } from "../../../../lib/connection-adapters/postgresql/oid/range.js";

describe("PostgreSQL OID cast type equality", () => {
  it("Array compares its subtype and delimiter", () => {
    expect(
      new OIDArray(new IntegerType() as never).equals(new OIDArray(new IntegerType() as never)),
    ).toBe(true);
    expect(new OIDArray(new IntegerType() as never).equals(new OIDArray(new Text() as never))).toBe(
      false,
    );
    expect(
      new OIDArray(new DateTime({ timezone: "utc" }) as never).equals(
        new OIDArray(new DateTime({ timezone: "local" }) as never),
      ),
    ).toBe(false);
    expect(
      new OIDArray(new IntegerType() as never, ";").equals(
        new OIDArray(new IntegerType() as never),
      ),
    ).toBe(false);
  });

  it("Range compares its subtype and type", () => {
    const utc = new DateTime({ timezone: "utc" });
    expect(
      new RangeType(utc as never, "tsrange").equals(new RangeType(utc as never, "tsrange")),
    ).toBe(true);
    expect(
      new RangeType(utc as never, "tsrange").equals(
        new RangeType(new DateTime({ timezone: "local" }) as never, "tsrange"),
      ),
    ).toBe(false);
    expect(
      new RangeType(utc as never, "tsrange").equals(new RangeType(utc as never, "tstzrange")),
    ).toBe(false);
  });
});
