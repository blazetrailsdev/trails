import { isPlainObject } from "@blazetrails/activesupport";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjIsProc } from "@blazetrails/ruby-compat/object";
import { BaseProp, type Controller, type PropBlock, type PropOptions } from "../base-prop.js";
import { InertiaRails } from "../namespaces.js";

type Props = Record<string, unknown>;

export class DottedKeys {
  /** @internal */
  private _props: Props;
  /** @internal */
  private _positions?: Map<string, number>;

  constructor(props: Props) {
    this._props = props;
  }

  expand(): Props {
    const result: Props = {};
    const dotted: [string, unknown][] = [];
    for (const [key, value] of Object.entries(this._props)) {
      if (key.includes(".")) {
        dotted.push([key, value]);
      } else {
        result[key] = value;
      }
    }

    for (const [key, value] of dotted) {
      const path = key.replace(/\.+$/, "").split(".");
      new Key(path, value, { overwrite: this.isGivenAfter(key, path[0]) }).writeTo(result);
    }
    return result;
  }

  /** @internal */
  private isGivenAfter(key: string, otherKey: string): boolean {
    return this.positions().get(key)! > (this.positions().get(otherKey) ?? -1);
  }

  /** @internal */
  private positions(): Map<string, number> {
    return (this._positions ??= new Map(
      Object.keys(this._props).map((key, index) => [key, index]),
    ));
  }
}

/** @internal */
export class Key {
  /** @internal */
  private _key: string;
  /** @internal */
  private _nestedPath: string[];
  /** @internal */
  private _value: unknown;
  /** @internal */
  private _overwrite: boolean;

  constructor(path: string[], value: unknown, { overwrite }: { overwrite: boolean }) {
    [this._key, ...this._nestedPath] = path;
    this._value = value;
    this._overwrite = overwrite;
  }

  writeTo(hash: Props): Props {
    const key = this._key;
    if (this._nestedPath.length > 0) {
      hash[key] = this.writtenInto(Object.hasOwn(hash, key) ? hash[key] : {});
    } else if (this._overwrite || !Object.hasOwn(hash, key)) {
      hash[key] = this._value;
    }
    return hash;
  }

  writtenInto(current: unknown): unknown {
    if (current instanceof Wrapper) return current.add(this);
    if (rbObjIsProc(current) || InertiaRails.PropsResolver!.isSerializer(current)) {
      return new Wrapper(current).add(this);
    }

    if (isPlainObject(current)) {
      return this.nestedKey().writeTo(rbObjDup(current) as Props);
    } else if (this._overwrite) {
      return this.nestedKey().writeTo({});
    } else {
      return current;
    }
  }

  /** @internal */
  private nestedKey(): Key {
    return new Key(this._nestedPath, this._value, { overwrite: this._overwrite });
  }
}

/** @internal */
export class Wrapper extends BaseProp {
  /** @internal */
  private _keys: Key[];

  constructor(value: PropBlock | { toInertia(): unknown }) {
    super(rbObjIsProc(value) ? value : () => value.toInertia());
    this._keys = [];
  }

  add(key: Key): this {
    this._keys.push(key);
    return this;
  }

  override async call(controller: Controller, options: PropOptions = {}): Promise<unknown> {
    const returned = await super.call(controller, options);
    return this._keys.reduce<unknown>((props, key) => key.writtenInto(props), returned);
  }
}
