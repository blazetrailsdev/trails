import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddVerificationAttemptColumn extends MIGRATION_CLASS {
  static async up(): Promise<void> {
    await this.nearestDelegate!.addColumn("users", "paranoid_verification_attempt", "integer", {
      default: 0,
    });
  }

  static async down(): Promise<void> {
    await this.nearestDelegate!.removeColumn("users", "paranoid_verification_attempt");
  }
}
