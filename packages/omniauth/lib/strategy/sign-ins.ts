import { Utils } from "@blazetrails/rack";
import { eachPair, Hash, hashAref, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { last } from "@blazetrails/ruby-compat/array";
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
  rememberedSignIns(): Promise<Record<string, SignIn>>;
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
    delete signIns[key];
    hashAset(signIns, key, signIn);
    return await hashAset(
      this.session(),
      "omniauth.sign_ins",
      Object.fromEntries(
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- slice(-0) keeps every entry and a negative count does not raise, unlike Array#last(n)
        last(Object.entries(signIns), TopLevel.OmniAuth!.config().maxRememberedSignIns),
      ),
    );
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
        ? (Object.keys(signIns).find((stored) => Utils.secureCompare(stored, key)) ?? null)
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
  async rememberedSignIns(this: SignInsHost): Promise<Record<string, SignIn>> {
    const signIns = await hashAref(this.session(), "omniauth.sign_ins");
    return isPlainHash(signIns) ? { ...(signIns as Record<string, SignIn>) } : {};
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
