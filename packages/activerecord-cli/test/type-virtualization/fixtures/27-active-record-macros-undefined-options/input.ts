export class Account extends Base {
  static {
    this.hasSecurePassword("password", undefined);
    this.hasSecurePassword("pin", { resetToken: undefined });
    this.storeAccessor("settings", ["color"], { prefix: undefined, suffix: undefined });
    this.delegatedType("entryable", { types: ["Message"], primaryKey: undefined });
  }
}
