import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { ActiveJob } from "../lib/namespaces.js";
import type { SerializerLike } from "../lib/namespaces.js";
import { ObjectSerializer } from "../lib/serializers/object-serializer.js";
import { deserialize, serialize } from "../lib/arguments.js";
import "./helper.js";

const log: string[] = [];

class Slow {
  constructor(readonly value: unknown) {}
}

class SlowSerializer extends ObjectSerializer {
  serialize(object: Slow): Record<string, unknown> {
    return super.serialize({ value: object.value });
  }

  async deserialize(hash: Record<string, unknown>): Promise<Slow> {
    log.push(`start ${String(hash["value"])}`);
    await new Promise((resolve) => setTimeout(resolve, 1));
    log.push(`end ${String(hash["value"])}`);
    return new Slow(hash["value"]);
  }

  klass(): typeof Slow {
    return Slow;
  }
}

constSet(TopLevel, "SlowSerializer", SlowSerializer);

describe("ActiveJob::Arguments", () => {
  let original: Set<SerializerLike>;

  beforeEach(() => {
    log.length = 0;
    original = new Set(ActiveJob.Serializers.serializers());
    ActiveJob.Serializers.addSerializers(SlowSerializer);
  });

  afterEach(() => {
    ActiveJob.Serializers.setSerializers(original);
  });

  it("deserializes arguments one at a time, as Rails' map does", async () => {
    await deserialize(serialize([new Slow("a"), [new Slow("b"), new Slow("c")]]));
    expect(log).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
  });

  it("deserializes a hash's values one at a time, as Rails' transform_values does", async () => {
    await deserialize(serialize([{ first: new Slow("a"), second: new Slow("b") }]));
    expect(log).toEqual(["start a", "end a", "start b", "end b"]);
  });
});
