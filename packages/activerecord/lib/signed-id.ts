import type { Duration } from "@blazetrails/activesupport";
import type { Base } from "./base.js";
import type { Relation } from "./relation.js";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import {
  JSON,
  classAttribute,
  compactBlank,
  included,
  underscore,
} from "@blazetrails/activesupport";
import { UnknownPrimaryKey } from "./errors.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rtest, toS } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
type OnRotation = () => void;
import { deprecator } from "./deprecator.js";
import { messageVerifiers } from "./active-record.js";

export interface SignedId {
  readonly signedIdVerifierSecret:
    | string
    | Uint8Array
    | (() => string | Uint8Array | null | undefined)
    | null
    | undefined;
}

export const DeprecateSignedIdVerifierSecret = {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  wrap(base: object): void {
    const descriptor = Object.getOwnPropertyDescriptor(base, "signedIdVerifierSecret")!;
    const superSet = descriptor.set!;
    Object.defineProperty(base, "signedIdVerifierSecret", {
      ...descriptor,
      set(this: object, secret: unknown) {
        deprecator().warn(
          "ActiveRecord::Base.signed_id_verifier_secret is deprecated and will be removed in Rails 8.2.\n\n" +
            "If the secret is model-specific, set Model.signed_id_verifier instead.\n\n" +
            "Otherwise, configure Rails.application.message_verifiers (or ActiveRecord.message_verifiers) with the secret.\n",
        );

        superSet.call(this, secret);
      },
    });
  },
};

export const SignedId = {
  [included](base: object): void {
    classAttribute.call(base, "_signedIdVerifier", {
      instanceAccessor: false,
      instancePredicate: false,
    });

    classAttribute.call(base, "signedIdVerifierSecret", { instanceWriter: false });
    DeprecateSignedIdVerifierSecret.wrap(base);
  },
};

/** @internal */
const _signedIdVerifierIvar = new WeakMap<object, MessageVerifier>();

export class ClassMethods {
  /** @internal */
  declare static _signedIdVerifier: MessageVerifier | null;
  declare static signedIdVerifierSecret: SignedId["signedIdVerifierSecret"];

  static get signedIdVerifier(): MessageVerifier {
    if (rtest(this.signedIdVerifierSecret)) {
      let verifier = _signedIdVerifierIvar.get(this);
      if (verifier == null) {
        let secret: SignedId["signedIdVerifierSecret"] = this.signedIdVerifierSecret;
        if (typeof secret === "function") secret = secret();

        if (secret == null) {
          throw new ArgumentError(
            "You must set ActiveRecord::Base.signed_id_verifier_secret to use signed IDs",
          );
        }

        verifier = new MessageVerifier(secret, {
          digest: "SHA256",
          serializer: JSON,
          url_safe: true,
        });
        _signedIdVerifierIvar.set(this, verifier);
      }
      return verifier;
    } else {
      if (rtest(this._signedIdVerifier)) return this._signedIdVerifier;

      if (messageVerifiers() == null) {
        throw new RuntimeError("You must set ActiveRecord.message_verifiers to use signed IDs");
      }

      return messageVerifiers()!.get("active_record/signed_id");
    }
  }

  static set signedIdVerifier(verifier: MessageVerifier) {
    if (rtest(this.signedIdVerifierSecret)) {
      _signedIdVerifierIvar.set(this, verifier);
    } else {
      this._signedIdVerifier = verifier;
    }
  }
}

function _hasPrimaryKey(pk: unknown): boolean {
  if (pk == null) return false;
  if (Array.isArray(pk))
    return pk.length > 0 && pk.every((k) => typeof k === "string" && k.length > 0);
  return typeof pk === "string" && pk.length > 0;
}

export function signedId(
  instance: Base,
  {
    expiresIn,
    expiresAt,
    purpose,
  }: { expiresIn?: number | Duration; expiresAt?: Temporal.Instant; purpose?: string } = {},
): string {
  if (instance.isNewRecord()) throw new ArgumentError("Cannot get a signed_id for a new record");

  const klass = instance.constructor;
  return klass.signedIdVerifier.generate(instance.id, {
    expiresIn,
    expiresAt,
    purpose: klass.combineSignedIdPurposes(purpose),
  });
}

export class RelationMethods<T extends Base = Base> {
  findSigned(
    this: Relation<T>,
    ...args: [signedId: string, options?: { purpose?: string; onRotation?: OnRotation | null }]
  ): Promise<T | null> {
    return this.scoping(() => this.model.findSigned(...args));
  }

  findSignedBang(
    this: Relation<T>,
    ...args: [signedId: string, options?: { purpose?: string; onRotation?: OnRotation | null }]
  ): Promise<T> {
    return this.scoping(() => this.model.findSignedBang(...args));
  }
}

export async function findSigned<T extends typeof Base>(
  this: T,
  signedId: string,
  { purpose, onRotation }: { purpose?: string; onRotation?: OnRotation | null } = {},
): Promise<InstanceType<T> | null> {
  const pk = this.primaryKey;
  if (!_hasPrimaryKey(pk)) {
    throw new UnknownPrimaryKey(this);
  }

  const options = onRotation != null ? { onRotation } : {};
  const id = this.signedIdVerifier.verified(signedId, {
    purpose: this.combineSignedIdPurposes(purpose),
    ...options,
  });
  if (id != null && id !== false) {
    if (Array.isArray(pk)) {
      const conditions: Record<string, unknown> = {};
      pk.forEach((col, i) => {
        conditions[col] = (id as unknown[])[i];
      });
      return this.findBy(conditions);
    }
    return this.findBy({ [pk]: [id] });
  }
  return null;
}

export async function findSignedBang<T extends typeof Base>(
  this: T,
  signedId: string,
  { purpose, onRotation }: { purpose?: string; onRotation?: OnRotation | null } = {},
): Promise<InstanceType<T>> {
  const options = onRotation != null ? { onRotation } : {};
  const id = this.signedIdVerifier.verify(signedId, {
    purpose: this.combineSignedIdPurposes(purpose),
    ...options,
  });
  return this.find(id);
}

export function combineSignedIdPurposes(modelClass: typeof Base, purpose?: string): string {
  return compactBlank([underscore(modelClass.baseClass.name), toS(purpose)]).join("/");
}
