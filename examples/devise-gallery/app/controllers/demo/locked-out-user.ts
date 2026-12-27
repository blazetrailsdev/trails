import { User } from "../../models/user.ts";

/** Finds the account that this visitor locked, for "Let the lock run out". */
export class LockedOutUser {
  /** `config/initializers/demo.ts` puts the lock in the session. Null once that lock has ended. */
  static async find(session: { get(key: string): unknown }): Promise<User | null> {
    const lock = (await session.get("locked_out_user")) as Record<string, unknown> | null;
    if (lock == null) return null;
    const user = await User.findBy({ id: lock.id, locked_at: lock.locked_at });
    return user?.isAccessLocked() ? user : null;
  }
}
