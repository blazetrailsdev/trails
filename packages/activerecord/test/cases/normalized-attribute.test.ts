import { describe, it, expect, beforeEach } from "vitest";
import { Time as RubyTime } from "@blazetrails/date";
import { presence, titleize } from "@blazetrails/activesupport";
import { Base } from "../../lib/base.js";
import { Aircraft } from "../models/aircraft.js";
import { fixtures } from "../support/use-fixtures.js";

function noon(time: RubyTime): RubyTime {
  const utc = time.getutc();
  return RubyTime.utc(utc.year, utc.mon, utc.mday, 12, 0, 0);
}

class NormalizedAdminUser extends Base {
  declare json_options: Record<string, unknown>;

  static {
    this.tableName = "admin_users";

    this.attribute("json_options", "json");

    this.normalizes("json_options", {
      with: (options: unknown) =>
        Object.fromEntries(
          Object.entries(options as Record<string, unknown>).map(([k, v]) => [k.toLowerCase(), v]),
        ),
    });
  }
}

class NormalizedAircraft extends Aircraft {
  declare manufactured_at: any;
  declare name: any;
  declare validated_name: string | undefined;

  static {
    this.normalizes("name", {
      with: (name: unknown) => {
        const present = presence(name as string | null);
        return present ? titleize(present) : present;
      },
    });
    this.normalizes("manufactured_at", {
      with: (time: unknown) => noon(time as RubyTime),
    });
    this.validate(function (this: NormalizedAircraft) {
      this.validated_name = this.name as string;
    });
  }
}

describe("NormalizedAttributeTest", () => {
  fixtures([]);

  let time: RubyTime;
  let aircraft: NormalizedAircraft;

  beforeEach(async () => {
    time = RubyTime.utc(1999, 12, 31, 12, 34, 56);
    aircraft = await NormalizedAircraft.createBang({
      name: "fly HIGH",
      manufactured_at: time,
    });
  });

  it("normalizes value from create", () => {
    expect(aircraft.name).toBe("Fly High");
  });

  it("normalizes value from update", async () => {
    await aircraft.updateBang({ name: "fly HIGHER" });
    expect(aircraft.name).toBe("Fly Higher");
  });

  it("does not automatically normalize value from database", async () => {
    const created = await Aircraft.create({ name: "NOT titlecase" });
    const fromDatabase = await NormalizedAircraft.find(created.id);
    expect(fromDatabase.name).toBe("NOT titlecase");
  });

  it("finds record by normalized value", async () => {
    expect(aircraft.manufactured_at).toEqual(noon(time));
    const found = await NormalizedAircraft.findBy({ manufactured_at: time.getutc().xmlschema() });
    expect(found!.id).toBe(aircraft.id);
  });

  it("uses the same query when finding record by nil and normalized nil values", () => {
    expect(NormalizedAircraft.where({ name: null }).toSql()).toBe(
      NormalizedAircraft.where({ name: "" }).toSql(),
    );
  });

  it("normalizes json attribute changed in place after loading from database", async () => {
    const adminUser = await NormalizedAdminUser.find(
      (await NormalizedAdminUser.createBang({ json_options: { FOO: "bar" } })).id,
    );
    adminUser.json_options["BAZ"] = "qux";

    await adminUser.validate();

    expect(adminUser.json_options).toEqual({ foo: "bar", baz: "qux" });
  });

  it("minimizes number of times normalization is applied", async () => {
    const CountApplied = class extends Aircraft {};
    CountApplied.normalizes("name", { with: (name: unknown) => succ(name as string) });

    const counted = await CountApplied.createBang({ name: "0" });
    expect(counted.name).toBe("1");

    counted.name = "0";
    expect(counted.name).toBe("1");
    await counted.save();
    expect(counted.name).toBe("1");

    counted._attributes.writeCastValue("name", "0");
    expect(counted.name).toBe("0");
    await counted.save();
    expect(counted.name).toBe("1");
  });
});

function succ(value: string): string {
  return String(Number(value) + 1);
}
