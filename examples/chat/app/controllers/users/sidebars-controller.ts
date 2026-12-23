import type { MembershipRelation } from "../../models/membership.ts";
import { including } from "@blazetrails/activesupport";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import { Membership } from "../../models/membership.ts";
import { User } from "../../models/user.ts";

export class SidebarsController extends ApplicationController {
  static readonly DIRECT_PLACEHOLDERS = 20;

  declare directMemberships: MembershipRelation;
  declare otherMemberships: MembershipRelation;
  declare directPlaceholderUsers: User[];

  async show(): Promise<void> {
    const visibleMemberships = Current.user!.memberships.visible();
    this.directMemberships = visibleMemberships.withDirectRooms();
    this.otherMemberships = visibleMemberships.withOrderedRoom().withoutDirectRooms();

    this.directPlaceholderUsers = await this.findDirectPlaceholderUsers();
  }

  private async findDirectPlaceholderUsers(): Promise<User[]> {
    const excludeUserIds = including(
      await this.userIdsAlreadyInDirectRoomsWithCurrentUser(),
      Current.user!.id,
    );
    return User.active()
      .where()
      .not({ id: excludeUserIds })
      .order(":created_at")
      .limit(Math.max(SidebarsController.DIRECT_PLACEHOLDERS - excludeUserIds.length, 0));
  }

  private async userIdsAlreadyInDirectRoomsWithCurrentUser(): Promise<unknown[]> {
    return [
      ...new Set(
        (await Membership.where({
          room_id: await (
            Current.user!.rooms as unknown as {
              directs(): { pluck(c: string): Promise<unknown[]> };
            }
          )
            .directs()
            .pluck("id"),
        }).pluck("user_id")) as unknown[],
      ),
    ];
  }
}
