import { Time } from "@blazetrails/date";
import type { RichText } from "@blazetrails/actiontext/rich-text";
import type { One } from "@blazetrails/activestorage";
import { include, inquiry, isPresent, type Included } from "@blazetrails/activesupport";
import { SecureRandom } from "@blazetrails/ruby-compat";
import type { CollectionProxy, Relation } from "@blazetrails/activerecord";
import { ApplicationRecord } from "./application-record.ts";
import type { Boost } from "./boost.ts";
import { Current } from "./current.ts";
import { Attachment, ClassMethods as AttachmentClassMethods } from "./message/attachment.ts";
import { Broadcasts } from "./message/broadcasts.ts";
import { Mentionee } from "./message/mentionee.ts";
import { ClassMethods as PaginationClassMethods, Pagination } from "./message/pagination.ts";
import { ClassMethods as SearchableClassMethods, Searchable } from "./message/searchable.ts";
import type { Room } from "./room.ts";
import { Sound } from "./sound.ts";
import type { User } from "./user.ts";

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export interface Message
  extends Included<typeof Attachment>, Included<typeof Pagination>, Included<typeof Searchable> {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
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
  declare static searchReachable: (typeof SearchableClassMethods)["searchReachable"];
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
      return this.order("created_at");
    });
    this.scope("withCreator", function () {
      return this.preload({ creator: "avatar_attachment" });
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
        .includes({ attachment_blob: "variant_records" });
    });
    this.scope("withBoosts", function () {
      return this.includes({ boosts: { booster: "avatar_attachment" } });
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
    const text = await this.body.toPlainText();
    if (isPresent(text)) return text;
    await this.attachment.load();
    return this.attachment.isAttached() ? String(this.attachment.filename) : "";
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
