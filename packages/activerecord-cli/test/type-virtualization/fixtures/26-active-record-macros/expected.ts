export class Account extends Base {
  declare passwordSalt: string | null;
  declare authenticatePassword: (unencryptedPassword: unknown) => false | this;
  declare authenticate: (unencryptedPassword: unknown) => false | this;
  declare passwordResetToken: string;
  declare passwordResetTokenExpiresIn: import("@blazetrails/activesupport").Duration;
  declare static findByPasswordResetToken: <T>(this: { prototype: T }, token: unknown) => Promise<T | null>;
  declare static findByPasswordResetTokenBang: <T>(this: { prototype: T }, token: unknown) => Promise<T>;
  declare recoveryPinSalt: string | null;
  declare authenticateRecoveryPin: (unencryptedPassword: unknown) => false | this;
  declare theme_optionsChanged: () => boolean;
  declare theme_optionsChange: () => [unknown, unknown] | null;
  declare theme_optionsWas: () => unknown;
  declare isSavedChangeToTheme_options: () => boolean;
  declare savedChangeToTheme_options: () => [unknown, unknown] | null;
  declare theme_optionsBeforeLastSave: () => unknown;
  declare ui_colorChanged: () => boolean;
  declare ui_colorChange: () => [unknown, unknown] | null;
  declare ui_colorWas: () => unknown;
  declare isSavedChangeToUi_color: () => boolean;
  declare savedChangeToUi_color: () => [unknown, unknown] | null;
  declare ui_colorBeforeLastSave: () => unknown;
  declare _bareChanged: () => boolean;
  declare _bareChange: () => [unknown, unknown] | null;
  declare _bareWas: () => unknown;
  declare isSavedChangeTo_bare: () => boolean;
  declare savedChangeTo_bare: () => [unknown, unknown] | null;
  declare _bareBeforeLastSave: () => unknown;
  declare static entryableTypes: string[];
  declare entryableClass: typeof import("@blazetrails/activerecord").Base;
  declare entryableName: String & { readonly [query: `is${string}`]: () => boolean };
  declare buildEntryable: (...params: unknown[]) => import("@blazetrails/activerecord").Base;
  declare static messages: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare isMessage: () => boolean;
  declare message: import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('entryable') in the controller, typed Preloaded<Account, 'entryable'>">;
  declare messageUuid: string | number | bigint | null | undefined;
  declare static accessNoticeMessages: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare isAccessNoticeMessage: () => boolean;
  declare accessNoticeMessage: import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('entryable') in the controller, typed Preloaded<Account, 'entryable'>">;
  declare accessNoticeMessageUuid: string | number | bigint | null | undefined;
  declare setPostsAttributes: (attributes: unknown) => Promise<void> | void;
  declare static targetTypes: string[];
  declare targetClass: typeof import("@blazetrails/activerecord").Base;
  declare targetName: String & { readonly [query: `is${string}`]: () => boolean };
  declare buildTarget: (...params: unknown[]) => import("@blazetrails/activerecord").Base;
  declare protected _isAAccount: void;

  static {
    this.hasSecurePassword();
    this.hasSecurePassword("recoveryPin", { validations: false, resetToken: false });
    this.hasSecureToken("auth_token");
    this.store("options", { accessors: ["theme"], suffix: true });
    this.storeAccessor("settings", ["color"], { prefix: "ui" });
    this.storeAccessor("settings", ["bare"], { prefix: "" });
    this.delegatedType("entryable", {
      types: ["Message", "Access::NoticeMessage"],
      primaryKey: "uuid",
    });
    this.acceptsNestedAttributesFor("posts", { allowDestroy: true });
    this.hasSecureToken(NAME);
    this.storeAccessor(STORE, "skipped");
    this.storeAccessor("settings", KEY, { prefix: PREFIX });
    this.delegatedType("target", { types: TYPES, primaryKey: KEY });
  }

  declare auth_token: string | null;
  declare regenerateAuthToken: () => Promise<true>;
}
export interface Account {
  get password(): string | null;
  set password(value: unknown);
  get passwordConfirmation(): string | null;
  set passwordConfirmation(value: unknown);
  get passwordChallenge(): string | null;
  set passwordChallenge(value: unknown);
  get recoveryPin(): string | null;
  set recoveryPin(value: unknown);
  get recoveryPinConfirmation(): string | null;
  set recoveryPinConfirmation(value: unknown);
  get recoveryPinChallenge(): string | null;
  set recoveryPinChallenge(value: unknown);
  get theme_options(): unknown;
  set theme_options(value: unknown);
  get ui_color(): unknown;
  set ui_color(value: unknown);
  get _bare(): unknown;
  set _bare(value: unknown);
  get entryable(): import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('entryable') in the controller, typed Preloaded<Account, 'entryable'>">;
  set entryable(value: import("@blazetrails/activerecord").Base | null);
  get target(): import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('target') in the controller, typed Preloaded<Account, 'target'>">;
  set target(value: import("@blazetrails/activerecord").Base | null);
  id: string | number | bigint | null | undefined;
  constructor: typeof Account;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    messages<__Relation extends { _take?: Account | { _retypes(): Account } | null; model: abstract new (...args: any[]) => Account | (import("@blazetrails/activerecord").Base & { _retypes(): Account }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    accessNoticeMessages<__Relation extends { _take?: Account | { _retypes(): Account } | null; model: abstract new (...args: any[]) => Account | (import("@blazetrails/activerecord").Base & { _retypes(): Account }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
