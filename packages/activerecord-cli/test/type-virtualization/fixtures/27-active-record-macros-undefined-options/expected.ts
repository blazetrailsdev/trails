export class Account extends Base {
  declare passwordSalt: string | null;
  declare authenticatePassword: (unencryptedPassword: unknown) => false | this;
  declare authenticate: (unencryptedPassword: unknown) => false | this;
  declare passwordResetToken: string;
  declare passwordResetTokenExpiresIn: import("@blazetrails/activesupport").Duration;
  declare static findByPasswordResetToken: (token: unknown) => Promise<Account | null>;
  declare static findByPasswordResetTokenBang: (token: unknown) => Promise<Account>;
  declare pinSalt: string | null;
  declare authenticatePin: (unencryptedPassword: unknown) => false | this;
  declare pinResetToken: string;
  declare pinResetTokenExpiresIn: import("@blazetrails/activesupport").Duration;
  declare static findByPinResetToken: (token: unknown) => Promise<Account | null>;
  declare static findByPinResetTokenBang: (token: unknown) => Promise<Account>;
  declare colorChanged: () => boolean;
  declare colorChange: () => [unknown, unknown] | null;
  declare colorWas: () => unknown;
  declare isSavedChangeToColor: () => boolean;
  declare savedChangeToColor: () => [unknown, unknown] | null;
  declare colorBeforeLastSave: () => unknown;
  declare static entryableTypes: string[];
  declare entryableClass: typeof import("@blazetrails/activerecord").Base;
  declare entryableName: String & { readonly [query: `is${string}`]: () => boolean };
  declare buildEntryable: (...params: unknown[]) => import("@blazetrails/activerecord").Base;
  declare static messages: () => import("@blazetrails/activerecord").Relation<Account>;
  declare isMessage: () => boolean;
  declare message: import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('entryable') in the controller, typed Preloaded<Account, 'entryable'>">;
  declare messageId: import("@blazetrails/activerecord").PrimaryKeyValue | null;

  static {
    this.hasSecurePassword("password", undefined);
    this.hasSecurePassword("pin", { resetToken: undefined });
    this.storeAccessor("settings", ["color"], { prefix: undefined, suffix: undefined });
    this.delegatedType("entryable", { types: ["Message"], primaryKey: undefined });
  }
}
export interface Account {
  get password(): string | null;
  set password(value: unknown);
  get passwordConfirmation(): string | null;
  set passwordConfirmation(value: unknown);
  get passwordChallenge(): string | null;
  set passwordChallenge(value: unknown);
  get pin(): string | null;
  set pin(value: unknown);
  get pinConfirmation(): string | null;
  set pinConfirmation(value: unknown);
  get pinChallenge(): string | null;
  set pinChallenge(value: unknown);
  get color(): unknown;
  set color(value: unknown);
  get entryable(): import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('entryable') in the controller, typed Preloaded<Account, 'entryable'>">;
  set entryable(value: import("@blazetrails/activerecord").Base | null);
  constructor: typeof Account;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    messages(this: import("@blazetrails/activerecord").Relation<Account, boolean> | import("@blazetrails/activerecord").CollectionProxy<Account>): import("@blazetrails/activerecord").Relation<Account>;
  }
}
