import { Hash, eachPair } from "@blazetrails/ruby-compat/hash";
import { rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import type { Generic } from "@blazetrails/ruby-compat/uri";
import type { Env } from "./connection.js";
import { Formatter, type FormatterOptions } from "./logging-formatter.js";

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _hashPairs(node: unknown): [unknown, unknown][] {
  const pairs: [unknown, unknown][] = [];
  // eslint-disable-next-line blazetrails/ruby-compat-native-required -- node may be a Hash (Map), which eachPair dispatches
  eachPair(node as Record<string, unknown>, (key, value) => pairs.push([key, value]));
  return pairs;
}

export class SanitizedLogFormatter extends Formatter {
  static readonly CONTEXTUAL_KEYS: readonly string[] = Object.freeze(["code"]);

  /** @internal */
  _filteredKeys: readonly string[];
  /** @internal */
  _label: string;
  /** @internal */
  _codeContext: boolean;

  constructor({
    filteredKeys = null,
    label = null,
    ...options
  }: {
    filteredKeys?: unknown[] | null;
    label?: string | null;
    logger: unknown;
    options: FormatterOptions;
  }) {
    super(options);
    const config = TopLevel.OAuth2!.config();
    this._filteredKeys = Object.freeze(
      (filteredKeys ?? (config.get("filteredDebugKeys") as unknown[])).map((key) =>
        rbObjAsString(key).toLowerCase(),
      ),
    );
    this._label = rbObjAsString(label ?? config.get("filteredLabel"));
    this._codeContext = false;
  }

  override request(env: Env): void {
    this.withCodeContext(env, () => {
      if (this._codeContext && env.url != null && (env.url.query ?? "").includes("code=")) {
        const sanitizedEnv = rbObjDup(env);
        sanitizedEnv.url = this.sanitizeUrlCode(env.url);
        super.request(sanitizedEnv);
      } else {
        super.request(env);
      }
    });
  }

  override response(env: Env): void {
    this.withCodeContext(env, () => super.response(env));
  }

  override dumpBody(body: unknown): string {
    if (body instanceof Uint8Array) body = strNew(body);
    if (rbObjIsKindOf(body, Hash) || Array.isArray(body)) {
      return super.dumpBody(
        this.redactStructured(body, { seen: new Map(), codeSensitive: this._codeContext }),
      );
    } else if (typeof body === "string") {
      return super.dumpBody(this._codeContext ? this.redactCodeInString(body) : body);
    } else {
      return super.dumpBody(body);
    }
  }

  /**
   * @internal
   * @missingRailsArgs scrub — PERMANENT
   */
  private redactCodeInString(body: string): string {
    return scrub(body)
      .replace(/\bcode=[^&\s"']+/g, () => `code=${this._label}`)
      .replace(
        /("code"\s*:\s*")[^"]*(")/gi,
        (_, before: string, after: string) => `${before}${this._label}${after}`,
      )
      .replace(
        /(("code"|code:)\s*=>?\s*")[^"]*(")/gi,
        (_, before: string, _key: string, after: string) => `${before}${this._label}${after}`,
      );
  }

  /** @internal */
  private sanitizeUrlCode(url: Generic): Generic {
    const sanitized = rbObjDup(url);
    const pairs = (sanitized.query ?? "")
      .replaceAll("+", " ")
      .split("&")
      .map((pair) => (pair.startsWith("code=") ? `code=${this._label}` : pair));
    sanitized.query = pairs.join("&");
    return sanitized;
  }

  /** @internal */
  private withCodeContext<T>(env: Env, block: () => T): T {
    const previous = this._codeContext;
    this._codeContext = previous || this.isAuthorizationCodeRequest(env);
    try {
      return block();
    } finally {
      this._codeContext = previous;
    }
  }

  /**
   * @internal
   * @missingRailsArgs scrub — PERMANENT
   */
  private isAuthorizationCodeRequest(env: Env): boolean {
    const url = env.url;
    if (url != null) {
      const queryPairs = (url.query ?? "").replaceAll("+", " ").split("&");
      if (queryPairs.some((pair) => pair === "grant_type=authorization_code")) return true;
    }

    const body = env.body instanceof Uint8Array ? strNew(env.body) : env.body;
    if (typeof body === "string") {
      const scrubbed = scrub(body);
      return (
        /grant_type=authorization_code/.test(scrubbed) ||
        /grant(?:\\u005f|_)type\\?"?\s*:\s*\\?"authorization_code/.test(scrubbed)
      );
    } else {
      return this.isAuthorizationCodeContext(body) || this.isAuthorizationCodePairsContext(body);
    }
  }

  /** @internal */
  private redactStructured(
    node: unknown,
    { seen, codeSensitive }: { seen: Map<unknown, unknown>; codeSensitive: boolean },
  ): unknown {
    if (node == null) return node;

    if (rbObjIsKindOf(node, Hash)) {
      if (seen.has(node)) return seen.get(node);

      const copy = new Hash<unknown, unknown>();
      seen.set(node, copy);
      codeSensitive ||= this.isAuthorizationCodeContext(node);
      for (const [key, value] of _hashPairs(node)) {
        copy.set(
          key,
          this.isRedactKey(key, { redactCode: codeSensitive })
            ? this._label
            : this.redactStructured(value, { seen, codeSensitive }),
        );
      }
      return copy;
    } else if (Array.isArray(node)) {
      if (seen.has(node)) return seen.get(node);

      const copy: unknown[] = [];
      seen.set(node, copy);
      codeSensitive ||= this.isAuthorizationCodePairsContext(node);
      if (this.isPairArray(node)) {
        for (const pair of node as [unknown, unknown][]) {
          copy.push(
            this.isRedactKey(pair[0], { redactCode: codeSensitive })
              ? [pair[0], this._label]
              : [pair[0], this.redactStructured(pair[1], { seen, codeSensitive })],
          );
        }
      } else {
        for (const element of node) {
          copy.push(this.redactStructured(element, { seen, codeSensitive }));
        }
      }
      return copy;
    } else {
      return node;
    }
  }

  /** @internal */
  private isRedactKey(key: unknown, { redactCode }: { redactCode: boolean }): boolean {
    const name = rbObjAsString(key).replace(/^:/, "").toLowerCase();
    if (this._filteredKeys.includes(name)) return true;

    return redactCode && SanitizedLogFormatter.CONTEXTUAL_KEYS.includes(name);
  }

  /** @internal */
  private isAuthorizationCodeContext(node: unknown): boolean {
    return (
      rbObjIsKindOf(node, Hash) &&
      _hashPairs(node).some(
        ([key, value]) =>
          rbObjAsString(key) === "grant_type" && rbObjAsString(value) === "authorization_code",
      )
    );
  }

  /** @internal */
  private isPairArray(node: unknown): boolean {
    return (
      Array.isArray(node) &&
      node.length > 0 &&
      node.every((element) => Array.isArray(element) && element.length === 2)
    );
  }

  /** @internal */
  private isAuthorizationCodePairsContext(node: unknown): boolean {
    return (
      this.isPairArray(node) &&
      (node as [unknown, unknown][]).some(
        (pair) =>
          rbObjAsString(pair[0]) === "grant_type" &&
          rbObjAsString(pair[1]) === "authorization_code",
      )
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SanitizedLogFormatter, null, "OAuth2::SanitizedLogFormatter"]]);
