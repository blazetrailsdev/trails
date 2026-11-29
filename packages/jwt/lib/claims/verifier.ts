import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { Numeric } from "./numeric.js";

type VerifierBuilder = (options: Record<string, unknown>) => {
  verifyBang(o: { context: unknown }): void;
};

const VERIFIERS: Readonly<Record<string, VerifierBuilder>> = Object.freeze({
  numeric: () => new Numeric() as never,
});

function iterateVerifiers(
  options: unknown[],
  block: (verifier: string, verifierOptions: Record<string, unknown>) => void,
): void {
  for (const element of options) {
    if (element != null && typeof element === "object" && !Array.isArray(element)) {
      for (const key of Object.keys(element)) block(key, element as Record<string, unknown>);
    } else {
      block(String(element), {});
    }
  }
}

function verifyOneBang(context: unknown, verifier: string, options: Record<string, unknown>): void {
  if (!Object.hasOwn(VERIFIERS, verifier)) {
    throw new ArgumentError(`${verifier} not a valid claim verifier`);
  }
  VERIFIERS[verifier](options ?? {}).verifyBang({ context });
}

export const Verifier = {
  verifyBang(context: unknown, ...options: unknown[]): null {
    iterateVerifiers(options, (verifier, verifierOptions) => {
      verifyOneBang(context, verifier, verifierOptions);
    });
    return null;
  },
};

JWTClaimsSeat.Verifier = Verifier;
