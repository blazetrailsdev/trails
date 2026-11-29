import { isPresent, kernelArray } from "@blazetrails/activesupport";
import type { CollectionProxy, Relation } from "@blazetrails/activerecord";
import { ApplicationRecord } from "./application-record.ts";
import { Current } from "./current.ts";
import { Membership, type MembershipScopes } from "./membership.ts";
import type { Message } from "./message.ts";
import { User } from "./user.ts";
import { DestroyJob } from "../jobs/room/destroy-job.ts";
import { PushMessageJob } from "../jobs/room/push-message-job.ts";

export interface RoomScopes {
  opens(): RoomRelation;
  closeds(): RoomRelation;
  directs(): RoomRelation;
  withoutDirects(): RoomRelation;
  ordered(): RoomRelation;
}

export type RoomRelation = Relation<Room> & RoomScopes;

export interface MembershipsExtension {
  grantTo(users: User | User[] | Relation<User>): Promise<unknown>;
  revokeFrom(users: User | User[] | Relation<User>): Promise<unknown>;
  revise(options?: { granted?: User[]; revoked?: User[] }): Promise<void>;
}

interface ExtensionHost {
  proxyAssociation: { owner: Room };
  destroyBy(conditions: Record<string, unknown>): Promise<unknown>;
  transaction<T>(block: () => Promise<T>): Promise<T>;
}

export class Room extends ApplicationRecord {
  declare name: string | null;
  declare type: string;
  declare creator_id: number;
  declare memberships: CollectionProxy<Membership> & MembershipScopes & MembershipsExtension;
  declare users: CollectionProxy<User>;
  declare messages: CollectionProxy<Message>;
  declare creator: Promise<User>;

  declare static opens: () => RoomRelation;
  declare static closeds: () => RoomRelation;
  declare static directs: () => RoomRelation;
  declare static withoutDirects: () => RoomRelation;
  declare static ordered: () => RoomRelation;

  static {
    this.hasMany("memberships", { dependent: "deleteAll" }, (ext: Record<string, unknown>) => {
      Object.assign(ext, {
        async grantTo(this: ExtensionHost, users: unknown): Promise<unknown> {
          const room = this.proxyAssociation.owner;
          return await Membership.insertAll(
            kernelArray(users).map((user) => ({
              room_id: room.id,
              user_id: (user as User).id,
              involvement: room.defaultInvolvement(),
            })),
          );
        },

        async revokeFrom(this: ExtensionHost, users: unknown): Promise<unknown> {
          return await this.destroyBy({ user: users });
        },

        async revise(
          this: ExtensionHost & MembershipsExtension,
          { granted = [], revoked = [] }: { granted?: User[]; revoked?: User[] } = {},
        ): Promise<void> {
          await this.transaction(async () => {
            if (isPresent(granted)) await this.grantTo(granted);
            if (isPresent(revoked)) await this.revokeFrom(revoked);
          });
        },
      });
    });

    this.hasMany("users", { through: "memberships" });
    this.hasMany("messages", { dependent: "destroy" });

    this.belongsTo("creator", { className: "User", default: () => Current.user });

    this.validate(":directRoomsKeepTheirType", { on: "update" });

    this.scope("opens", function () {
      return this.where({ type: "Rooms::Open" });
    });
    this.scope("closeds", function () {
      return this.where({ type: "Rooms::Closed" });
    });
    this.scope("directs", function () {
      return this.where({ type: "Rooms::Direct" });
    });
    this.scope("withoutDirects", function () {
      return this.where.not({ type: "Rooms::Direct" });
    });

    this.scope("ordered", function () {
      return this.order("LOWER(name)");
    });
  }

  static async createFor<T extends typeof Room>(
    this: T,
    attributes: Record<string, unknown>,
    { users }: { users: User | User[] | Relation<User> },
  ): Promise<InstanceType<T>> {
    return await this.transaction(async () => {
      const room = (await this.createBang(attributes)) as InstanceType<T>;
      await room.memberships.grantTo(users);
      return room;
    });
  }

  static async original(): Promise<Room | null> {
    return await this.order("created_at").first();
  }

  // Takes the room away from its members at once, and leaves its messages to Room::DestroyJob. Destroying them in
  // the room's own transaction held the database's write lock, and stopped every other write, until the last one.
  // An open room is closed first, so that no one who joins the account before the job runs is let in.
  async destroyLater(): Promise<void> {
    const { Closed } = await import("./rooms/closed.ts");
    const room: Room = this.isOpen() ? this.becomesBang(Closed) : this;

    const formerMemberIds = await this.transaction(async () => {
      await room.saveBang();
      const ids = (await room.memberships.pluck("user_id")) as number[];
      await room.memberships.deleteAll();
      return ids;
    });

    await DestroyJob.performLater(room, formerMemberIds);
  }

  // Deleting the memberships skips the reset that revoking one does, so the former members get it here, all at once,
  // before the messages go: their connections stop receiving the room's streams. It's done in the job, not the
  // request, because it costs a round trip per member.
  async resetRemoteConnectionsOf(userIds: number[]): Promise<void> {
    await User.where({ id: userIds }).findEach(async (user: User) => {
      await user.resetRemoteConnections();
    });
  }

  // Each message is destroyed in its own transaction, so other writes get through in between. Any message posted
  // meanwhile goes with the room.
  async destroyOneMessageAtATime(): Promise<void> {
    await this.messages.findEach(async (message: Message) => {
      await message.destroy();
    });
    await this.destroy();
  }

  async receive(message: Message): Promise<void> {
    await this.unreadMemberships(message);
    await this.pushLater(message);
  }

  isOpen(): boolean {
    return this.type === "Rooms::Open";
  }

  isClosed(): boolean {
    return this.type === "Rooms::Closed";
  }

  isDirect(): boolean {
    return this.type === "Rooms::Direct";
  }

  defaultInvolvement(): string {
    return "mentions";
  }

  // Open and closed rooms convert into each other freely. A direct room can't become
  // either: its participants agreed to a private conversation, not to one whose
  // audience someone else gets to widen afterwards.
  private directRoomsKeepTheirType(): void {
    if (this.attributeChanged("type") && this.attributeWas("type") === "Rooms::Direct") {
      this.errors.add("type", "can't be changed for a direct room");
    }
  }

  private async unreadMemberships(message: Message): Promise<void> {
    await this.memberships
      .visible()
      .disconnected()
      .where.not({ user_id: message.creator_id })
      .updateAll({ unread_at: message.created_at, updated_at: new Date() });
  }

  private async pushLater(message: Message): Promise<void> {
    await PushMessageJob.performLater(this, message);
  }
}
