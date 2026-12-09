import { Time } from "@blazetrails/date";
import { hours } from "@blazetrails/activesupport";
import { ApplicationRecord } from "./application-record.ts";
import { User } from "./user.ts";

export class Session extends ApplicationRecord {
  static readonly ACTIVITY_REFRESH_RATE = hours(1);

  declare token: string;
  declare user_id: number;
  declare ip_address: string | null;
  declare user_agent: string | null;
  declare last_active_at: Time;
  declare user: Promise<User>;

  static {
    this.hasSecureToken();

    this.belongsTo("user");

    this.beforeCreate(function (this: Session) {
      this.last_active_at ??= Time.now();
    });

    this.validate(":userPasswordUnchanged", { on: "create" });
  }

  async resume({
    userAgent,
    ipAddress,
  }: {
    userAgent: string | null;
    ipAddress: string | null;
  }): Promise<void> {
    if (this.last_active_at.isBefore(Session.ACTIVITY_REFRESH_RATE.ago())) {
      await this.updateBang({
        user_agent: userAgent,
        ip_address: ipAddress,
        last_active_at: Time.now(),
      });
    }
  }

  private async userPasswordUnchanged(): Promise<void> {
    const digest = await User.uncached(() =>
      User.where({ id: this.user_id }).pick("password_digest"),
    );
    if (digest !== (await this.user).password_digest) {
      this.errors.add("user", "invalid");
    }
  }
}
