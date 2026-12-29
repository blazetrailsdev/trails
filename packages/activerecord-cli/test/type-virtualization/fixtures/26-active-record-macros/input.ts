export class Account extends Base {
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
