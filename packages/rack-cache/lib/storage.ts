import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { TopLevel, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { URI } from "@blazetrails/ruby-compat/uri";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { EntityStore } from "./entity-store.js";
import { MetaStore } from "./meta-store.js";

type StoreClass = { resolve(uri: unknown, options?: Record<string, unknown>): unknown };

export class Storage {
  /** @internal */
  private _metastores: Record<string, Promise<unknown>>;

  /** @internal */
  private _entitystores: Record<string, Promise<unknown>>;

  constructor() {
    this._metastores = {};
    this._entitystores = {};
  }

  async resolveMetastoreUri(uri: unknown, options: Record<string, unknown> = {}): Promise<unknown> {
    return (this._metastores[String(uri)] ||= this.createStore(MetaStore, uri, options).catch(
      (error: unknown) => {
        delete this._metastores[String(uri)];
        throw error;
      },
    ));
  }

  async resolveEntitystoreUri(
    uri: unknown,
    options: Record<string, unknown> = {},
  ): Promise<unknown> {
    return (this._entitystores[String(uri)] ||= this.createStore(EntityStore, uri, options).catch(
      (error: unknown) => {
        delete this._entitystores[String(uri)];
        throw error;
      },
    ));
  }

  clear(): null {
    for (const key of Object.keys(this._metastores)) delete this._metastores[key];
    for (const key of Object.keys(this._entitystores)) delete this._entitystores[key];
    return null;
  }

  /** @internal */
  private async createStore(
    type: object,
    uri: unknown,
    options: Record<string, unknown> = {},
  ): Promise<unknown> {
    if (rbObjRespondTo(uri, "scheme") || rbObjRespondTo(uri, "toStr")) {
      if (!rbObjRespondTo(uri, "scheme")) uri = URI.parse(uri as string);
      const scheme = (uri as { scheme: string }).scheme.toUpperCase();
      if (constDefined(type, scheme)) {
        const klass = constGet(type, scheme) as StoreClass;
        if (rbObjMethod(klass, "resolve").arity() === 1) return await klass.resolve(uri);
        return await klass.resolve(uri, options);
      } else {
        throw new RuntimeError(`Unknown storage provider: ${String(uri)}`);
      }
    } else {
      const Dalli = await import("@blazetrails/dalli").catch((error: { code?: string }) => {
        if (error.code === "ERR_MODULE_NOT_FOUND") return null;
        throw error;
      });
      if (Dalli != null && uri instanceof Dalli.Client) {
        return await (constGet(type, "Dalli") as StoreClass).resolve(uri);
      } else if (constDefined(TopLevel, "Memcached") && rbObjRespondTo(uri, "stats")) {
        return await (constGet(type, "MemCached") as StoreClass).resolve(uri);
      } else {
        throw new RuntimeError(`Unknown storage provider: ${String(uri)}`);
      }
    }
  }

  /** @internal */
  private static _singletonInstance = new Storage();

  static instance(): Storage {
    return Storage._singletonInstance;
  }
}
