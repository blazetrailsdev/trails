import {
  HashWithIndifferentAccess,
  runLoadHooks,
  transformKeys,
  withIndifferentAccess,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toH } from "@blazetrails/ruby-compat/array";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { Exception, excSetupMessage } from "@blazetrails/ruby-compat/exception";
import {
  Hash,
  eachKey,
  eachPair,
  hasKey,
  hashAref,
  hashAset,
  hashDelete,
  rbHashSRuby2KeywordsHash,
  rbHashSRuby2KeywordsHashP,
  size,
  transformValues,
} from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import {
  rbCFloat,
  rbCInteger,
  rbCString,
  rbInspect,
  rbModName,
  rbObjClass,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { GlobalID, type GlobalIDModel, Locator, MissingModelIdError } from "@blazetrails/globalid";
import { ActiveJob, Serializers } from "./namespaces.js";
import "./serializers.js";

export class DeserializationError extends StandardError {
  constructor(errinfo: unknown) {
    super(`Error while trying to deserialize arguments: ${(errinfo as Error).message}`, {
      cause: errinfo,
    });
    this.name = "ActiveJob::DeserializationError";
    excSetBacktrace(this, excBacktrace(errinfo as Error));
  }
}
ActiveJob.DeserializationError = DeserializationError;

export class SerializationError extends ArgumentError {
  constructor(message?: string) {
    super(message);
    this.name = "ActiveJob::SerializationError";
  }
}
ActiveJob.SerializationError = SerializationError;

type Enumerable = Iterable<unknown> | Record<string, unknown>;

/** @inventedArm entries — PERMANENT */
export function serialize(arguments_: Enumerable): unknown[] {
  return Array.from(
    Symbol.iterator in Object(arguments_)
      ? (arguments_ as Iterable<unknown>)
      : Object.entries(arguments_),
    (argument) => serializeArgument(argument),
  );
}

/** @inventedArm entries — PERMANENT */
export async function deserialize(arguments_: Enumerable): Promise<unknown[]> {
  try {
    const deserialized: unknown[] = [];
    for (const argument of Symbol.iterator in Object(arguments_)
      ? (arguments_ as Iterable<unknown>)
      : Object.entries(arguments_))
      deserialized.push(await deserializeArgument(argument));
    return deserialized;
  } catch (error) {
    if (error instanceof Exception && !(error instanceof StandardError)) throw error;
    throw new DeserializationError(error);
  }
}

const GLOBALID_KEY = "_aj_globalid";
const SYMBOL_KEYS_KEY = "_aj_symbol_keys";
const RUBY2_KEYWORDS_KEY = "_aj_ruby2_keywords";
const WITH_INDIFFERENT_ACCESS_KEY = "_aj_hash_with_indifferent_access";

const RESERVED_KEYS = new Set<unknown>([
  GLOBALID_KEY,
  Symbol.for(GLOBALID_KEY),
  SYMBOL_KEYS_KEY,
  Symbol.for(SYMBOL_KEYS_KEY),
  RUBY2_KEYWORDS_KEY,
  Symbol.for(RUBY2_KEYWORDS_KEY),
  Serializers.OBJECT_SERIALIZER_KEY,
  Symbol.for(Serializers.OBJECT_SERIALIZER_KEY),
  WITH_INDIFFERENT_ACCESS_KEY,
  Symbol.for(WITH_INDIFFERENT_ACCESS_KEY),
]);

type AnyHash = Record<string, unknown> | Map<string, unknown>;

export function serializeArgument(argument: unknown): unknown {
  if (
    argument == null ||
    argument === true ||
    argument === false ||
    rbObjIsKindOf(argument, rbCInteger) ||
    rbObjIsKindOf(argument, rbCFloat)
  ) {
    return argument;
  } else if (rbObjIsKindOf(argument, rbCString)) {
    if (rbObjClass(argument) === rbCString) {
      return argument;
    } else {
      try {
        return Serializers.serialize(argument);
      } catch (error) {
        if (!(error instanceof SerializationError)) throw error;
        return argument;
      }
    }
  } else if (typeof argument === "symbol") {
    return {
      [Serializers.OBJECT_SERIALIZER_KEY]: "ActiveJob::Serializers::SymbolSerializer",
      value: argument.description,
    };
  } else if (rbObjIsKindOf(argument, GlobalID.Identification)) {
    return convertToGlobalIdHash(argument as GlobalIDModel);
  } else if (Array.isArray(argument)) {
    return argument.map((arg) => serializeArgument(arg));
  } else if (argument instanceof HashWithIndifferentAccess) {
    return serializeIndifferentHash(argument);
  } else if (rbObjIsKindOf(argument, Hash)) {
    const symbolKeys = (eachKey(argument as AnyHash) as unknown[])
      .filter((k) => typeof k === "symbol")
      .map((k) => k.description);
    const ajHashKey = rbHashSRuby2KeywordsHashP(argument) ? RUBY2_KEYWORDS_KEY : SYMBOL_KEYS_KEY;
    const result = serializeHash(argument as AnyHash);
    result[ajHashKey] = symbolKeys;
    return result;
  } else {
    return Serializers.serialize(argument);
  }
}

/** @internal */
async function deserializeArgument(argument: unknown): Promise<unknown> {
  if (
    argument == null ||
    argument === true ||
    argument === false ||
    rbObjIsKindOf(argument, rbCString) ||
    rbObjIsKindOf(argument, rbCInteger) ||
    rbObjIsKindOf(argument, rbCFloat)
  ) {
    return argument;
  } else if (Array.isArray(argument)) {
    const deserialized: unknown[] = [];
    for (const arg of argument) deserialized.push(await deserializeArgument(arg));
    return deserialized;
  } else if (rbObjIsKindOf(argument, Hash)) {
    if (isSerializedGlobalId(argument as AnyHash)) {
      return deserializeGlobalId(argument as AnyHash);
    } else if (isCustomSerialized(argument as AnyHash)) {
      return Serializers.deserialize(argument as Record<string, unknown>);
    } else {
      return deserializeHash(argument as AnyHash);
    }
  } else {
    throw new ArgumentError(`Can only deserialize primitive arguments: ${rbInspect(argument)}`);
  }
}

/** @internal */
function isSerializedGlobalId(hash: AnyHash): boolean {
  return size(hash) === 1 && hasKey(hash, GLOBALID_KEY);
}

/** @internal */
function deserializeGlobalId(hash: AnyHash): Promise<unknown> {
  return Locator.locate(hashAref(hash, GLOBALID_KEY) as string);
}

/** @internal */
function isCustomSerialized(hash: AnyHash): boolean {
  return hasKey(hash, Serializers.OBJECT_SERIALIZER_KEY);
}

/** @internal */
function serializeHash(argument: AnyHash): Record<string, unknown> {
  const hash: Record<string, unknown> = {};
  eachPair(argument, (key, value) => {
    hashAset(hash, serializeHashKey(key), serializeArgument(value));
  });
  return hash;
}

/** @internal */
async function deserializeHash(serializedHash: AnyHash): Promise<unknown> {
  let result: AnyHash | ReturnType<typeof transformSymbolKeys> = transformValues(
    serializedHash,
    (v) => v,
  );
  for (const key of eachKey(serializedHash)) {
    const v = hashAref(serializedHash, key);
    hashAset(result, key, await deserializeArgument(v));
  }
  let symbolKeys: unknown;
  if (rtest(hashDelete(result, WITH_INDIFFERENT_ACCESS_KEY))) {
    result = withIndifferentAccess(result as Record<string, unknown>);
  } else if (rtest((symbolKeys = hashDelete(result, SYMBOL_KEYS_KEY)))) {
    result = transformSymbolKeys(result as AnyHash, symbolKeys as string[]);
  } else if (rtest((symbolKeys = hashDelete(result, RUBY2_KEYWORDS_KEY)))) {
    result = transformSymbolKeys(result as AnyHash, symbolKeys as string[]);
    result = rbHashSRuby2KeywordsHash(result);
  }
  return result;
}

/** @internal */
function serializeHashKey(key: unknown): string {
  if (RESERVED_KEYS.has(key)) {
    throw new SerializationError(`Can't serialize a Hash with reserved key ${rbInspect(key)}`);
  } else if (typeof key === "string") {
    return key;
  } else if (typeof key === "symbol") {
    return key.description!;
  } else {
    throw new SerializationError(
      `Only string and symbol hash keys may be serialized as job arguments, but ${rbInspect(key)} is a ${rbModName(rbObjClass(key))}`,
    );
  }
}

/** @internal */
function serializeIndifferentHash(indifferentHash: AnyHash): Record<string, unknown> {
  const result = serializeHash(indifferentHash);
  result[WITH_INDIFFERENT_ACCESS_KEY] = true;
  return result;
}

/** @internal */
function transformSymbolKeys(
  hash: AnyHash,
  symbolKeys: string[],
): Record<string, unknown> | Map<string | symbol, unknown> {
  return transformKeys(toH(hash), (key: string): string | symbol => {
    if (symbolKeys.includes(key)) {
      return Symbol.for(key);
    } else {
      return key;
    }
  });
}

/** @internal */
function convertToGlobalIdHash(argument: GlobalIDModel): Record<string, unknown> {
  try {
    return {
      [GLOBALID_KEY]: (argument as GlobalIDModel & { toGlobalId(): GlobalID })
        .toGlobalId()
        .toString(),
    };
  } catch (error) {
    if (!(error instanceof MissingModelIdError)) throw error;
    throw excSetupMessage(
      new SerializationError(
        `Unable to serialize ${rbModName(rbObjClass(argument))} without an id. (Maybe you forgot to call save?)`,
      ),
      error,
    );
  }
}

export const Arguments = { serialize, serializeArgument, deserialize };
ActiveJob.Arguments = Arguments;

runLoadHooks("active_job_arguments", Arguments);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Arguments, null, "ActiveJob::Arguments"],
  [() => DeserializationError, null, "ActiveJob::DeserializationError"],
  [() => SerializationError, null, "ActiveJob::SerializationError"],
]);
