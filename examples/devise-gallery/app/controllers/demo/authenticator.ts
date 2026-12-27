import { TwoFactorUser } from "../../models/two-factor-user.ts";

/** Stands in for an authenticator app, for the account last signed in to in this browser. */
export class Authenticator {
  static readonly KEY = "authenticator_user_id";

  static async find(session: { get(key: string): unknown }): Promise<TwoFactorUser | null> {
    const id = await session.get(this.KEY);
    const user = id == null ? null : await TwoFactorUser.findBy({ id });
    return user?.otp_secret == null ? null : user;
  }
}
