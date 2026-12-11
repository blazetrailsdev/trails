import { afterEach, beforeEach, describe, it } from "vitest";
import {
  assert,
  assertEqual,
  assertNoDifference,
  assertNot,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError, rbInspect, constSet, TopLevel } from "@blazetrails/ruby-compat";
import { ActiveJob } from "../lib/namespaces.js";
import { ObjectSerializer } from "../lib/serializers/object-serializer.js";
import type { SerializerLike } from "../lib/namespaces.js";
import { assertDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import { deprecator } from "../lib/deprecator.js";
import "./helper.js";

class SerializersTest {
  static toString(): string {
    return "SerializersTest";
  }
}
constSet(TopLevel, "SerializersTest", SerializersTest);

class DummyValueObject {
  value: unknown;

  constructor(value: unknown) {
    this.value = value;
  }

  equals(other: DummyValueObject): boolean {
    return this.value === other.value;
  }
}
constSet(SerializersTest, "DummyValueObject", DummyValueObject);

class DummySerializer extends ObjectSerializer {
  serialize(object: DummyValueObject): Record<string, unknown> {
    return super.serialize({ value: object.value });
  }

  deserialize(hash: Record<string, unknown>): DummyValueObject {
    return new DummyValueObject(hash["value"]);
  }

  klass(): typeof DummyValueObject {
    return DummyValueObject;
  }
}
constSet(SerializersTest, "DummySerializer", DummySerializer);

class TestSerializerWithoutKlass extends ObjectSerializer {}
constSet(SerializersTest, "TestSerializerWithoutKlass", TestSerializerWithoutKlass);

describe("SerializersTest", () => {
  let valueObject: DummyValueObject;
  let originalSerializers: Set<SerializerLike>;

  beforeEach(() => {
    valueObject = new DummyValueObject(123);
    originalSerializers = ActiveJob.Serializers.serializers();
  });

  afterEach(() => {
    ActiveJob.Serializers.setSerializers(originalSerializers);
  });

  it("can't serialize unknown object", async () => {
    await assertRaises([ActiveJob.SerializationError], {}, () => {
      ActiveJob.Serializers.serialize(valueObject);
    });
  });

  it("will serialize objects with serializers registered", () => {
    ActiveJob.Serializers.addSerializers(DummySerializer);

    assertEqual(
      { _aj_serialized: "SerializersTest::DummySerializer", value: 123 },
      ActiveJob.Serializers.serialize(valueObject),
    );
  });

  it("won't deserialize unknown hash", async () => {
    const hash = { _dummy_serializer: 123, _aj_symbol_keys: [] };
    const error = await assertRaises([ArgumentError], {}, () => {
      ActiveJob.Serializers.deserialize(hash);
    });
    assertEqual(
      `Serializer name is not present in the argument: ${rbInspect({ _dummy_serializer: 123, _aj_symbol_keys: [] })}`,
      error.message,
    );
  });

  it("won't deserialize unknown serializer", async () => {
    const hash = { _aj_serialized: "DoNotExist", value: 123 };
    const error = await assertRaises([ArgumentError], {}, () => {
      ActiveJob.Serializers.deserialize(hash);
    });
    assertEqual("Serializer DoNotExist is not known", error.message);
  });

  it("will deserialize known serialized objects", () => {
    ActiveJob.Serializers.addSerializers(DummySerializer);
    const hash = { _aj_serialized: "SerializersTest::DummySerializer", value: 123 };
    assertEqual(new DummyValueObject(123), ActiveJob.Serializers.deserialize(hash));
  });

  it("resets serializers when directly setting", () => {
    class DummySerializerAlt extends DummySerializer {
      klass(): typeof DummyValueObject {
        return DummySerializer as never;
      }
    }
    ActiveJob.Serializers.addSerializers(DummySerializer);
    ActiveJob.Serializers.setSerializers([DummySerializerAlt]);
    assert(ActiveJob.Serializers.serializers().has(DummySerializerAlt.instance()));
    assertNot(ActiveJob.Serializers.serializers().has(DummySerializer.instance()));
  });

  it("adds new serializer", () => {
    ActiveJob.Serializers.addSerializers(DummySerializer);
    assert(ActiveJob.Serializers.serializers().has(DummySerializer.instance()));
  });

  it("can't add serializer with the same key twice", async () => {
    ActiveJob.Serializers.addSerializers(DummySerializer);
    await assertNoDifference(
      () => ActiveJob.Serializers.serializers().size,
      null,
      () => {
        ActiveJob.Serializers.addSerializers(DummySerializer);
      },
    );
  });

  it("raises a deprecation warning if the klass method doesn't exist", async () => {
    const expectedMessage =
      "TestSerializerWithoutKlass should implement a public #klass method. This will raise an error in Rails 8.2";

    await assertDeprecated(expectedMessage, deprecator(), () => {
      ActiveJob.Serializers.addSerializers(TestSerializerWithoutKlass);
    });
  });
});
