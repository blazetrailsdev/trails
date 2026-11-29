import { Membership } from "../membership.ts";
import { Room } from "../room.ts";
import type { User } from "../user.ts";

// Rooms for direct message chats between users. These act as a singleton, so a single set of users will
// always refer to the same direct room.
export class Direct extends Room {
  static async findOrCreateFor(users: User[]): Promise<Direct> {
    return (await this.findFor(users)) ?? (await this.createFor({}, { users }));
  }

  // Among the first user's rooms, the one whose members are exactly these users: as many
  // memberships as users, and all of them theirs.
  private static async findFor(users: User[]): Promise<Direct | null> {
    const userIds = [...new Set(users.map((user) => user.id))];

    return await this.where({ id: Membership.where({ user_id: userIds[0] }).select("room_id") })
      .joins("memberships")
      .group("id")
      .having(
        "COUNT(*) = :size AND COUNT(CASE WHEN memberships.user_id IN (:user_ids) THEN 1 END) = :size",
        { size: userIds.length, user_ids: userIds },
      )
      .first();
  }

  override defaultInvolvement(): string {
    return "everything";
  }
}
