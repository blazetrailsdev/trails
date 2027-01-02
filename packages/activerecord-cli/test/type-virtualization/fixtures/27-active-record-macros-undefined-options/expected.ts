export class Account extends Base {
  declare passwordSalt: string | null;
  declare authenticatePassword: (unencryptedPassword: unknown) => false | this;
  declare authenticate: (unencryptedPassword: unknown) => false | this;
  declare passwordResetToken: string;
  declare passwordResetTokenExpiresIn: import("@blazetrails/activesupport").Duration;
  declare static findByPasswordResetToken: <T>(this: { prototype: T }, token: unknown) => Promise<T | null>;
  declare static findByPasswordResetTokenBang: <T>(this: { prototype: T }, token: unknown) => Promise<T>;
  declare pinSalt: string | null;
  declare authenticatePin: (unencryptedPassword: unknown) => false | this;
  declare pinResetToken: string;
  declare pinResetTokenExpiresIn: import("@blazetrails/activesupport").Duration;
  declare static findByPinResetToken: <T>(this: { prototype: T }, token: unknown) => Promise<T | null>;
  declare static findByPinResetTokenBang: <T>(this: { prototype: T }, token: unknown) => Promise<T>;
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
  declare static messages: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare isMessage: () => boolean;
  declare message: import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('entryable') in the controller, typed Preloaded<Account, 'entryable'>">;
  declare messageId: string | number | bigint | null | undefined;
  declare protected _isAAccount: void;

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
  id: string | number | bigint | null | undefined;
  constructor: typeof Account;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    messages<__Relation extends { _take?: Account | { _retypes(): Account } | null; model: abstract new (...args: any[]) => Account | (import("@blazetrails/activerecord").Base & { _retypes(): Account }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
