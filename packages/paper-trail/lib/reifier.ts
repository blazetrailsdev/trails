import { constantize, isBlank } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import { eachPair, hashAref, hashAset, keys } from "@blazetrails/ruby-compat/hash";
import { rbFSend, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { ObjectAttribute } from "./attribute-serializers/object-attribute.js";
import { PaperTrail } from "./namespaces.js";
import type { VersionRecord } from "./version-concern.js";

/** @noRailsEquivalent PERMANENT */
export interface ReifyOptions {
  versionAt?: unknown;
  markForDestruction?: boolean;
  hasOne?: boolean;
  hasMany?: boolean;
  belongsTo?: boolean;
  hasAndBelongsToMany?: boolean;
  unversionedAttributes?: "nil" | "preserve";
  dup?: boolean;
}

type Attrs = Map<string, unknown> | Record<string, unknown>;

type Model = Base & { constructor: typeof Base };

export const Reifier = {
  async reify(version: VersionRecord, options: ReifyOptions): Promise<Base> {
    options = applyDefaultsTo(options, version);
    const attrs = version.objectDeserialized() as Attrs;
    const model = await initModel(attrs, options, version);
    reifyAttributes(model, version, attrs);
    rbFSend(model, `${model.constructor.versionAssociationName}=`, version);
    return model;
  },
};

/** @internal */
function applyDefaultsTo(options: ReifyOptions, version: VersionRecord): ReifyOptions {
  return {
    versionAt: version.created_at,
    markForDestruction: false,
    hasOne: false,
    hasMany: false,
    belongsTo: false,
    hasAndBelongsToMany: false,
    unversionedAttributes: "nil",
    ...options,
  };
}

/**
 * @internal
 * @inventedArm loadSchema — PERMANENT
 */
async function initModel(
  attrs: Attrs,
  options: ReifyOptions,
  version: VersionRecord,
): Promise<Model> {
  const klass = versionReificationClass(version, attrs);
  await klass.loadSchema();

  const model = (
    options.dup === true || version.event === "destroy"
      ? new klass()
      : ((await version.item) ?? (await initModelByFindingItemId(klass, version)) ?? new klass())
  ) as Model;

  if (options.unversionedAttributes === "nil" && !model.isNewRecord()) {
    initUnversionedAttrs(attrs, model);
  }

  return model;
}

/** @internal */
function initModelByFindingItemId(
  klass: typeof Base,
  version: VersionRecord,
): Promise<Base | null> {
  return klass
    .unscoped()
    .where({ [klass.primaryKey as string]: version.item_id })
    .first();
}

/** @internal */
function initUnversionedAttrs(attrs: Attrs, model: Model): void {
  for (const k of model.attributeNames().filter((name) => !keys(attrs).includes(name))) {
    hashAset(attrs, k, null);
  }
}

/** @internal */
function reifyAttribute(k: string, v: unknown, model: Model, version: VersionRecord): void {
  if (model.hasAttribute(k)) {
    model.set(k, v);
  } else if (model.constructor.ignoredColumns.includes(rbObjAsString(k))) {
    return;
  } else if (rbObjRespondTo(model, `${k}=`)) {
    rbFSend(model, `${k}=`, v);
  } else if (version.logger) {
    version.logger.warn(
      `Attribute ${k} does not exist on ${version.item_type} (Version id: ${rbObjAsString(version.id)}).`,
    );
  }
}

/**
 * @internal
 * @missingRailsName class — PERMANENT
 */
function reifyAttributes(model: Model, version: VersionRecord, attrs: Attrs): void {
  new ObjectAttribute(model.constructor).deserialize(attrs);
  eachPair(attrs, (k, v) => {
    reifyAttribute(isSymbol(k) ? symbolToS(k) : k, v, model, version);
  });
}

/** @internal */
function versionReificationClass(version: VersionRecord, attrs: Attrs): typeof Base {
  const clazz = constantize(version.item_type) as typeof Base;
  const inheritanceColumnName = clazz.inheritanceColumn as string;
  const inherColValue = hashAref(attrs, inheritanceColumnName);
  if (isBlank(inherColValue)) return clazz;

  if (rbObjRespondTo(clazz, "stiClassFor")) {
    return clazz.stiClassFor(inherColValue as string);
  }

  return clazz.findStiClass(inherColValue as string);
}

PaperTrail.Reifier = Reifier;
