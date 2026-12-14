import { type Duration, hours } from "@blazetrails/activesupport";
import { hasSecurePassword } from "../../lib/secure-password.js";
import { Model } from "../../lib/index.js";

export class SlowPilot extends Model {
  declare readonly passwordResetToken: string;
  declare readonly passwordResetTokenExpiresIn: Duration;

  static expiresIn: number | Duration | null = null;

  static generatesTokenFor(
    purpose: string,
    { expiresIn }: { expiresIn?: number | Duration } = {},
    _block?: (record: unknown) => unknown,
  ): void {
    void purpose;
    SlowPilot.expiresIn = expiresIn ?? null;
  }

  generateTokenFor(purpose: string): string {
    return `${purpose}-token-${SlowPilot.expiresIn}`;
  }

  static {
    hasSecurePassword.call(this, "password", { resetToken: { expiresIn: hours(1) } });
  }
}
