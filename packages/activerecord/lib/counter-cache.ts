import type { Base } from "./base.js";
import { ArgumentError } from "@blazetrails/activemodel";
import {
  classAttribute,
  extractOptionsBang,
  included,
  isPresent,
  kernelArray,
  wrap,
} from "@blazetrails/activesupport";
import { filterMap } from "@blazetrails/ruby-compat/enumerable";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rtest, toSym } from "@blazetrails/ruby-compat/object";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { ThroughReflection } from "./reflection.js";
import { type CounterCacheTouchOption, type TouchAllOptions } from "./timestamp.js";

export const CounterCache = {
  [included](base: object): void {
    classAttribute.call(base, "_counterCacheColumns", { instanceAccessor: false, default: [] });
    classAttribute.call(base, "counterCachedAssociationNames", {
      instanceWriter: false,
      default: [],
    });
  },
};

export async function incrementCounter(
  this: typeof Base,
  counterName: string,
  id: unknown,
  { by = 1, touch }: { by?: number; touch?: CounterCacheTouchOption } = {},
): Promise<number> {
  return this.updateCounters(id, { [counterName]: by, touch });
}

export async function decrementCounter(
  this: typeof Base,
  counterName: string,
  id: unknown,
  { by = 1, touch }: { by?: number; touch?: CounterCacheTouchOption } = {},
): Promise<number> {
  return this.updateCounters(id, { [counterName]: -by, touch });
}

export async function updateCounters(
  this: typeof Base,
  id: unknown | unknown[],
  counters: CounterCacheCounters,
): Promise<number> {
  if (this.isCompositePrimaryKey() && Array.isArray(id) && !Array.isArray(id[0])) id = [id];
  return this.unscoped()
    .whereBang(new Map([[this.primaryKey, id]]))
    .updateCounters(counters);
}

export type CounterCacheCounters = Record<string, number | CounterCacheTouchOption | undefined>;

export async function resetCounters(
  this: typeof Base,
  id: unknown,
  ...counters: [...counters: string[], options: { touch?: CounterCacheTouchOption }] | string[]
): Promise<true> {
  const { touch = null } = extractOptionsBang(counters) as { touch?: CounterCacheTouchOption };
  let ids: unknown[];
  if (this.isCompositePrimaryKey()) {
    ids = Array.isArray((id as unknown[])[0]) ? (id as unknown[][]) : [id];
    const types = (this.primaryKey as string[]).map((column) => this.typeForAttribute(column));
    ids = ids.map((idValue) => (idValue as unknown[]).map((id, i) => types[i].cast(id)));
  } else {
    ids = kernelArray(id);
    const type = this.typeForAttribute(this.primaryKey as string);
    ids = ids.map((id) => type.cast(id));
  }

  const updates = new Hash<unknown, Record<string, unknown>>((h, k) => {
    const v = {};
    h.set(k, v);
    return v;
  });

  for (let counterAssociation of counters as string[]) {
    let hasManyAssociation: any = this._reflectOnAssociation(counterAssociation);
    if (!rtest(hasManyAssociation)) {
      const hasMany = this.reflectOnAllAssociations("hasMany");
      hasManyAssociation = hasMany.find(
        (association) =>
          rtest(association.counterCacheColumn()) &&
          toSym(association.counterCacheColumn()) === toSym(counterAssociation),
      );
      if (rtest(hasManyAssociation)) counterAssociation = hasManyAssociation.pluralName;
    }
    if (!rtest(hasManyAssociation)) {
      throw new ArgumentError(`'${this.name}' has no association called '${counterAssociation}'`);
    }

    if (hasManyAssociation instanceof ThroughReflection) {
      hasManyAssociation = hasManyAssociation.throughReflection;
    }

    counterAssociation = toSym(counterAssociation);
    const foreignKey = String(hasManyAssociation.foreignKey());
    const childClass = hasManyAssociation.klass as typeof Base;
    const reflection = Object.values(childClass._reflections).find(
      (e) =>
        e.isBelongsTo() &&
        String(e.foreignKey()) === foreignKey &&
        isPresent(e.options.counterCache),
    )!;
    const counterName = reflection.counterCacheColumn()!;

    const counts = new Hash<unknown, number>();
    for (const [key, value] of (await this.unscoped()
      .joins(counterAssociation)
      .where(new Map([[this.primaryKey, ids]]))
      .group(...kernelArray(this.primaryKey))
      .count(":all")) as unknown as Map<unknown, number>) {
      counts.set(key, value);
    }

    for (const id of ids) {
      Object.assign(updates.get(id)!, { [counterName]: counts.get(id) ?? 0 });
    }
  }

  if (rtest(touch)) {
    let names: unknown;
    if (touch !== true) names = touch;
    names = wrap(names);
    const options = extractOptionsBang(names as unknown[]) as TouchAllOptions;
    const touchUpdates = await this.touchAttributesWithTime(...(names as string[]), options.time);

    for (const recordUpdates of updates.values()) {
      Object.assign(recordUpdates, touchUpdates);
    }
  }

  for (const [id, recordUpdates] of updates) {
    await this.unscoped()
      .where(new Map([[this.primaryKey, [id]]]))
      .updateAll(recordUpdates);
  }

  return true;
}

export function isCounterCacheColumn(this: typeof Base, name: string): boolean {
  return this._counterCacheColumns.includes(name);
}

export function loadSchemaBang(this: typeof Base): void {
  rbCallSuper(this, loadSchemaBang);

  const associationNames = filterMap(Object.entries(this._reflections), ([name, reflection]) => {
    if (!(reflection.isBelongsTo() && rtest(reflection.counterCacheColumn()))) return;

    return name;
  });

  this.counterCachedAssociationNames = [
    ...new Set([...this.counterCachedAssociationNames, ...associationNames]),
  ];
}

export const ClassMethods = {
  incrementCounter,
  decrementCounter,
  updateCounters,
  resetCounters,
  isCounterCacheColumn,
};

type InstanceCounterHost = {
  constructor: typeof Base;
  destroyedByAssociation: unknown;
  association(name: string): any;
  attributeNames(): string[];
};

/** @internal */
export async function _createRecord(
  this: InstanceCounterHost,
  attributeNames: string[] | undefined,
  superFn: (attributeNames: string[]) => Promise<unknown>,
): Promise<unknown> {
  attributeNames ??= this.attributeNames();
  const id = await superFn(attributeNames);
  for (const associationName of this.constructor.counterCachedAssociationNames) {
    await this.association(associationName).incrementCounters();
  }
  return id;
}

/** @internal */
export async function destroyRow(
  this: InstanceCounterHost,
  superFn: () => Promise<number>,
): Promise<number> {
  const affectedRows = await superFn();
  if (affectedRows > 0) {
    for (const associationName of this.constructor.counterCachedAssociationNames) {
      const association = this.association(associationName);
      const destroyedByAssociation = this.destroyedByAssociation as {
        foreignKey: () => unknown;
      } | null;
      if (
        !destroyedByAssociation ||
        !_foreignKeysEqual(destroyedByAssociation.foreignKey(), association.reflection.foreignKey())
      ) {
        await association.decrementCounters();
      }
    }
  }
  return affectedRows;
}

/** @internal */
export function _foreignKeysEqual(fkey1: unknown, fkey2: unknown): boolean {
  return (
    rbEqual(fkey1, fkey2) || rbEqual(kernelArray(fkey1).map(toSym), kernelArray(fkey2).map(toSym))
  );
}
