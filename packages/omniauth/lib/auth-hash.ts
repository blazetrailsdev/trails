import { Mash } from "@blazetrails/hashie/mash";
import { Hash, type Hash as RbHash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { KeyStore } from "./key-store.js";

export class AuthHash extends KeyStore {
  static subkeyClass(): typeof Mash {
    return Mash;
  }

  isValid(): boolean {
    const info = this.info as AuthHash.InfoHash | null;
    return rtest(this.isUid) && rtest(this.isProvider) && info != null && info.isValid();
  }

  override regularWriter(key: unknown, value: unknown): unknown {
    if (key === "info" && rbObjIsKindOf(value, Hash) && !(value instanceof AuthHash.InfoHash)) {
      value = new AuthHash.InfoHash(value as Record<string, unknown>);
    }
    return super.regularWriter(key, value);
  }
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace AuthHash {
  export class InfoHash extends KeyStore {
    #subset = false;

    static subkeyClass(): typeof Mash {
      return Mash;
    }

    get name(): unknown {
      if (rtest(this.get("name"))) return this.fetch("name");
      if (rtest(this.isFirstName) || rtest(this.isLastName)) {
        return strip(`${rbObjAsString(this.firstName)} ${rbObjAsString(this.lastName)}`);
      }
      if (rtest(this.isNickname)) return this.nickname;

      if (rtest(this.isEmail)) return this.email;
      return null;
    }

    set name(value: unknown) {
      this.assignProperty("name", value);
    }

    get isName(): boolean {
      return rtest(this.name);
    }

    isValid(): boolean {
      return this.isName;
    }

    override slice(...keys: unknown[]): this {
      return this.subset(super.slice(...keys));
    }

    override except(...keys: unknown[]): this {
      return this.subset(super.except(...keys));
    }

    override select(blk: (key: unknown, value: unknown) => unknown): this {
      return this.subset(super.select(blk));
    }

    override reject(blk: (key: unknown, value: unknown) => unknown): this {
      return this.subset(super.reject(blk));
    }

    override toHash(): RbHash<unknown, unknown> {
      const hash = super.toHash();
      if (!this.#subset) {
        if (!rtest(hash.get("name"))) hash.set("name", this.name);
      }
      return hash;
    }

    /**
     * @noRailsEquivalent PERMANENT — Ruby copies `@subset` in `rb_obj_copy_ivar` (`vendor/ruby/v3.3.11/object.c:295`); a `#private` field is not copied by `rbObjClone`.
     */
    override initializeCopy(orig: InfoHash): this {
      super.initializeCopy(orig);
      if (orig.#subset) this.#subset = true;
      return this;
    }

    /** @internal */
    private subset<T extends InfoHash>(info: T): T {
      info.#subset = true;
      return info;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AuthHash, null, "OmniAuth::AuthHash"],
  [() => AuthHash, "InfoHash", "OmniAuth::AuthHash::InfoHash"],
]);
