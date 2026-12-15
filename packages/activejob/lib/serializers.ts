import { safeConstantize, squish } from "@blazetrails/activesupport";
import { rbClassInheritedP } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import {
  rbInspect,
  rbModName,
  rbObjClass,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { SerializationError } from "./arguments.js";
import { ActiveJob, Serializers, type SerializerLike } from "./namespaces.js";
import { deprecator } from "./deprecator.js";
import { ObjectSerializer } from "./serializers/object-serializer.js";
import { SymbolSerializer } from "./serializers/symbol-serializer.js";
import { DurationSerializer } from "./serializers/duration-serializer.js";
import { DateTimeSerializer } from "./serializers/date-time-serializer.js";
import { DateSerializer } from "./serializers/date-serializer.js";
import { TimeWithZoneSerializer } from "./serializers/time-with-zone-serializer.js";
import { TimeSerializer } from "./serializers/time-serializer.js";
import { ModuleSerializer } from "./serializers/module-serializer.js";
import { RangeSerializer } from "./serializers/range-serializer.js";
import { BigDecimalSerializer } from "./serializers/big-decimal-serializer.js";
import "./serializers/action-controller-parameters-serializer.js";

Serializers.autoload("ObjectSerializer");
Serializers.autoload("TimeObjectSerializer");
Serializers.autoload("SymbolSerializer");
Serializers.autoload("DurationSerializer");
Serializers.autoload("DateTimeSerializer");
Serializers.autoload("DateSerializer");
Serializers.autoload("TimeWithZoneSerializer");
Serializers.autoload("TimeSerializer");
Serializers.autoload("ModuleSerializer");
Serializers.autoload("RangeSerializer");
Serializers.autoload("BigDecimalSerializer");
Serializers.autoload("ActionControllerParametersSerializer");

Serializers._serializers = new Set();
Serializers._serializersIndex = new Map();

export function serialize(argument: unknown): unknown {
  const serializer =
    Serializers._serializersIndex.get(rbObjClass(argument)) ??
    [...serializers()].find((s) => s.isSerialize(argument));
  if (!serializer) {
    throw new SerializationError(`Unsupported argument type: ${rbModName(rbObjClass(argument))}`);
  }
  return serializer.serialize(argument);
}

export function deserialize(argument: Record<string, unknown> | Map<string, unknown>): unknown {
  const serializerName = hashAref(argument, Serializers.OBJECT_SERIALIZER_KEY);
  if (!rtest(serializerName)) {
    throw new ArgumentError(
      `Serializer name is not present in the argument: ${rbInspect(argument)}`,
    );
  }

  const serializer = safeConstantize(serializerName as string) as SerializerLike | null;
  if (serializer == null) throw new ArgumentError(`Serializer ${serializerName} is not known`);

  return serializer.deserialize(argument);
}

export function serializers(): Set<SerializerLike> {
  return Serializers._serializers;
}

export function setSerializers(serializers: Iterable<SerializerLike>): Set<SerializerLike> {
  Serializers._serializersIndex.clear();
  Serializers._serializers = new Set();
  return addNewSerializers([...serializers]);
}

export function addSerializers(
  ...newSerializers: (SerializerLike | SerializerLike[])[]
): Set<SerializerLike> {
  newSerializers = newSerializers.flat();
  return addNewSerializers(newSerializers as SerializerLike[]);
}

/** @internal */
function addNewSerializers(newSerializers: SerializerLike[]): Set<SerializerLike> {
  newSerializers = newSerializers.map((s) => {
    if (
      typeof s === "function" &&
      s !== ObjectSerializer &&
      rbClassInheritedP(s, ObjectSerializer) === true
    ) {
      return (s as unknown as typeof ObjectSerializer).instance();
    } else {
      return s;
    }
  });

  Serializers._serializers = new Set([...Serializers._serializers, ...newSerializers]);
  indexSerializers(newSerializers);
  return Serializers._serializers;
}

/** @internal */
function indexSerializers(newSerializers: SerializerLike[]): void {
  for (const s of newSerializers) {
    if (rbObjRespondTo(s, "klass")) {
      Serializers._serializersIndex.set(s.klass!(), s);
    } else {
      deprecator().warn(
        squish(`${rbModName(rbObjClass(s))} should implement a public #klass method.
          This will raise an error in Rails 8.2.`),
      );
    }
  }
}

Object.assign(Serializers, { serialize, deserialize, serializers, setSerializers, addSerializers });

addSerializers(
  SymbolSerializer.instance(),
  DurationSerializer.instance(),
  DateTimeSerializer.instance(),
  DateSerializer.instance(),
  TimeWithZoneSerializer.instance(),
  TimeSerializer.instance(),
  ModuleSerializer.instance(),
  RangeSerializer.instance(),
  BigDecimalSerializer.instance(),
);
ActiveJob.Serializers = Serializers;
export { Serializers };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Serializers, null, "ActiveJob::Serializers"]]);
