import { Time } from "@blazetrails/date";
import type { RichText } from "@blazetrails/actiontext/rich-text";
import type { One } from "@blazetrails/activestorage";
import { include, inquiry, isPresent, presence, type Included } from "@blazetrails/activesupport";
import { SecureRandom } from "@blazetrails/ruby-compat";
import type { CollectionProxy, Relation } from "@blazetrails/activerecord";
import { ApplicationRecord } from "./application-record.ts";
import type { Boost } from "./boost.ts";
import { Current } from "./current.ts";
import { Attachment, ClassMethods as AttachmentClassMethods } from "./message/attachment.ts";
import { Broadcasts } from "./message/broadcasts.ts";
import { Mentionee } from "./message/mentionee.ts";
import {
  ClassMethods as PaginationClassMethods,
  type Page,
  Pagination,
} from "./message/pagination.ts";
import { ClassMethods as SearchableClassMethods, Searchable } from "./message/searchable.ts";
import type { Room } from "./room.ts";
import { Sound } from "./sound.ts";
import type { User } from "./user.ts";

/** The scopes and class methods a relation of messages answers, as Ruby's relation delegation gives them. */
export interface MessageScopes {
  ordered(): MessageScopes & Relation<Message>;
  withPresentation(): MessageScopes & Relation<Message>;
  withRichTextBody(): MessageScopes & Relation<Message>;
  search(query: string): MessageScopes & Relation<Message>;
  lastPage(): Promise<Page>;
  firstPage(): Promise<Page>;
  pageUpdatedSince(time: unknown): Promise<Page>;
  lastPageOfMatches(size: number): Promise<Page>;
  isPaged(): Promise<boolean>;
  createWithAttachmentBang(attributes: Record<string, unknown>): Promise<Message>;
}

export interface Message
  extends Included<typeof Attachment>, Included<typeof Pagination>, Included<typeof Searchable> {}

export class Message extends ApplicationRecord {
  declare client_message_id: string;
  declare room_id: number;
  declare creator_id: number;
  declare created_at: Time;
  declare updated_at: Time;
  declare room: Promise<Room>;
  declare creator: Promise<User>;
  declare boosts: CollectionProxy<Boost>;
  declare body: RichText;
  declare richTextBody: RichText | null | Promise<RichText | null>;
  declare attachment: One;
  declare mentionees: () => Promise<Omit<Relation<User, boolean>, "then">>;
  declare broadcastCreate: OmitThisParameter<(typeof Broadcasts)["broadcastCreate"]>;
  declare broadcastRemove: OmitThisParameter<(typeof Broadcasts)["broadcastRemove"]>;
  declare broadcastUnreadRoom: OmitThisParameter<(typeof Broadcasts)["broadcastUnreadRoom"]>;
  declare broadcastUnreadRoomLater: OmitThisParameter<
    (typeof Broadcasts)["broadcastUnreadRoomLater"]
  >;
  declare broadcastAppendTo: (...args: unknown[]) => Promise<void>;
  declare broadcastRemoveTo: (...args: unknown[]) => Promise<void>;
  declare broadcastReplaceTo: (...args: unknown[]) => Promise<void>;

  declare static createWithAttachmentBang: (typeof AttachmentClassMethods)["createWithAttachmentBang"];
  declare static lastPageOf: (typeof PaginationClassMethods)["lastPageOf"];
  declare static pageAround: (typeof PaginationClassMethods)["pageAround"];
  declare static isPaged: (typeof PaginationClassMethods)["isPaged"];
  declare static searchReachable: OmitThisParameter<
    (typeof SearchableClassMethods)["searchReachable"]
  >;
  declare static search: MessageScopes["search"];
  declare static withPresentation: MessageScopes["withPresentation"];
  declare static firstPage: MessageScopes["firstPage"];
  declare static lastPage: MessageScopes["lastPage"];
  declare static pageUpdatedSince: MessageScopes["pageUpdatedSince"];
  declare static withRichTextBody: MessageScopes["withRichTextBody"];
  declare static matchTerms: (typeof SearchableClassMethods)["matchTerms"];

  static {
    include(this, Attachment);
    include(this, Broadcasts);
    include(this, Mentionee);
    include(this, Pagination);
    include(this, Searchable);

    this.belongsTo("room", { touch: true });
    this.belongsTo("creator", { className: "User", default: () => Current.user ?? null });

    this.hasMany("boosts", { dependent: "destroy" });

    this.hasRichText("body");

    this.beforeCreate(function (this: Message) {
      this.client_message_id ??= SecureRandom.uuid();
    });
    this.afterCreateCommit(async function (this: Message) {
      await (await this.room).receive(this);
    });

    this.scope("ordered", function () {
      return this.order(":created_at");
    });
    this.scope("withCreator", function () {
      return this.preload({ creator: "avatarAttachment" });
    });
    this.scope("withAttachmentDetails", function () {
      return (
        this as unknown as {
          withRichTextBodyAndEmbeds(): {
            withAttachedAttachment(): { includes(a: object): unknown };
          };
        }
      )
        .withRichTextBodyAndEmbeds()
        .withAttachedAttachment()
        .includes({ attachmentBlob: "variantRecords" });
    });
    this.scope("withBoosts", function () {
      return this.includes({ boosts: { booster: "avatarAttachment" } });
    });
    this.scope("withPresentation", function () {
      return (
        this as unknown as {
          withCreator(): {
            withAttachmentDetails(): { withBoosts(): { preload(a: string): unknown } };
          };
        }
      )
        .withCreator()
        .withAttachmentDetails()
        .withBoosts()
        .preload("room");
    });
  }

  async plainTextBody(): Promise<string> {
    await this.richTextBody;
    await this.attachment.load();
    await (this.attachment.attachment as { blob: unknown } | null)?.blob;
    return (
      presence(await this.body.toPlainText()) ??
      (this.attachment.isAttached() ? String(this.attachment.filename) : null) ??
      ""
    );
  }

  async contentType(): Promise<ReturnType<typeof inquiry>> {
    let type: string;
    await this.attachment.load();
    if (this.isAttachment()) type = "attachment";
    else if (isPresent(await this.sound())) type = "sound";
    else type = "text";
    return inquiry.call(type);
  }

  async sound(): Promise<Sound | null> {
    const match = (await this.plainTextBody()).match(/^\/play (?<name>\w+)$/);
    return match ? Sound.findByName(match.groups!.name) : null;
  }
}
