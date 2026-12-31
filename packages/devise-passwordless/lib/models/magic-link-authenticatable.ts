import {
  Concern,
  constantize,
  extend,
  isBlank,
  mattrAccessor,
  minutes,
  stripHeredoc,
  type Duration,
} from "@blazetrails/activesupport";
import type { ModelClass } from "@blazetrails/devise/models.js";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { defineAccessorHalf, rbClassInstanceMethods } from "@blazetrails/ruby-compat/object";
import { Devise } from "../namespaces.js";
import "../strategies/magic-link-authenticatable.js";
import "../hooks/magic-link-authenticatable.js";

type Options = Record<string, unknown>;

interface Tokenizer {
  encode(resource: unknown, ...args: unknown[]): string;
  decode(...args: unknown[]): Promise<[unknown, Options]>;
}

interface MagicLinkAuthenticatableClass {
  passwordlessTokenizer: string | (Tokenizer & ModelClass);
  passwordlessLoginWithin: Duration;
  passwordlessExpireOldTokensOnSignIn: boolean;
  _passwordlessTokenizerClass?: Tokenizer;
  passwordlessTokenizerClass(): Tokenizer;
  findForAuthentication(conditions: unknown): Promise<unknown>;
}

interface MagicLinkAuthenticatableRecord extends MagicLinkAuthenticatable {
  sendDeviseNotification(notification: string, ...args: unknown[]): Promise<void>;
}

export const ClassMethods = {
  passwordlessTokenizerClass(this: MagicLinkAuthenticatableClass): Tokenizer {
    if (!Object.hasOwn(this, "_passwordlessTokenizerClass")) {
      this._passwordlessTokenizerClass =
        typeof this.passwordlessTokenizer === "function"
          ? this.passwordlessTokenizer
          : ((this.passwordlessTokenizer.startsWith("::")
              ? constantize(this.passwordlessTokenizer)
              : constantize(`Devise::Passwordless::${this.passwordlessTokenizer}`)) as Tokenizer);
    }
    return this._passwordlessTokenizerClass!;
  },

  decodePasswordlessToken(
    this: MagicLinkAuthenticatableClass,
    ...args: unknown[]
  ): Promise<[unknown, Options]> {
    return this.passwordlessTokenizerClass().decode(...args);
  },

  findForMagicLinkAuthentication(
    this: MagicLinkAuthenticatableClass,
    conditions: unknown,
  ): Promise<unknown> {
    return this.findForAuthentication(conditions);
  },
};
Devise.Models!.config(
  ClassMethods,
  "passwordlessTokenizer",
  "passwordlessLoginWithin",
  "passwordlessExpireOldTokensOnSignIn",
);

export class MagicLinkAuthenticatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  declare isPasswordRequired: () => boolean;
  declare readonly password: string | null;

  static {
    if (!rbClassInstanceMethods(this).includes("isPasswordRequired")) {
      rbModDefineMethod(this, "isPasswordRequired", function (): boolean {
        return false;
      });
    }

    if (!rbClassInstanceMethods(this).includes("password")) {
      rbModDefineMethod(this, "password", {
        get(): string | null {
          return null;
        },
      });
    }
  }

  encodePasswordlessToken(...args: unknown[]): string {
    return (this.constructor as unknown as MagicLinkAuthenticatableClass)
      .passwordlessTokenizerClass()
      .encode(this, ...args);
  }

  async sendMagicLink(
    this: MagicLinkAuthenticatableRecord,
    { rememberMe = false, ...kwargs }: Options & { rememberMe?: unknown } = {},
  ): Promise<void> {
    const token = this.encodePasswordlessToken();
    await this.sendDeviseNotification("magicLink", token, rememberMe, kwargs);
  }

  afterMagicLinkAuthentication(): void {}

  isActiveForMagicLinkAuthentication(): boolean {
    return true;
  }

  magicLinkInactiveMessage(): string {
    return ":magic_link_invalid";
  }
}

extend(MagicLinkAuthenticatable, Concern);
Object.defineProperty(MagicLinkAuthenticatable, "ClassMethods", { value: ClassMethods });

constSet(Devise.Models!, "MagicLinkAuthenticatable", MagicLinkAuthenticatable);

mattrAccessor.call(Devise, "passwordlessTokenizer");
Devise.passwordlessTokenizer = null;
const { get: storedPasswordlessTokenizer } = Object.getOwnPropertyDescriptor(
  Devise,
  "passwordlessTokenizer",
) as { get: () => unknown };
export function passwordlessTokenizer(): unknown {
  const tokenizer = storedPasswordlessTokenizer.call(Devise);
  if (isBlank(tokenizer)) {
    Devise.Passwordless.deprecator().warn(
      stripHeredoc(`        [Devise-Passwordless] \`Devise.passwordless_tokenizer\` is a required
        config option. If you are upgrading to Devise-Passwordless 1.0 from
        a previous install, you should use "MessageEncryptorTokenizer" for
        backwards compatibility. New installs are templated with
        "SignedGlobalIDTokenizer". Read the README for a comparison of
        options and UPGRADING for upgrade instructions. Execution will
        now proceed with a value of "MessageEncryptorTokenizer" but future
        releases will raise an error if this option is unset.
`),
    );

    return "MessageEncryptorTokenizer";
  } else {
    return tokenizer;
  }
}
defineAccessorHalf(Devise, "passwordlessTokenizer", { get: passwordlessTokenizer });

mattrAccessor.call(Devise, "passwordlessLoginWithin");
Devise.passwordlessLoginWithin = minutes(20);

mattrAccessor.call(Devise, "passwordlessSecretKey");
Devise.passwordlessSecretKey = null;

mattrAccessor.call(Devise, "passwordlessExpireOldTokensOnSignIn");
Devise.passwordlessExpireOldTokensOnSignIn = false;

declare module "@blazetrails/devise/devise.js" {
  namespace Devise {
    namespace Models {
      interface MagicLinkAuthenticatable extends MagicLinkAuthenticatable.InstanceMethods {
        get password(): string | null;
      }

      namespace MagicLinkAuthenticatable {
        interface InstanceMethods {
          isPasswordRequired(): boolean | Promise<boolean>;
          encodePasswordlessToken(...args: unknown[]): string;
          sendMagicLink(options?: Options & { rememberMe?: unknown }): Promise<void>;
          afterMagicLinkAuthentication(): void | Promise<void>;
          isActiveForMagicLinkAuthentication(): boolean;
          magicLinkInactiveMessage(): string;
        }

        interface ClassMethods extends Pick<
          MagicLinkAuthenticatableClass,
          | "passwordlessTokenizer"
          | "passwordlessLoginWithin"
          | "passwordlessExpireOldTokensOnSignIn"
          | "passwordlessTokenizerClass"
        > {
          decodePasswordlessToken<T>(
            this: ModelClass<T>,
            ...args: unknown[]
          ): Promise<[T | null, Options]>;
          findForMagicLinkAuthentication<T>(
            this: ModelClass<T>,
            conditions: Options,
          ): Promise<T | null>;
        }
      }
    }
  }
}
