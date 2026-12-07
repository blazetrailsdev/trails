import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Audience } from "./audience.js";
import { Expiration } from "./expiration.js";
import { IssuedAt } from "./issued-at.js";
import { Issuer } from "./issuer.js";
import { JwtId } from "./jwt-id.js";
import { NotBefore } from "./not-before.js";
import { Required } from "./required.js";
import { Subject } from "./subject.js";

export const VerificationContext = Struct.new<"payload", { payload: unknown }>("payload", {
  keywordInit: true,
});

type Options = Record<string, unknown>;
type Built = { verifyBang(o: { context: unknown }): unknown } | false | null | undefined;

const VERIFIERS: Readonly<Record<string, (options: Options) => Built>> = Object.freeze({
  verifyExpiration: (options: Options) =>
    new Expiration({
      leeway: (rtest(options.expLeeway) ? options.expLeeway : options.leeway) as number,
    }),
  verifyNotBefore: (options: Options) =>
    new NotBefore({
      leeway: (rtest(options.nbfLeeway) ? options.nbfLeeway : options.leeway) as number,
    }),
  verifyIss: (options: Options) =>
    rtest(options.iss) ? new Issuer({ issuers: options.iss }) : (options.iss as Built),
  verifyIat: (options: Options) =>
    new IssuedAt({
      leeway: rbObjIsKindOf(options.verifyIat, Hash)
        ? ((options.verifyIat as Options).leeway as number)
        : null,
    }),
  verifyJti: (options: Options) => new JwtId({ validator: options.verifyJti }),
  verifyAud: (options: Options) =>
    rtest(options.aud) ? new Audience({ expectedAudience: options.aud }) : (options.aud as Built),
  verifySub: (options: Options) =>
    rtest(options.sub) ? new Subject({ expectedSubject: options.sub }) : (options.sub as Built),
  requiredClaims: (options: Options) =>
    new Required({ requiredClaims: options.requiredClaims as string[] }),
});

export const DecodeVerifier = {
  verifyBang(payload: unknown, options: Options): null {
    for (const [key, verifierBuilder] of Object.entries(VERIFIERS)) {
      if (!rtest(options[key])) continue;

      (
        verifierBuilder?.(options) as { verifyBang(o: { context: unknown }): unknown } | null
      )?.verifyBang({ context: new VerificationContext({ payload }) });
    }
    return null;
  },
};

JWTClaimsSeat.VerificationContext = VerificationContext;
JWTClaimsSeat.DecodeVerifier = DecodeVerifier;
