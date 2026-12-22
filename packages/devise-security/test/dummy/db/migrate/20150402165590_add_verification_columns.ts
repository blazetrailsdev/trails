import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddVerificationColumns extends MIGRATION_CLASS {
  static async up(): Promise<void> {
    await this.nearestDelegate!.addColumn("users", "paranoid_verification_code", "string");
    await this.nearestDelegate!.addColumn("users", "paranoid_verified_at", "datetime");
  }

  static async down(): Promise<void> {
    await this.nearestDelegate!.removeColumn("users", "paranoid_verification_code");
    await this.nearestDelegate!.removeColumn("users", "paranoid_verified_at");
  }
}
