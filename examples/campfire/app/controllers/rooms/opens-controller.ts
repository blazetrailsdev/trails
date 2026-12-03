import type { UserRelation } from "../../models/user.ts";
import { RoomsController } from "../rooms-controller.ts";
import { Current } from "../../models/current.ts";
import type { Room } from "../../models/room.ts";
import { Open } from "../../models/rooms/open.ts";
import { User } from "../../models/user.ts";

export class OpensController extends RoomsController {
  static readonly DEFAULT_ROOM_NAME = "New room";

  declare users: UserRelation;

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
    this.room = new Open({ name: OpensController.DEFAULT_ROOM_NAME });
    this.users = User.active().ordered();
  }

  async create(): Promise<void> {
    const room = await Open.createFor(this.roomParams() as never, { users: Current.user! });

    await this.broadcastCreateRoom(room);
    await this.redirectTo(this.roomUrl(room));
  }

  async edit(): Promise<void> {
    this.users = User.active().ordered();
  }

  async update(): Promise<void> {
    await this.room.updateBang(this.roomParams());

    await this.broadcastUpdateRoom();
    await this.redirectTo(this.roomUrl(this.room));
  }

  private forceRoomType(): void {
    this.room = this.room.becomesBang(Open);
  }

  protected override roomScope(): { findBy(attrs: Record<string, unknown>): Promise<Room | null> } {
    return (
      Current.user!.rooms as unknown as {
        withoutDirects(): ReturnType<RoomsController["roomScope"]>;
      }
    ).withoutDirects();
  }

  private async broadcastCreateRoom(room: Room): Promise<void> {
    await this.broadcastPrependTo("rooms", {
      target: "shared_rooms",
      partial: "users/sidebars/rooms/shared",
      locals: { room },
    });
  }

  private async broadcastUpdateRoom(): Promise<void> {
    await this.broadcastReplaceTo("rooms", {
      target: [this.room, "list"],
      partial: "users/sidebars/rooms/shared",
      locals: { room: this.room },
    });
  }
}
