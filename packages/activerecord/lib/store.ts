import { ConfigurationError } from "./errors.js";
import type { AbstractModel, Base } from "./base.js";
import {
  HashWithIndifferentAccess,
  isPlainObject,
  withIndifferentAccess,
} from "@blazetrails/activesupport";
import { buildColumnSerializer } from "./attribute-methods/serialization.js";
import { YAMLColumn, type YamlColumnOptions } from "./coders/yaml-column.js";
import { type Hash, block, hashAref, hashAset, update } from "@blazetrails/ruby-compat/hash";
import { include, reopenable } from "@blazetrails/ruby-compat/include";
import {
  rbClassSuperclass,
  rbFSend,
  rbModDefineMethod,
  rbObjRespondTo,
  rtest,
  toS,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { ActiveRecord } from "./namespaces.js";

interface CoderLike {
  dump(v: unknown): unknown;
  load(v: unknown): unknown;
}

type ClassLike = NonNullable<ConstructorParameters<typeof YAMLColumn>[1]>;

export class IndifferentCoder {
  private readonly coder: CoderLike;

  constructor(attrName: string, coderOrClassName?: CoderLike | ClassLike | null) {
    this.coder =
      typeof (coderOrClassName as CoderLike | null)?.load === "function" &&
      typeof (coderOrClassName as CoderLike | null)?.dump === "function"
        ? (coderOrClassName as CoderLike)
        : new YAMLColumn(attrName, (coderOrClassName ?? Object) as ClassLike);
  }

  dump(obj: unknown): unknown {
    return this.coder.dump(asRegularHash(obj));
  }

  load(yaml: unknown): HashWithIndifferentAccess<unknown> {
    return asIndifferentHash(this.coder.load(rtest(yaml) ? yaml : ""));
  }
}

const _storedAttributes = new WeakMap<AbstractModel, Record<string, string[]>>();

const _storeAccessorsModules = new WeakMap<AbstractModel, object>();

function _storeAccessorsModule(this: AbstractModel): object {
  let mod = _storeAccessorsModules.get(this);
  if (!mod) {
    mod = Object.defineProperty({}, reopenable, { value: true });
    include(this, mod);
    _storeAccessorsModules.set(this, mod);
  }
  return mod;
}

export function localStoredAttributes(this: AbstractModel): Record<string, string[]> | undefined {
  return _storedAttributes.get(this);
}

export function storedAttributes(this: AbstractModel): Record<string, string[]> {
  const superclass = rbClassSuperclass(this);
  const parent: Record<string, string[]> = rbObjRespondTo(superclass, "storedAttributes")
    ? superclass!.storedAttributes()
    : {};
  if (localStoredAttributes.call(this)) {
    update(
      parent,
      localStoredAttributes.call(this)!,
      block((_k: string, a: string[], b: string[]) => [...new Set([...a, ...b])]),
    );
  }
  return parent;
}

export class HashAccessor {
  static get(storeObject: unknown, key: string): unknown {
    if (rtest(storeObject)) {
      return hashAref(storeObject as Record<string, unknown>, key);
    }
    return null;
  }

  static read(object: Base, attribute: string, key: string): unknown {
    const storeObject = this.prepare(object, attribute);
    return hashAref(storeObject, key);
  }

  static write(object: Base, attribute: string, key: string, value: unknown): void {
    const storeObject = this.prepare(object, attribute);
    if (!rbEqual(value, hashAref(storeObject, key))) hashAset(storeObject, key, value);
  }

  static prepare(object: Base, attribute: string): Record<string, unknown> {
    let storeObject = rbFSend(object, attribute) as Record<string, unknown> | null;

    if (storeObject == null) {
      storeObject = {};
      rbFSend(object, `${attribute}=`, storeObject);
    }

    return storeObject;
  }
}

export class StringKeyedHashAccessor extends HashAccessor {
  static override get(storeObject: unknown, key: unknown): unknown {
    return super.get(storeObject, toS(key));
  }

  static override read(object: Base, attribute: string, key: unknown): unknown {
    return super.read(object, attribute, toS(key));
  }

  static override write(object: Base, attribute: string, key: unknown, value: unknown): void {
    super.write(object, attribute, toS(key), value);
  }
}

export class IndifferentHashAccessor extends HashAccessor {
  static override prepare(object: Base, attribute: string): Record<string, unknown> {
    let storeObject = rbFSend(object, attribute);

    if (!(storeObject instanceof HashWithIndifferentAccess)) {
      storeObject = asIndifferentHash(storeObject);
      rbFSend(object, `${attribute}=`, storeObject);
    }

    return storeObject as Record<string, unknown>;
  }
}

interface StoreAccessorOptions {
  prefix?: boolean | string;
  suffix?: boolean | string;
}

type StoreAccessorArgs =
  Array<string | string[]> | [...keys: Array<string | string[]>, options: StoreAccessorOptions];

export interface StoreOptions {
  accessors?: string[];
  prefix?: boolean | string;
  suffix?: boolean | string;
  coder?: unknown;
  yaml?: YamlColumnOptions;
}

function storeAccessor(
  this: AbstractModel,
  storeAttribute: string,
  ...args: StoreAccessorArgs
): void {
  let prefix: boolean | string | null = null;
  let suffix: boolean | string | null = null;
  const last = args[args.length - 1];
  if (last !== null && typeof last === "object" && !Array.isArray(last)) {
    args.pop();
    prefix = last.prefix ?? null;
    suffix = last.suffix ?? null;
  }
  const keys = (args as Array<string | string[]>).flat(Infinity) as string[];

  const accessorPrefix =
    typeof prefix === "string" ? `${prefix}_` : prefix === true ? `${storeAttribute}_` : "";
  const accessorSuffix =
    typeof suffix === "string" ? `_${suffix}` : suffix === true ? `_${storeAttribute}` : "";

  const mod = this._storeAccessorsModule();
  for (const key of keys) {
    const accessorKey = `${accessorPrefix}${key}${accessorSuffix}`;

    rbModDefineMethod(mod, accessorKey, {
      set: function (this: Base, value: unknown) {
        this.writeStoreAttribute(storeAttribute, key, value);
      },
      get: function (this: Base) {
        return this.readStoreAttribute(storeAttribute, key);
      },
    });

    const cap = accessorKey.charAt(0).toUpperCase() + accessorKey.slice(1);

    rbModDefineMethod(mod, `${accessorKey}Changed`, function (this: Base & StoreDirtyHost) {
      if (!this.attributeChanged(storeAttribute)) return false;
      const [prevStore, newStore] = this.changes.get(storeAttribute)!;
      const accessor = this.storeAccessorFor(storeAttribute);
      return !rbEqual(accessor.get(prevStore, key), accessor.get(newStore, key));
    });
    rbModDefineMethod(mod, `${accessorKey}Change`, function (this: Base & StoreDirtyHost) {
      if (!this.attributeChanged(storeAttribute)) return null;
      const [prevStore, newStore] = this.changes.get(storeAttribute)!;
      const accessor = this.storeAccessorFor(storeAttribute);
      const [prevValue, newValue] = [accessor.get(prevStore, key), accessor.get(newStore, key)];
      return rbEqual(prevValue, newValue) ? null : [prevValue, newValue];
    });
    rbModDefineMethod(mod, `${accessorKey}Was`, function (this: Base & StoreDirtyHost) {
      if (!this.attributeChanged(storeAttribute)) return null;
      const [prevStore, _newStore] = this.changes.get(storeAttribute)!;
      const accessor = this.storeAccessorFor(storeAttribute);
      return accessor.get(prevStore, key);
    });
    rbModDefineMethod(mod, `isSavedChangeTo${cap}`, function (this: Base & StoreDirtyHost) {
      if (!this.isSavedChangeToAttribute(storeAttribute)) return false;
      const [prevStore, newStore] = this.savedChanges.get(storeAttribute)!;
      const accessor = this.storeAccessorFor(storeAttribute);
      return !rbEqual(accessor.get(prevStore, key), accessor.get(newStore, key));
    });
    rbModDefineMethod(mod, `savedChangeTo${cap}`, function (this: Base & StoreDirtyHost) {
      if (!this.isSavedChangeToAttribute(storeAttribute)) return null;
      const [prevStore, newStore] = this.savedChanges.get(storeAttribute)!;
      const accessor = this.storeAccessorFor(storeAttribute);
      const [prevValue, newValue] = [accessor.get(prevStore, key), accessor.get(newStore, key)];
      return rbEqual(prevValue, newValue) ? null : [prevValue, newValue];
    });
    rbModDefineMethod(mod, `${accessorKey}BeforeLastSave`, function (this: Base & StoreDirtyHost) {
      if (!this.isSavedChangeToAttribute(storeAttribute)) return null;
      const [prevStore, _newStore] = this.savedChanges.get(storeAttribute)!;
      const accessor = this.storeAccessorFor(storeAttribute);
      return accessor.get(prevStore, key);
    });
  }

  let localStored = this.localStoredAttributes();
  if (!localStored) {
    localStored = {};
    _storedAttributes.set(this, localStored);
  }
  localStored[storeAttribute] ??= [];
  localStored[storeAttribute] = [...new Set([...localStored[storeAttribute], ...keys])];
}

interface StoreDirtyHost {
  attributeChanged(name: string): boolean;
  isSavedChangeToAttribute(name: string): boolean;
  changes: HashWithIndifferentAccess<[unknown, unknown]>;
  savedChanges: Hash<string, [unknown, unknown]>;
}

function store(this: AbstractModel, storeAttribute: string, options: StoreOptions = {}): void {
  const coder = buildColumnSerializer(storeAttribute, options.coder, Object, options.yaml);
  this.serialize(storeAttribute, {
    coder: new IndifferentCoder(storeAttribute, coder as CoderLike | null),
  });

  if (options.accessors !== undefined) {
    this.storeAccessor(storeAttribute, options.accessors, {
      prefix: options.prefix,
      suffix: options.suffix,
    });
  }
}

export const ClassMethods = {
  store,
  storeAccessor,
  _storeAccessorsModule,
};

/** @internal */
export function storeAccessorFor(this: Base, storeAttribute: string): typeof HashAccessor {
  const type = this.typeForAttribute(storeAttribute) as { accessor?: () => unknown };
  if (typeof type?.accessor !== "function") {
    throw new ConfigurationError(
      `the column '${storeAttribute}' has not been configured as a store. ` +
        `Please make sure the column is declared serializable via 'ActiveRecord.store' or, ` +
        `if your database supports it, use a structured column type like hstore or json.`,
    );
  }
  return type.accessor() as typeof HashAccessor;
}

export function readStoreAttribute(this: Base, storeAttribute: string, key: string): unknown {
  const accessor = this.storeAccessorFor(storeAttribute);
  return accessor.read(this, storeAttribute, key);
}

export function writeStoreAttribute(
  this: Base,
  storeAttribute: string,
  key: string,
  value: unknown,
): void {
  const accessor = this.storeAccessorFor(storeAttribute);
  accessor.write(this, storeAttribute, key, value);
}

/** @internal */
function asRegularHash(obj: unknown): unknown {
  if (typeof (obj as { toHash?: unknown } | null | undefined)?.toHash === "function") {
    return (obj as { toHash(): unknown }).toHash();
  }
  return isPlainObject(obj) ? obj : {};
}

export function asIndifferentHash(obj: unknown): HashWithIndifferentAccess<unknown> {
  if (obj instanceof HashWithIndifferentAccess) return obj;
  if (obj !== null && obj !== undefined && typeof obj === "object" && !Array.isArray(obj)) {
    return withIndifferentAccess(obj as Record<string, unknown>);
  }
  return new HashWithIndifferentAccess();
}

export const Store = {
  ClassMethods,
  HashAccessor,
  IndifferentCoder,
  IndifferentHashAccessor,
  StringKeyedHashAccessor,
  readStoreAttribute,
  writeStoreAttribute,
  storeAccessorFor,
};

ActiveRecord.Store = Store;
