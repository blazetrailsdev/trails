import { Authenticator } from "../../controllers/demo/authenticator.ts";
import type { TwoFactorUser } from "../../models/two-factor-user.ts";

export const AuthenticatorHelper = {
  /** For the demo button, which production does not show. */
  authenticatorUser(this: {
    session: { get(key: string): unknown };
  }): Promise<TwoFactorUser | null> {
    return Authenticator.find(this.session);
  },
};
