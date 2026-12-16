import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";

import { ModelNaming, convertToModel, modelNameFromRecordOrClass } from "./model-naming.js";

export { convertToModel, modelNameFromRecordOrClass };

export const JOIN = "_";
export const NEW = "new";

export function domClass(recordOrClass: unknown, prefix: string | null = null): string {
  const singular = modelNameFromRecordOrClass(recordOrClass).paramKey;
  return prefix != null ? `${prefix}${JOIN}${singular}` : singular;
}

export function domId(recordOrClass: unknown, prefix: string | null = null): string {
  if (recordOrClass == null || recordOrClass === false) {
    throw new ArgumentError(
      `dom_id must be passed a record_or_class as the first argument, you passed ${rbInspect(recordOrClass)}`,
    );
  }

  const recordId =
    typeof recordOrClass === "function" ? undefined : recordKeyForDomId(recordOrClass);
  if (recordId != null) {
    return `${domClass(recordOrClass, prefix)}${JOIN}${recordId}`;
  } else {
    return domClass(recordOrClass, prefix ?? NEW);
  }
}

export function domTarget(...objects: unknown[]): string {
  objects = objects.map((object) => {
    if (typeof object === "string") {
      return object;
    } else if (typeof object === "function") {
      return domClass(object);
    } else {
      return domId(object);
    }
  });
  return objects.join(JOIN);
}

/** @internal */
export function recordKeyForDomId(record: unknown): string | null {
  const key = (convertToModel(record) as { toKey: () => unknown[] | null }).toKey();
  return key && key.every((k) => k != null && k !== false) ? key.join(JOIN) : null;
}

export const RecordIdentifier = {
  domClass,
  domId,
  domTarget,
  recordKeyForDomId,
};

extend(RecordIdentifier, RecordIdentifier);
extend(RecordIdentifier, ModelNaming);
include(RecordIdentifier, ModelNaming);
