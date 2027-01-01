import { Time } from "@blazetrails/date";
import { include, isPresent, type Included } from "@blazetrails/activesupport";
import type { Relation } from "@blazetrails/activerecord";
import { ApplicationRecord } from "./application-record.ts";
import { ClassMethods, Connectable } from "./membership/connectable.ts";
import { Room } from "./room.ts";
import type { User } from "./user.ts";

export type MembershipRelation = MembershipScopes & Relation<Membership>;

export interface MembershipScopes {
  withOrderedRoom(): MembershipRelation;
  withDirectRooms(): MembershipRelation;
  withoutDirectRooms(): MembershipRelation;
  visible(): MembershipRelation;
  unread(): MembershipRelation;
  connected(): MembershipRelation;
  disconnected(): MembershipRelation;
  involvedInMentions(): MembershipRelation;
  involvedInEverything(): MembershipRelation;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Membership extends Included<typeof Connectable> {}

export class Membership extends ApplicationRecord {
  declare room_id: number;
  declare user_id: number;
  declare unread_at: Time | null;
  declare involvement: "invisible" | "nothing" | "mentions" | "everything";
  declare isInvolvedInInvisible: () => boolean;
  declare isInvolvedInNothing: () => boolean;
  declare isInvolvedInMentions: () => boolean;
  declare isInvolvedInEverything: () => boolean;
  declare connections: number;
  declare connected_at: Time | null;
  declare room: Promise<Room>;
  declare user: Promise<User>;

  declare static visible: () => MembershipRelation;
  declare static unread: () => MembershipRelation;
  declare static connected: () => MembershipRelation;
  declare static disconnected: () => MembershipRelation;
  declare static involvedInMentions: () => MembershipRelation;
  declare static involvedInEverything: () => MembershipRelation;
  declare static withOrderedRoom: () => MembershipRelation;
  declare static withDirectRooms: () => MembershipRelation;
  declare static withoutDirectRooms: () => MembershipRelation;
  declare static disconnectAll: (typeof ClassMethods)["disconnectAll"];
  declare static connect: (typeof ClassMethods)["connect"];

  static {
    include(this, Connectable);

    this.belongsTo("room");
    this.belongsTo("user");

    this.afterDestroyCommit(async function (this: Membership) {
      await (await this.user).resetRemoteConnections();
    });

    this.enum(
      "involvement",
      Object.fromEntries(["invisible", "nothing", "mentions", "everything"].map((i) => [i, i])),
      { prefix: "involved_in" },
    );

    this.scope("withOrderedRoom", function () {
      return this.includes("room").joins(":room").order("LOWER(rooms.name)");
    });
    this.scope("withDirectRooms", function () {
      return this.includes("room")
        .joins(":room")
        .merge(Room.directs())
        .order({ rooms: { updated_at: "desc" } });
    });
    this.scope("withoutDirectRooms", function () {
      return this.joins(":room").merge(Room.withoutDirects());
    });

    this.scope("visible", function () {
      return this.where().not({ involvement: "invisible" });
    });
    this.scope("unread", function () {
      return this.where().not({ unread_at: null });
    });
  }

  async read(): Promise<void> {
    await this.updateBang({ unread_at: null });
  }

  isUnread(): boolean {
    return isPresent(this.unread_at);
  }
}
