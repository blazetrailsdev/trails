import { Utils } from "@blazetrails/rack";
import { eachPair, Hash, hashAref, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { TopLevel, isPlainHash, rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";

type SignIn = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export interface SignInsHost {
  session(): object;
  log(level: string, message: string): unknown;
  callbackSignInKey(): unknown;
  rememberedSignIn(): Promise<SignIn | null>;
  rememberedSignIns(): Promise<Hash<string, SignIn>>;
  addOriginAndParams(signIn: SignIn): Promise<void>;
  isParamsSmallEnough(params: unknown): boolean;
  paramsBytesize(value: unknown): number;
  /** @internal */
  _rememberedSignIn?: SignIn | null;
}

export const SignIns = {
  MAX_REMEMBERED_SIGN_INS: 3,
  MAX_REMEMBERED_PARAMS_BYTESIZE: 512,
  ORIGIN_KEY: "omniauth.origin",

  async rememberSignIn(
    this: SignInsHost,
    key: string,
    data: SignIn | null = null,
  ): Promise<unknown> {
    if (key.length === 0) return null;

    const signIn: SignIn = rtest(data) ? rbObjDup(data) : {};
    await this.addOriginAndParams(signIn);
    const signIns = await this.rememberedSignIns();
    hashDelete(signIns, key);
    hashAset(signIns, key, signIn);
    const lastSignIns = new Hash<string, SignIn>();
    for (const [k, v] of [...signIns].slice(-TopLevel.OmniAuth!.config().maxRememberedSignIns)) {
      hashAset(lastSignIns, k, v);
    }
    return await hashAset(this.session(), "omniauth.sign_ins", lastSignIns);
  },

  callbackSignInKey(): unknown {
    return null;
  },

  /** @internal */
  async rememberedSignIn(this: SignInsHost): Promise<SignIn | null> {
    if (Object.hasOwn(this, "_rememberedSignIn")) return this._rememberedSignIn!;

    const key = this.callbackSignInKey();
    const signIns = await this.rememberedSignIns();
    const remembered =
      typeof key === "string"
        ? ([...signIns.keys()].find((stored) => Utils.secureCompare(stored, key)) ?? null)
        : null;
    const signIn = hashDelete(signIns, remembered) as SignIn | null;
    if (rtest(signIn)) await hashAset(this.session(), "omniauth.sign_ins", signIns);
    return (this._rememberedSignIn = signIn);
  },

  /** @internal */
  async recallSignIn(this: SignInsHost): Promise<SignIn> {
    const fallback = {
      origin: await hashDelete(this.session(), "omniauth.origin"),
      params: await hashDelete(this.session(), "omniauth.params"),
    };
    return (await this.rememberedSignIn()) ?? fallback;
  },

  /** @internal */
  async rememberedSignIns(this: SignInsHost): Promise<Hash<string, SignIn>> {
    const signIns = await hashAref(this.session(), "omniauth.sign_ins");
    const dup = new Hash<string, SignIn>();
    if (isPlainHash(signIns) || signIns instanceof Hash) {
      eachPair(signIns as Record<string, SignIn>, (k, v) => hashAset(dup, k, v));
    }
    return dup;
  },

  /** @internal */
  async addOriginAndParams(this: SignInsHost, signIn: SignIn): Promise<void> {
    const origin = (await hashDelete(this.session(), SignIns.ORIGIN_KEY)) as string | null;
    const params = await hashAref(this.session(), "omniauth.params");
    if (!(origin == null || origin.length === 0)) signIn["origin"] = origin;
    if (rtest(params) && !isEmpty(params as object) && this.isParamsSmallEnough(params)) {
      signIn["params"] = params;
    }
  },

  /** @internal */
  isParamsSmallEnough(this: SignInsHost, params: unknown): boolean {
    const max = TopLevel.OmniAuth!.config().maxRememberedParamsBytesize;
    const bytesize = this.paramsBytesize(params);
    const smallEnough = bytesize <= max;
    if (!smallEnough) {
      this.log(
        "warn",
        `Not remembering ${bytesize} bytes of params for this sign-in, more than ${max}. The callback gets empty omniauth.params.`,
      );
    }
    return smallEnough;
  },

  /** @internal */
  paramsBytesize(this: SignInsHost, value: unknown): number {
    if (isPlainHash(value) || value instanceof Hash) {
      let total = 0;
      eachPair(value, (key, nested) => {
        total += rbStrBytesize(rbObjAsString(key)) + this.paramsBytesize(nested);
      });
      return total;
    } else if (Array.isArray(value)) {
      let total = 0;
      value.forEach((nested) => {
        total += this.paramsBytesize(nested);
      });
      return total;
    } else {
      return rbStrBytesize(rbObjAsString(value));
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SignIns, null, "OmniAuth::Strategy::SignIns"]]);
