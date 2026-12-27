import { LockedOutUser } from "../../controllers/demo/locked-out-user.ts";
import type { User } from "../../models/user.ts";

export const LockedOutUserHelper = {
  /** For the demo buttons, which production does not show. */
  lockedOutUser(this: { session: { get(key: string): unknown } }): Promise<User | null> {
    return LockedOutUser.find(this.session);
  },
};
