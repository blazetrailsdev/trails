import { KeyRegularizer } from "./protocol/key-regularizer.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { rbModName, toS } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";

type DigestClass = { hexdigest(data: string): string };
type Namespace = string | (() => unknown);

export type KeyManagerOptions = {
  digestClass?: DigestClass;
  namespace?: string | (() => unknown) | false | null;
  namespaceSeparator?: string;
};

const encoder = new TextEncoder();

function bytesize(key: string): number {
  return encoder.encode(key).length;
}

export class KeyManager {
  static readonly MAX_KEY_LENGTH = 250;

  static readonly DEFAULT_NAMESPACE_SEPARATOR = ":";

  static readonly TRUNCATED_KEY_SEPARATOR = ":md5:";

  static readonly TRUNCATED_KEY_TARGET_SIZE = 249;

  static readonly DEFAULTS = Object.freeze({
    digestClass: Digest.MD5,
    namespaceSeparator: KeyManager.DEFAULT_NAMESPACE_SEPARATOR,
  });

  static readonly OPTIONS = Object.freeze(["digestClass", "namespace", "namespaceSeparator"]);

  // eslint-disable-next-line no-control-regex
  static readonly VALID_NAMESPACE_SEPARATORS = /^[^a-zA-Z0-9 \x00-\x1F\x7F]$/;

  readonly namespace: Namespace | null;
  readonly namespaceSeparator: string;

  /** @internal */
  private _keyOptions: KeyManagerOptions;
  /** @internal */
  private _digestClass?: DigestClass;
  /** @internal */
  private _namespaceRegexp?: RegExp;

  constructor(clientOptions: KeyManagerOptions) {
    const sliced: Record<string, unknown> = {};
    for (const name of KeyManager.OPTIONS) {
      if (Object.hasOwn(clientOptions, name))
        sliced[name] = (clientOptions as Record<string, unknown>)[name];
    }
    this._keyOptions = { ...KeyManager.DEFAULTS, ...sliced };
    this.validateDigestClassOption(this._keyOptions);
    this.validateNamespaceSeparatorOption(this._keyOptions);

    this.namespace = this.namespaceFromOptions();
    this.namespaceSeparator = this._keyOptions.namespaceSeparator!;
  }

  validateKey(key: string | null): string {
    if (!(key != null && key.length > 0)) throw new ArgumentError("key cannot be blank");

    key = this.keyWithNamespace(key);
    return this.wireLength(key) > KeyManager.MAX_KEY_LENGTH ? this.truncatedKey(key) : key;
  }

  keyWithNamespace(key: string): string {
    if (this.namespace == null) return key;

    return `${this.evaluateNamespace()}${this.namespaceSeparator}${key}`;
  }

  callerKeysByWireKey(keys: unknown[]): Map<string, string> {
    const callerKeys = new Map<string, string>();
    for (let key of keys) {
      key = toS(key);
      const wireKey = this.bytesForm(this.validateKey(key as string));
      if (!callerKeys.has(wireKey)) callerKeys.set(wireKey, key as string);
    }
    return callerKeys;
  }

  callerKey(callerKeys: Map<string, string>, replyKey: string): string | undefined {
    return callerKeys.get(replyKey);
  }

  keyWithoutNamespace(key: string): string {
    if (this.namespace == null) return key;

    return key.replace(this.namespaceRegexp()!, "");
  }

  digestClass(): DigestClass {
    return (this._digestClass ??= this._keyOptions.digestClass!);
  }

  namespaceRegexp(): RegExp | undefined {
    if (typeof this.namespace === "function") {
      return new RegExp(
        `^${regexpEscape(this.evaluateNamespace()!)}${regexpEscape(this.namespaceSeparator)}`,
      );
    }

    if (this.namespace != null) {
      this._namespaceRegexp ??= new RegExp(
        `^${regexpEscape(this.namespace)}${regexpEscape(this.namespaceSeparator)}`,
      );
    }
    return this._namespaceRegexp;
  }

  validateDigestClassOption(opts: KeyManagerOptions): void {
    if (typeof opts.digestClass?.hexdigest === "function") return;

    throw new ArgumentError("The digest_class object must respond to the hexdigest method");
  }

  validateNamespaceSeparatorOption(opts: KeyManagerOptions): void {
    const sep = opts.namespaceSeparator;
    if (typeof sep === "string" && KeyManager.VALID_NAMESPACE_SEPARATORS.test(sep)) return;

    throw new ArgumentError(
      'namespace_separator must be a single non-alphanumeric character (e.g., ":", "/", "|")',
    );
  }

  namespaceFromOptions(): Namespace | null {
    const rawNamespace = this._keyOptions.namespace;
    if (rawNamespace == null || rawNamespace === false) return null;
    if (typeof rawNamespace !== "function") return String(rawNamespace);

    return rawNamespace;
  }

  evaluateNamespace(): string | null {
    if (typeof this.namespace === "function") return String(this.namespace());

    return this.namespace;
  }

  truncatedKey(key: string): string {
    const digest = this.digestClass().hexdigest(key);
    let prefix = Array.from(key)
      .slice(0, Math.max(this.prefixLength(digest), 0))
      .join("");
    let truncated = `${prefix}${KeyManager.TRUNCATED_KEY_SEPARATOR}${digest}`;
    while (this.wireLength(truncated) > KeyManager.MAX_KEY_LENGTH && prefix !== "") {
      prefix = Array.from(prefix).slice(0, -1).join("");
      truncated = `${prefix}${KeyManager.TRUNCATED_KEY_SEPARATOR}${digest}`;
    }
    if (this.wireLength(truncated) <= KeyManager.MAX_KEY_LENGTH) return truncated;

    throw new ArgumentError(
      `${rbModName(this.digestClass()) ?? String(this.digestClass())} digests are too long to fit in a truncated key`,
    );
  }
  wireLength(key: string): number {
    if (!KeyRegularizer.isRequired(key)) return bytesize(key);

    return Math.floor((bytesize(key) + 2) / 3) * 4;
  }

  /** @missingRailsCall b — PERMANENT */
  bytesForm(key: string): string {
    return key;
  }

  prefixLength(digest: string): number {
    if (this.namespace == null) {
      return (
        KeyManager.TRUNCATED_KEY_TARGET_SIZE -
        (KeyManager.TRUNCATED_KEY_SEPARATOR.length + digest.length)
      );
    }

    return (
      KeyManager.TRUNCATED_KEY_TARGET_SIZE +
      1 -
      (KeyManager.TRUNCATED_KEY_SEPARATOR.length + digest.length)
    );
  }
}
