import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash, block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { ClaimValidationError, MalformedTokenError } from "../error.js";
import { Error } from "../claims.js";
import { Audience } from "./audience.js";
import { Crit } from "./crit.js";
import { Expiration } from "./expiration.js";
import { IssuedAt } from "./issued-at.js";
import { Issuer } from "./issuer.js";
import { JwtId } from "./jwt-id.js";
import { NotBefore } from "./not-before.js";
import { Numeric } from "./numeric.js";
import { Required } from "./required.js";
import { Subject } from "./subject.js";

type Options = Record<string, unknown>;
type Context = { payload: unknown; header: unknown };
type VerifierBuilder = (options: Options) => {
  verifyBang(o: { context: Context }): unknown;
};

const VERIFIERS: Readonly<Record<string, VerifierBuilder>> = Object.freeze({
  exp: (options: Options) =>
    new Expiration({ leeway: (options.exp as Options | null | undefined)?.leeway as number }),
  nbf: (options: Options) =>
    new NotBefore({ leeway: (options.nbf as Options | null | undefined)?.leeway as number }),
  iss: (options: Options) => new Issuer({ issuers: options.iss }),
  iat: (options: Options) =>
    new IssuedAt({ leeway: (options.iat as Options | null | undefined)?.leeway as number }),
  jti: (options: Options) => new JwtId({ validator: options.jti }),
  aud: (options: Options) => new Audience({ expectedAudience: options.aud }),
  sub: (options: Options) => new Subject({ expectedSubject: options.sub }),
  crit: (options: Options) => new Crit({ expectedCrits: options.crit }),
  required: (options: Options) => new Required({ requiredClaims: options.required as string[] }),
  numeric: () => new Numeric(),
});

export const Verifier = {
  verifyBang(context: unknown, ...options: unknown[]): null {
    Verifier.iterateVerifiers(options, (verifier, verifierOptions) => {
      Verifier.verifyOneBang(context, verifier, verifierOptions);
    });
    return null;
  },

  errors(context: unknown, ...options: unknown[]): InstanceType<typeof Error>[] {
    const errors: InstanceType<typeof Error>[] = [];
    Verifier.iterateVerifiers(options, (verifier, verifierOptions) => {
      try {
        Verifier.verifyOneBang(context, verifier, verifierOptions);
      } catch (e) {
        if (!(e instanceof ClaimValidationError || e instanceof MalformedTokenError)) throw e;
        errors.push(new Error({ message: e.message }));
      }
    });
    return errors;
  },

  /** @internal */
  iterateVerifiers(
    options: unknown[],
    block: (verifier: string, verifierOptions: Options) => void,
  ): void {
    for (const element of options) {
      if (rbObjIsKindOf(element, Hash)) {
        for (const key of Object.keys(element as object)) {
          block(key, element as Options);
        }
      } else {
        block(String(element), {});
      }
    }
  },

  /** @internal */
  verifyOneBang(context: unknown, verifier: string, options: Options): void {
    const verifierBuilder = fetch(
      VERIFIERS,
      verifier,
      block((): VerifierBuilder => {
        throw new ArgumentError(`${verifier} not a valid claim verifier`);
      }),
    );
    verifierBuilder(options ?? {}).verifyBang({
      context: context as Context,
    });
  },
};

JWTClaimsSeat.Verifier = Verifier;
