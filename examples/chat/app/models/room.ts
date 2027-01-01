import { Time } from "@blazetrails/date";
import { constGet, TopLevel } from "@blazetrails/ruby-compat";
import { isPresent, kernelArray } from "@blazetrails/activesupport";
import type { ActionController } from "@blazetrails/actionpack";
import type { CollectionProxy, Relation } from "@blazetrails/activerecord";
import { ApplicationRecord } from "./application-record.ts";
import { Current } from "./current.ts";
import { Membership, type MembershipScopes } from "./membership.ts";
import type { Message, MessageScopes } from "./message.ts";
import { User } from "./user.ts";
import { DestroyJob } from "../jobs/room/destroy-job.ts";
import { PushMessageJob } from "../jobs/room/push-message-job.ts";

export interface RoomScopes {
  opens(): RoomRelation;
  closeds(): RoomRelation;
  directs(): RoomRelation;
  withoutDirects(): RoomRelation;
  ordered(): RoomRelation;
  original(): Promise<Room | null>;
}

export type RoomRelation = RoomScopes & Relation<Room>;

export interface MembershipsExtension {
  grantTo(users: User | User[] | Relation<User>): Promise<unknown>;
  revokeFrom(users: User | User[] | Relation<User, boolean>): Promise<unknown>;
  revise(options?: {
    granted?: User[] | Relation<User>;
    revoked?: User[] | Relation<User, boolean>;
  }): Promise<void>;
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
  declare memberships: MembershipScopes & CollectionProxy<Membership> & MembershipsExtension;
  declare users: CollectionProxy<User>;
  declare readonly userIds: Promise<number[]>;
  declare messages: MessageScopes & CollectionProxy<Message>;
  declare creator: Promise<User>;

  declare static opens: () => RoomRelation;
  declare static closeds: () => RoomRelation;
  declare static directs: () => RoomRelation;
  declare static withoutDirects: () => RoomRelation;
  declare static ordered: () => RoomRelation;

  static {
    this.hasMany(
      "memberships",
      null,
      { dependent: "deleteAll" },
      (ext: Record<string, unknown>) => {
        Object.assign(ext, {
          async grantTo(this: ExtensionHost, users: unknown): Promise<unknown> {
            const room = this.proxyAssociation.owner;
            return await Membership.insertAll(
              kernelArray(await users).map((user) => ({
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
            {
              granted = [],
              revoked = [],
            }: NonNullable<Parameters<MembershipsExtension["revise"]>[0]> = {},
          ): Promise<void> {
            await this.transaction(async () => {
              if (isPresent(granted)) await this.grantTo(granted);
              if (isPresent(revoked)) await this.revokeFrom(revoked);
            });
          },
        });
      },
    );

    this.hasMany("users", { through: "memberships" });
    this.hasMany("messages", { dependent: "destroy" });

    this.belongsTo("creator", { className: "User", default: () => Current.user ?? null });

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
      return this.where().not({ type: "Rooms::Direct" });
    });

    this.scope("ordered", function () {
      return this.order("LOWER(name)");
    });
  }

  static async createFor<T extends typeof Room>(
    this: T,
    attributes: ActionController.Parameters | Record<string, unknown>,
    { users }: { users: User | User[] | Relation<User> },
  ): Promise<InstanceType<T>> {
    return (await this.transaction(async () => {
      const room = await this.createBang(attributes);
      await room.memberships.grantTo(users);
      return room;
    }))!;
  }

  static async original(): Promise<Room | null> {
    return await this.order(":created_at").first();
  }

  async destroyLater(): Promise<void> {
    const { Closed } = await import("./rooms/closed.ts");
    const room: Room = this.isOpen() ? this.becomesBang(Closed) : this;

    const formerMemberIds = (await this.transaction(async () => {
      await room.saveBang();
      const ids = (await room.memberships.pluck("user_id")) as number[];
      await room.memberships.deleteAll();
      return ids;
    }))!;

    await DestroyJob.performLater(room, formerMemberIds);
  }

  async resetRemoteConnectionsOf(userIds: number[]): Promise<unknown> {
    return await User.where({ id: userIds }).findEach({}, async (user: User) => {
      await user.resetRemoteConnections();
    });
  }

  async destroyOneMessageAtATime(): Promise<void> {
    await this.messages.findEach({}, async (message: Message) => {
      await message.destroy();
    });
    await this.destroy();
  }

  async receive(message: Message): Promise<void> {
    await this.unreadMemberships(message);
    await this.pushLater(message);
  }

  isOpen(): boolean {
    return this instanceof (constGet(TopLevel, "Rooms::Open") as typeof Room);
  }

  isClosed(): boolean {
    return this instanceof (constGet(TopLevel, "Rooms::Closed") as typeof Room);
  }

  isDirect(): boolean {
    return this instanceof (constGet(TopLevel, "Rooms::Direct") as typeof Room);
  }

  defaultInvolvement(): string {
    return "mentions";
  }

  private directRoomsKeepTheirType(): void {
    if (this.attributeChanged("type") && this.attributeWas("type") === "Rooms::Direct") {
      this.errors.add("type", "can't be changed for a direct room");
    }
  }

  private async unreadMemberships(message: Message): Promise<void> {
    await this.memberships
      .visible()
      .disconnected()
      .where()
      .not({ user: await message.creator })
      .updateAll({ unread_at: message.created_at, updated_at: Time.current() });
  }

  private async pushLater(message: Message): Promise<void> {
    await PushMessageJob.performLater(this, message);
  }
}
