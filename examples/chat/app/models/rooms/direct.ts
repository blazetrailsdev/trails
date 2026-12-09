import { pluck } from "@blazetrails/activesupport";
import { Relation } from "@blazetrails/activerecord";
import { Membership } from "../membership.ts";
import { Room } from "../room.ts";
import type { User } from "../user.ts";

export class Direct extends Room {
  static async findOrCreateFor(users: User[] | Relation<User>): Promise<Direct> {
    return (await this.findFor(users)) ?? (await this.createFor({}, { users }));
  }

  private static async findFor(users: User[] | Relation<User>): Promise<Direct | null> {
    const userIds = [
      ...new Set(
        users instanceof Relation ? await users.pluck("id") : (pluck(users, "id") as number[]),
      ),
    ];

    return await this.where({ id: Membership.where({ user_id: userIds[0] }).select("room_id") })
      .joins(":memberships")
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
