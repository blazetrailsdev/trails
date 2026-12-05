import { eachKey } from "@blazetrails/ruby-compat/hash";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjAsString, rbObjId, rbObjRespondTo, toSym } from "@blazetrails/ruby-compat/object";
import { Psych } from "@blazetrails/ruby-compat/psych";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { excSetupMessage } from "@blazetrails/ruby-compat/exception";
import { EncryptedFile, MissingContentError } from "./encrypted-file.js";
import { presence } from "./core-ext/object/blank.js";
import { deepTransformKeys } from "./hash-utils.js";
import { delegateMissingTo } from "./module-ext.js";
import { OrderedOptions } from "./ordered-options.js";

export class InvalidContentError extends RuntimeError {
  constructor(contentPath: string) {
    super(`Invalid YAML in '${contentPath}'.`);
  }

  override get message(): string {
    return this.cause instanceof Psych.SyntaxError
      ? `${super.message}\n\n  ${this.cause.message}`
      : super.message;
  }
}

export class InvalidKeyError extends RuntimeError {
  constructor(contentPath: string, key: unknown) {
    super(
      `Key '${rbObjAsString(key)}' is invalid, it must respond to '#to_sym' from configuration in '${contentPath}'.`,
    );
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface EncryptedConfiguration {
  dig(key: string, ...identifiers: (string | number)[]): unknown;
  fetch(key: string, ...rest: [] | [unknown]): unknown;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class EncryptedConfiguration extends EncryptedFile {
  static name = "ActiveSupport::EncryptedConfiguration";

  private _config: Record<string, unknown> | null = null;
  private _options: OrderedOptions | null = null;

  constructor({
    configPath,
    keyPath,
    envKey,
    raiseIfMissingKey,
  }: {
    configPath: string;
    keyPath: string;
    envKey: string;
    raiseIfMissingKey: boolean;
  }) {
    super({ contentPath: configPath, keyPath, envKey, raiseIfMissingKey });
  }

  override async read(): Promise<string> {
    try {
      return await super.read();
    } catch (e) {
      if (e instanceof MissingContentError) return "";
      throw e;
    }
  }

  async validateBang(): Promise<void> {
    eachKey(this.deserialize(await this.read()) as Record<string, unknown>, (key) => {
      try {
        toSym(key);
      } catch (e) {
        if (e instanceof NoMethodError) throw new InvalidKeyError(this.contentPath, key);
        throw e;
      }
    });
  }

  async config(): Promise<Record<string, unknown>> {
    return (this._config ??= this.deepSymbolizeKeys(this.deserialize(await this.read())));
  }

  inspect(): string {
    const id = (rbObjId(this) * 2).toString(16).padStart(14, "0");
    return `#<${(this.constructor as { name: string }).name}:0x${id}>`;
  }

  /** @internal */
  private deepSymbolizeKeys(hash: object): Record<string, unknown> {
    return deepTransformKeys(hash, (key: unknown) => {
      if (typeof key !== "string") throw new InvalidKeyError(this.contentPath, key);
      return key;
    }) as Record<string, unknown>;
  }

  /** @internal */
  private deepTransform(hash: unknown): unknown {
    if (hash === null || typeof hash !== "object" || Array.isArray(hash)) return hash;

    const h = new OrderedOptions();
    for (const [k, v] of hash instanceof Map ? hash : Object.entries(hash)) {
      h.set(k, this.deepTransform(v));
    }
    return h;
  }

  /**
   * @internal
   * @missingRailsName config — CONVERGEABLE converge-code-generator-encrypted-config-file-update-checker-calls
   */
  private get options(): OrderedOptions | null {
    if (this._config === null) return null;
    return (this._options ??= this.deepTransform(this._config) as OrderedOptions);
  }

  /** @internal */
  private deserialize(content: string): object {
    let config: unknown;
    try {
      config = rbObjRespondTo(Psych, "unsafeLoad")
        ? Psych.unsafeLoad(content, { filename: this.contentPath })
        : Psych.load(content, { filename: this.contentPath });
    } catch (e) {
      if (e instanceof Psych.SyntaxError) {
        throw excSetupMessage(new InvalidContentError(this.contentPath), e);
      }
      throw e;
    }
    return (presence(config) as object | undefined) ?? {};
  }
}

delegateMissingTo.call(EncryptedConfiguration, "options", { allowNil: true });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => EncryptedConfiguration, null, "ActiveSupport::EncryptedConfiguration"],
  [() => InvalidContentError, null, "ActiveSupport::EncryptedConfiguration::InvalidContentError"],
  [() => InvalidKeyError, null, "ActiveSupport::EncryptedConfiguration::InvalidKeyError"],
]);
