import { isPresent } from "@blazetrails/activesupport";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Devise } from "./namespaces.js";

interface KeyGenerator {
  generateKey(salt: string): string | Uint8Array;
}

interface AdapterHost {
  toAdapter(): { findFirst(options: Record<string, unknown>): unknown };
}

export class TokenGenerator {
  /** @internal */
  private _keyGenerator: KeyGenerator;
  /** @internal */
  private _digest: string;

  constructor(keyGenerator: KeyGenerator, digest = "SHA256") {
    this._keyGenerator = keyGenerator;
    this._digest = digest;
  }

  digest(klass: unknown, column: string, value: unknown): string | false {
    return (
      isPresent(value) &&
      OpenSSL.HMAC.hexdigest(this._digest, this.keyFor(column), rbObjAsString(value))
    );
  }

  async generate(klass: AdapterHost, column: string): Promise<[string, string]> {
    const key = this.keyFor(column);

    for (;;) {
      const raw = Devise.friendlyToken();
      const enc = OpenSSL.HMAC.hexdigest(this._digest, key, raw);
      const found = await klass.toAdapter().findFirst({ [column]: enc });
      if (found == null || found === false) return [raw, enc];
    }
  }

  /** @internal */
  private keyFor(column: string): string | Uint8Array {
    return this._keyGenerator.generateKey(`Devise ${column}`);
  }
}

Devise.TokenGenerator = TokenGenerator;
