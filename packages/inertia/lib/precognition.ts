import { isPlainObject } from "@blazetrails/activesupport";
import { slice } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import { Current } from "./current.js";
import { DoublePrecognitionError } from "./errors.js";
import type { InertiaRequest } from "./extensions/request.js";

export type Errors = Record<string, unknown> | Map<string, unknown>;

export class PrecognitionResponse extends Exception {
  readonly errors: Errors;

  constructor(errors: Errors) {
    super("Precognition response");
    this.errors = errors;
  }
}

export async function validate(modelOrErrors: unknown): Promise<Errors | null> {
  ensureSinglePrecognitionCallBang();
  const request = Current.request;
  if (!request?.isInertiaPrecognitive()) return null;

  const errors = await normalizeErrors(modelOrErrors);
  return filterErrors(errors, request);
}

/** @internal */
export async function normalizeErrors(errors: unknown): Promise<Errors> {
  if (isPlainObject(errors)) return errors;

  if (rbObjRespondTo(errors, "isValid") && rbObjRespondTo(errors, "errors")) {
    const model = errors as { isValid(): unknown; errors: { toHash(): Errors } };
    await model.isValid();
    return model.errors.toHash();
  }

  if (rbObjRespondTo(errors, "toHash")) return (errors as { toHash(): Errors }).toHash();
  if (rbObjRespondTo(errors, "toH")) return (errors as { toH(): Errors }).toH();

  throw new ArgumentError(
    `Expected a Hash or an object responding to :valid? and :errors, :to_hash, or :to_h, got ${rbObjClassname(errors)}`,
  );
}

/** @internal */
export function filterErrors(errors: Errors, request: InertiaRequest): Errors {
  const onlyKeys = request.inertiaPrecognitiveValidateOnly();
  if (!(onlyKeys != null && onlyKeys.length > 0)) return errors;

  return slice(errors as Record<string, unknown>, ...onlyKeys, ...onlyKeys.map(stringToSym));
}

/** @internal */
export function ensureSinglePrecognitionCallBang(): void {
  if (Current.precognitionCalled) throw new DoublePrecognitionError();

  Current.precognitionCalled = true;
}

export const Precognition = {
  validate,
  normalizeErrors,
  filterErrors,
  ensureSinglePrecognitionCallBang,
};

export async function precognitionBang(modelOrErrors: unknown): Promise<false> {
  const errors = await Precognition.validate(modelOrErrors);
  if (errors == null) return false;

  throw new PrecognitionResponse(errors);
}
