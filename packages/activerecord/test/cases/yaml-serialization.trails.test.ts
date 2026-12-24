import { describe, it, expect } from "vitest";
import { Psych } from "@blazetrails/ruby-compat/psych";
import { rbFloatTypeP } from "@blazetrails/ruby-compat/numeric";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Time } from "@blazetrails/date";
import { TimeWithZone, TimeZone } from "@blazetrails/activesupport";
import { fixtures } from "../support/use-fixtures.js";
import { NumericData } from "../models/numeric-data.js";
import { Topic } from "../models/topic.js";
import { Value } from "../../lib/type/time.js";

describe("YAML of a cast attribute", () => {
  fixtures(["topics"]);

  it("dumps a whole float column and reads a Float back", async () => {
    const { id } = await NumericData.createBang({ temperature: 1 });
    const { temperature } = await NumericData.find(id);
    const yaml = Psych.dump({ temperature });
    expect(yaml).toBe("---\ntemperature: 1.0\n");
    const loaded = (Psych.safeLoad(yaml) as Map<string, unknown>).get("temperature");
    expect(rbFloatTypeP(loaded)).toBe(true);
    expect(Number(loaded)).toBe(1);
  });

  it("dumps a time column and reads it back", async () => {
    const { id } = await Topic.createBang({ bonus_time: "03:04:05" });
    const topic = await Topic.find(id);
    const value = Topic.typeForAttribute("bonus_time").serialize(topic.bonus_time) as Value;
    expect(value).toBeInstanceOf(Value);
    const loaded = Psych.unsafeLoad(Psych.dump({ bonus_time: value })) as Map<string, Value>;
    const time = loaded.get("bonus_time")!;
    expect(time).toBeInstanceOf(Value);
    expect(time.__getobj__()).not.toBeInstanceOf(Value);
    expect((time.__getobj__() as Time).equals(topic.bonus_time)).toBe(true);
  });

  it("dumps a Type::Time::Value over a Time as MRI does", () => {
    const value = new Value(Time.utc(2000, 1, 1, 3, 4, 5));
    const yaml = Psych.dump(value);
    expect(yaml).toBe(
      "--- !ruby/object:ActiveRecord::Type::Time::Value\n" +
        "delegate_dc_obj: 2000-01-01 03:04:05.000000000 Z\n",
    );
    const loaded = Psych.safeLoad(yaml, { permittedClasses: [Value, Time] }) as Value;
    expect(loaded).toBeInstanceOf(Value);
    expect((loaded.__getobj__() as Time).equals(value.__getobj__())).toBe(true);
  });

  it("dumps a Type::Time::Value over a TimeWithZone as MRI does", () => {
    const value = new Value(
      new TimeWithZone(Time.utc(2000, 1, 1, 3, 4, 5), TimeZone.find("UTC") as TimeZone),
    );
    const yaml = Psych.dump(value);
    expect(yaml).toBe(
      "--- !ruby/object:ActiveRecord::Type::Time::Value\n" +
        "utc: &1 2000-01-01 03:04:05.000000000 Z\n" +
        "zone: !ruby/object:ActiveSupport::TimeZone\n" +
        "  name: Etc/UTC\n" +
        "time: *1\n",
    );
    const loaded = Psych.safeLoad(yaml, {
      permittedClasses: [Value, Time, TimeWithZone, TimeZone],
      aliases: true,
    }) as Value;
    expect(loaded).toBeInstanceOf(Value);
    expect(() => loaded.__getobj__()).toThrow(new ArgumentError("not delegated"));
  });
});
