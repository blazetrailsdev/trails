import {
  camelize,
  type Duration,
  include,
  isPlainObject,
  isPresent,
  minutes,
  runLoadHooks,
  TopLevel,
} from "@blazetrails/activesupport";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Validations } from "./validations.js";
import { Model } from "./model.js";

const MAX_PASSWORD_LENGTH_ALLOWED = 72;

const DEFAULT_RESET_TOKEN_EXPIRES_IN = minutes(15);

const textEncoder = new TextEncoder();

type ResetToken = boolean | { expiresIn?: number | Duration };

export class SecurePassword {
  static minCost: boolean = false;
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace SecurePassword {
  export interface ClassMethods {
    hasSecurePassword(
      attribute?: string,
      options?: { validations?: boolean; resetToken?: ResetToken },
    ): void;
  }

  export type InstanceMethodsOnActivation<Attribute extends string = "password"> = {
    [K in Attribute | `${Attribute}Confirmation` | `${Attribute}Challenge`]?: unknown;
  } & {
    readonly [K in `${Attribute}Salt`]?: string | null;
  };
}

/** @inventedArm throw — PERMANENT */
export function hasSecurePassword(
  this: object,
  attribute: string = "password",
  {
    validations = true,
    resetToken = true,
  }: { validations?: boolean; resetToken?: ResetToken } = {},
) {
  try {
    if (TopLevel.BCrypt === undefined) throw new LoadError("cannot load such file -- bcrypt");
  } catch (error) {
    if (!(error instanceof LoadError)) throw error;
    warn(
      "You don't have bcrypt installed in your application. Please add it to your Gemfile and run bundle install.",
    );
    throw error;
  }

  const digestAttr = `${attribute}_digest`;
  const challengeAttr = `${attribute}Challenge`;

  include(this, new InstanceMethodsOnActivation(attribute, { resetToken }));

  if (validations) {
    include(this, Validations);
    const klass = this as unknown as typeof Model;

    klass.validate((record: Model) => {
      if (!isPresent(publicSend(record, digestAttr))) record.errors.add(attribute, ":blank");
    });

    klass.validate((record: Model) => {
      const challenge = publicSend(record, challengeAttr);
      if (challenge != null && challenge !== false) {
        const digestWas = rbObjRespondTo(record, `${digestAttr}Was`)
          ? (publicSend(record, `${digestAttr}Was`) as string | null | undefined)
          : undefined;
        if (
          !(
            isPresent(digestWas) &&
            new TopLevel.BCrypt!.Password(digestWas as string).isPassword(challenge)
          )
        ) {
          record.errors.add(challengeAttr);
        }
      }
    });

    klass.validate((record: Model) => {
      const passwordValue = publicSend(record, attribute) as string | null;
      if (
        isPresent(passwordValue) &&
        textEncoder.encode(passwordValue as string).length > MAX_PASSWORD_LENGTH_ALLOWED
      ) {
        record.errors.add(attribute, ":password_too_long");
      }
    });

    klass.validatesConfirmationOf(attribute, { allowNil: true });
  }

  const tokenHost = this as TokenHost;
  if (resetToken && typeof tokenHost.generatesTokenFor === "function") {
    const resetTokenExpiresIn = isPlainObject(resetToken)
      ? resetToken.expiresIn
      : DEFAULT_RESET_TOKEN_EXPIRES_IN;

    Object.defineProperty(tokenHost.prototype, `${attribute}ResetTokenExpiresIn`, {
      get() {
        return resetTokenExpiresIn;
      },
      configurable: true,
    });

    tokenHost.generatesTokenFor(
      `${attribute}_reset`,
      { expiresIn: resetTokenExpiresIn },
      (record: Model) => {
        const salt = publicSend(record, `${attribute}Salt`) as string | null;
        return salt?.slice(-10) ?? null;
      },
    );

    const findByMethod = `findBy${camelize(attribute)}ResetToken`;
    Object.defineProperty(this, findByMethod, {
      value: function (this: TokenHost, token: string) {
        return this.findByTokenFor!(`${attribute}_reset`, token);
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(this, `${findByMethod}Bang`, {
      value: function (this: TokenHost, token: string) {
        return this.findByTokenForBang!(`${attribute}_reset`, token);
      },
      writable: true,
      configurable: true,
    });
  }
}

interface TokenHost {
  prototype: object;
  generatesTokenFor?: (
    purpose: string,
    options: { expiresIn?: number | Duration },
    block: (record: Model) => unknown,
  ) => void;
  findByTokenFor?: (purpose: string, token: string) => unknown;
  findByTokenForBang?: (purpose: string, token: string) => unknown;
}

function publicSend(record: object, name: string): unknown {
  return Reflect.get(record, name);
}

export class InstanceMethodsOnActivation {
  constructor(attribute: string, options: { resetToken: ResetToken }) {
    const digestAttr = `${attribute}_digest`;
    const passwordIvar = `_${attribute}`;
    const confirmationIvar = `_${attribute}Confirmation`;
    const challengeIvar = `_${attribute}Challenge`;

    Object.defineProperty(this, attribute, {
      get(this: Record<string, unknown>) {
        return (this[passwordIvar] as string | null | undefined) ?? null;
      },
      set(this: Record<string, unknown>, unencryptedPassword: unknown) {
        if (unencryptedPassword == null) {
          this[passwordIvar] = null;
          publicSendWriter(this, digestAttr, null);
        } else if ((unencryptedPassword as string).length !== 0) {
          this[passwordIvar] = unencryptedPassword;
          const cost = SecurePassword.minCost
            ? TopLevel.BCrypt!.Engine.MIN_COST
            : TopLevel.BCrypt!.Engine.cost;
          publicSendWriter(
            this,
            digestAttr,
            TopLevel.BCrypt!.Password.create(unencryptedPassword, { cost }),
          );
        }
      },
      enumerable: true,
      configurable: true,
    });

    Object.defineProperty(this, `${attribute}Confirmation`, {
      get(this: Record<string, unknown>) {
        return this[confirmationIvar] ?? null;
      },
      set(this: Record<string, unknown>, value: unknown) {
        this[confirmationIvar] = value;
      },
      enumerable: true,
      configurable: true,
    });

    Object.defineProperty(this, `${attribute}Challenge`, {
      get(this: Record<string, unknown>) {
        return this[challengeIvar] ?? null;
      },
      set(this: Record<string, unknown>, value: unknown) {
        this[challengeIvar] = value;
      },
      enumerable: true,
      configurable: true,
    });

    const authenticateAttribute = function (this: Model, unencryptedPassword: unknown) {
      const attributeDigest = publicSend(this, digestAttr) as string | null;
      return (
        isPresent(attributeDigest) &&
        new TopLevel.BCrypt!.Password(attributeDigest as string).isPassword(unencryptedPassword) &&
        this
      );
    };
    Reflect.set(this, `authenticate${camelize(attribute)}`, authenticateAttribute);

    Object.defineProperty(this, `${attribute}Salt`, {
      get(this: Model) {
        const attributeDigest = publicSend(this, digestAttr) as string | null;
        return isPresent(attributeDigest)
          ? new TopLevel.BCrypt!.Password(attributeDigest as string).salt
          : null;
      },
      enumerable: true,
      configurable: true,
    });

    if (attribute === "password") Reflect.set(this, "authenticate", authenticateAttribute);

    if (options.resetToken) {
      Object.defineProperty(this, `${attribute}ResetToken`, {
        get(this: { generateTokenFor(purpose: string): string }) {
          return this.generateTokenFor(`${attribute}_reset`);
        },
        enumerable: true,
        configurable: true,
      });
    }
  }
}

function publicSendWriter(record: object, name: string, value: unknown): void {
  Reflect.set(record, name, value);
}

runLoadHooks("active_model_secure_password", SecurePassword);
