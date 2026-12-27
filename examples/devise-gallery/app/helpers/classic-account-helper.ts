import { LockedOutUser } from "../controllers/demo/locked-out-user.ts";
import type { User } from "../models/user.ts";

export const ClassicAccountHelper = {
  /** For the demo buttons, which production does not show. */
  lockedOutUser(this: { session: { get(key: string): unknown } }): Promise<User | null> {
    return LockedOutUser.find(this.session);
  },
};
