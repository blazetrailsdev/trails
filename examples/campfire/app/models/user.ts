import { ActionCable } from "@blazetrails/actioncable";
import type { One } from "@blazetrails/activestorage";
import { include, type Included } from "@blazetrails/activesupport";
import { BCrypt } from "@blazetrails/bcrypt";
import { SecureRandom } from "@blazetrails/ruby-compat";
import type { CollectionProxy, Relation } from "@blazetrails/activerecord";
import { Trails } from "@blazetrails/trailties";
import { ApplicationRecord } from "./application-record.ts";
import { Avatar, ClassMethods as AvatarClassMethods } from "./user/avatar.ts";
import { Bannable } from "./user/bannable.ts";
import { Bot, ClassMethods as BotClassMethods } from "./user/bot.ts";
import { Mentionable } from "./user/mentionable.ts";
import { Role } from "./user/role.ts";
import { ClassMethods as TransferableClassMethods, Transferable } from "./user/transferable.ts";
import { Membership, type MembershipScopes } from "./membership.ts";
import type { Ban } from "./ban.ts";
import type { Boost } from "./boost.ts";
import type { Message } from "./message.ts";
import type { Room } from "./room.ts";
import type { Search } from "./search.ts";
import type { Session } from "./session.ts";
import type { Subscription } from "./push/subscription.ts";
import type { Webhook } from "./webhook.ts";

export interface UserScopes {
  active(): UserRelation;
  deactivated(): UserRelation;
  banned(): UserRelation;
  ordered(): UserRelation;
  filteredBy(query: string): UserRelation;
  visibleTo(user: User): UserRelation;
  activeBots(): UserRelation;
  withoutBots(): UserRelation;
}

export type UserRelation = Relation<User> & UserScopes;

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export interface User
  extends
    Included<typeof Avatar>,
    Included<typeof Bannable>,
    Included<typeof Bot>,
    Included<typeof Role>,
    Included<typeof Transferable>,
    Omit<typeof Mentionable, "MENTION_CONTENT_TYPE"> {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class User extends ApplicationRecord {
  declare name: string;
  declare bio: string | null;
  declare email_address: string | null;
  declare password_digest: string | null;
  declare bot_token: string | null;
  declare role: "member" | "administrator" | "bot";
  declare status: "active" | "deactivated" | "banned";
  declare password_challenge: string | null | undefined;
  declare avatar: One;
  declare memberships: CollectionProxy<Membership> & MembershipScopes;
  declare rooms: CollectionProxy<Room>;
  declare reachableMessages: CollectionProxy<Message>;
  declare messages: CollectionProxy<Message>;
  declare pushSubscriptions: CollectionProxy<Subscription>;
  declare boosts: CollectionProxy<Boost>;
  declare searches: CollectionProxy<Search>;
  declare sessions: CollectionProxy<Session>;
  declare bans: CollectionProxy<Ban>;
  declare webhook: Promise<Webhook | null>;
  declare createWebhookBang: (attrs: Record<string, unknown>) => Promise<Webhook>;
  declare isAdministrator: () => boolean;
  declare isMember: () => boolean;
  declare isBot: () => boolean;
  declare isActive: () => boolean;
  declare isBanned: () => boolean;
  declare bannedBang: () => Promise<void>;
  declare activeBang: () => Promise<void>;

  declare static active: () => UserRelation;
  declare static ordered: () => UserRelation;
  declare static filteredBy: (query: string) => UserRelation;
  declare static visibleTo: (user: User) => UserRelation;
  declare static activeBots: () => UserRelation;
  declare static withoutBots: () => UserRelation;
  declare static fromAvatarToken: (typeof AvatarClassMethods)["fromAvatarToken"];
  declare static createBotBang: (typeof BotClassMethods)["createBotBang"];
  declare static authenticateBot: (typeof BotClassMethods)["authenticateBot"];
  declare static generateBotToken: (typeof BotClassMethods)["generateBotToken"];
  declare static findByTransferId: (typeof TransferableClassMethods)["findByTransferId"];

  static {
    include(this, Avatar);
    include(this, Bannable);
    include(this, Bot);
    include(this, Mentionable);
    include(this, Role);
    include(this, Transferable);

    this.hasMany("memberships", { dependent: "deleteAll" });
    this.hasMany("rooms", { through: "memberships" });

    this.hasMany("reachableMessages", { through: "rooms", source: "messages" });
    this.hasMany("messages", { dependent: "destroy", foreignKey: "creator_id" });

    this.hasMany("pushSubscriptions", { className: "Push::Subscription", dependent: "deleteAll" });

    this.hasMany("boosts", { dependent: "destroy", foreignKey: "booster_id" });
    this.hasMany("searches", { dependent: "deleteAll" });

    this.hasMany("sessions", { dependent: "destroy" });
    this.hasMany("bans", { dependent: "destroy" });

    this.enum("status", ["active", "deactivated", "banned"], { default: "active" });

    this.hasSecurePassword(undefined, { validations: false });
    this.validate(":passwordChallengeMatches", {
      if: ":willSaveChangeToPasswordDigest",
      unless: function (this: User) {
        return this.password_challenge == null;
      },
    });

    this.afterCreateCommit(":grantMembershipToOpenRooms");
    this.afterUpdate(":signOutAllSessions", { if: ":savedChangeToPasswordDigest" });

    this.scope("ordered", function () {
      return this.order("LOWER(name)");
    });
    this.scope("filteredBy", function (query: string) {
      return this.where("name like ?", `%${query}%`);
    });
  }

  initials(): string {
    return (this.name.match(/\b\w/g) ?? []).join("");
  }

  title(): string {
    return [this.name, this.bio].filter((part) => part != null && part.trim() !== "").join(" – ");
  }

  async deactivate(): Promise<void> {
    await this.transaction(async () => {
      await this.closeRemoteConnections();

      await this.memberships.withoutDirectRooms().deleteAll();
      await this.pushSubscriptions.deleteAll();
      await this.searches.deleteAll();
      await this.sessions.deleteAll();

      await this.updateBang({ status: "deactivated", email_address: this.deactivedEmailAddress() });
    });
  }

  async resetRemoteConnections(): Promise<void> {
    await this.closeRemoteConnections({ reconnect: true });
  }

  // The profile always sets password_challenge, and it's checked whenever the save would change the password; scripts
  // that reset one don't set it.
  private passwordChallengeMatches(): void {
    const was = this.attributeWas("password_digest") as string | null;
    if (
      !(was != null && was !== "" && new BCrypt.Password(was).isPassword(this.password_challenge!))
    ) {
      this.errors.add("password_challenge", "invalid");
    }
  }

  // A new password is how someone shuts out whoever else got into their account, so it ends every session, copies
  // of the changing browser's cookie included, and every push subscription; browsers still signed in post theirs
  // again. Connections close once that commits, registered on the transaction because a later save in it would
  // replace the saved change an after_commit condition reads.
  private async signOutAllSessions(): Promise<void> {
    await this.sessions.deleteAll();
    await this.pushSubscriptions.deleteAll();
    (this.constructor as typeof User).currentTransaction().afterCommit(async () => {
      await this.disconnectSignedOutSessions();
    });
  }

  // The password is saved by now, so a realtime service that can't be reached mustn't fail the change.
  private async disconnectSignedOutSessions(): Promise<void> {
    try {
      await this.resetRemoteConnections();
    } catch (error) {
      Trails.logger?.warn(
        `Could not disconnect remote connections after a password change: ${(error as Error).constructor.name}`,
      );
    }
  }

  // One statement, which SQLite runs under the write lock, so no room is closed between reading the open ones and
  // inserting. A room that Room#destroy_later closes is either closed before, and skipped, or after, and takes this
  // membership away with the others. A room that granted itself to every user when it was created is skipped too,
  // as insert_all did.
  private async grantMembershipToOpenRooms(): Promise<void> {
    const now = new Date();

    await (
      await Membership.leaseConnection()
    ).execute(
      Membership.sanitizeSql([
        `insert into memberships (room_id, user_id, created_at, updated_at)
select id, ?, ?, ? from rooms where type = 'Rooms::Open'
on conflict do nothing
`,
        this.id,
        now,
        now,
      ]),
    );
  }

  private deactivedEmailAddress(): string | null {
    return this.email_address?.replace(/@/g, `-deactivated-${SecureRandom.uuid()}@`) ?? null;
  }

  /** @internal */
  async closeRemoteConnections({ reconnect = false }: { reconnect?: boolean } = {}): Promise<void> {
    await ActionCable.server
      .remoteConnections()
      .where({ currentUser: this })
      .disconnect({ reconnect });
  }
}
