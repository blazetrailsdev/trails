import type { UserRelation } from "../../models/user.ts";
import { partition } from "@blazetrails/ruby-compat";
import { RoomsController } from "../rooms-controller.ts";
import { Current } from "../../models/current.ts";
import type { Room } from "../../models/room.ts";
import { Closed } from "../../models/rooms/closed.ts";
import { User } from "../../models/user.ts";

export class ClosedsController extends RoomsController {
  static readonly DEFAULT_ROOM_NAME = "New room";

  declare users: UserRelation;
  declare selectedUsers: User[];
  declare unselectedUsers: User[];

  static {
    this.beforeAction(":setRoom", { only: ["show", "edit", "update"] });
    this.beforeAction(":ensureCanAdminister", { only: ["update"] });
    this.beforeAction(":rememberLastRoomVisited", { only: "show" });
    this.beforeAction(":forceRoomType", { only: ["edit", "update"] });
    this.beforeAction(":ensurePermissionToCreateRooms", { only: ["new", "create"] });
  }

  override async show(): Promise<void> {
    await this.redirectTo(this.roomUrl(this.room));
  }

  async new(): Promise<void> {
    this.room = new Closed({ name: ClosedsController.DEFAULT_ROOM_NAME });
    this.users = User.active().ordered();
  }

  async create(): Promise<void> {
    const room = await Closed.createFor(this.roomParams() as never, { users: this.grantees() });

    await this.broadcastCreateRoom(room);
    await this.redirectTo(this.roomUrl(room));
  }

  async edit(): Promise<void> {
    const selectedUserIds = (await this.room.users.pluck("id")) as unknown[];
    [this.selectedUsers, this.unselectedUsers] = partition(
      await User.active().ordered().toArray(),
      (user: User) => selectedUserIds.includes(user.id),
    );
  }

  async update(): Promise<void> {
    await this.room.updateBang(this.roomParams());
    await (this.room.memberships as unknown as RevisableMemberships).revise({
      granted: this.grantees(),
      revoked: this.revokees(),
    });

    await this.broadcastUpdateRoom();
    await this.redirectTo(this.roomUrl(this.room));
  }

  private forceRoomType(): void {
    this.room = this.room.becomesBang(Closed);
  }

  protected override roomScope(): { findBy(attrs: Record<string, unknown>): Promise<Room | null> } {
    return (
      Current.user!.rooms as unknown as {
        withoutDirects(): ReturnType<RoomsController["roomScope"]>;
      }
    ).withoutDirects();
  }

  private grantees(): ReturnType<typeof User.where> {
    return User.where({ id: this.granteeIds() });
  }

  private revokees(): unknown {
    return this.room.users.where().not({ id: this.granteeIds() });
  }

  private granteeIds(): unknown[] {
    return this.params.fetch("user_ids", []) as unknown[];
  }

  private async broadcastCreateRoom(room: Room): Promise<void> {
    await this.eachUserAndHtmlFor(room, async (user, html) => {
      await this.broadcastPrependTo(user, "rooms", { target: "shared_rooms", html });
    });
  }

  private async broadcastUpdateRoom(): Promise<void> {
    await this.eachUserAndHtmlFor(this.room, async (user, html) => {
      await this.broadcastReplaceTo(user, "rooms", { target: [this.room, "list"], html });
    });
  }

  private async eachUserAndHtmlFor(
    room: Room,
    block: (user: User, html: string) => Promise<void>,
  ): Promise<User[]> {
    const html = await this.renderToString({
      partial: "users/sidebars/rooms/shared",
      locals: { room },
    });

    const users = await room.users.toArray();
    for (const user of users) await block(user, html);
    return users;
  }
}

interface RevisableMemberships {
  revise(options: { granted: unknown; revoked: unknown }): Promise<void>;
}
