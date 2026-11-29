import { Encryption } from "../namespaces.js";
import { Message } from "./message.js";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import type { Bytes } from "@blazetrails/ruby-compat/fs-adapter";
import { eachPair, Hash } from "@blazetrails/ruby-compat/hash";
import { delegate, delegateMissingTo } from "@blazetrails/activesupport";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import {
  rbCFalseClass,
  rbCFloat,
  rbCInteger,
  rbCNilClass,
  rbCNumeric,
  rbCString,
  rbCTrueClass,
  rbInspect,
  rbObjClass,
  rbObjClassname,
} from "@blazetrails/ruby-compat/object";
import { EncryptedContentIntegrity, ForbiddenClass } from "./errors.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Properties {
  static get ALLOWED_VALUE_CLASSES(): unknown[] {
    return [
      rbCString,
      Message,
      rbCNumeric,
      rbCInteger,
      rbCFloat,
      BigDecimal,
      rbCTrueClass,
      rbCFalseClass,
      rbCNilClass,
    ];
  }

  static readonly DEFAULT_PROPERTIES = {
    encryptedDataKey: "k",
    encryptedDataKeyId: "i",
    compressed: "c",
    iv: "iv",
    authTag: "at",
    encoding: "e",
  } as const;

  private _data: Hash<string, unknown>;

  constructor(initialProperties: Record<string, unknown> | Properties = {}) {
    this._data = new Hash();
    this.add(initialProperties);
  }

  set(key: string, value: unknown): void {
    if (this.isKey(key)) {
      throw new EncryptedContentIntegrity(`Properties can't be overridden: ${key}`);
    }
    this.validateValueType(value);
    this.data.set(key, value);
  }

  add(otherProperties: Record<string, unknown> | Properties): void {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- otherProperties may be a Properties, which eachPair dispatches on
    eachPair(otherProperties as Record<string, unknown>, (key, value) => {
      this.set(key, value);
    });
  }

  toH(): Hash<string, unknown> {
    return this.data;
  }

  validateValueType(value: unknown): void {
    if (
      !(
        Properties.ALLOWED_VALUE_CLASSES.includes(rbObjClass(value)) ||
        Properties.ALLOWED_VALUE_CLASSES.some((klass) => rbObjIsKindOf(value, klass))
      )
    ) {
      throw new ForbiddenClass(
        `Can't store a ${rbObjClassname(value)}, only properties of type ${rbInspect(Properties.ALLOWED_VALUE_CLASSES)} are allowed`,
      );
    }
  }

  /** @internal */
  private get data(): Hash<string, unknown> {
    return this._data;
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Properties {
  equals(other: unknown): boolean;
  get(key: string): unknown;
  each(fn: (key: string, value: unknown) => void): Hash<string, unknown>;
  isKey(key: string): boolean;
  get encryptedDataKey(): string | Message | undefined;
  set encryptedDataKey(value: string | Message | undefined);
  get encryptedDataKeyId(): string | undefined;
  set encryptedDataKeyId(value: string | undefined);
  get compressed(): boolean | undefined;
  set compressed(value: boolean | undefined);
  get iv(): string | undefined;
  set iv(value: string | Bytes | undefined);
  get authTag(): string | undefined;
  set authTag(value: string | Bytes | undefined);
  get encoding(): string | undefined;
  set encoding(value: string | undefined);
}

delegateMissingTo.call(Properties, "data");
delegate.call(Properties.prototype, "equals", "get", "each", "isKey", { to: "data" });

for (const [name, key] of Object.entries(Properties.DEFAULT_PROPERTIES)) {
  Object.defineProperty(Properties.prototype, name, {
    configurable: true,
    get(this: Properties): unknown {
      return this.get(key);
    },
    set(this: Properties, value: unknown) {
      this.set(key, value);
    },
  });
  rbClearMethodCache();
}

Encryption.Properties = Properties;
