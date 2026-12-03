import { DescendantsTracker } from "@blazetrails/activesupport";
import type { AssociationProxy } from "../../lib/associations/collection-proxy.js";
import type { Relation } from "../../lib/relation.js";
import type { Reply } from "./reply.js";
import type { SillyUniqueReply } from "./reply.js";
import type { UniqueReply } from "./reply.js";
import type { WebReply } from "./reply.js";
import { Time as RubyTime } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base, type PrimaryKeyValue } from "../../lib/base.js";
import type { ScopeOn } from "../../lib/scoping/named.js";

declare module "../../lib/relation.js" {
  interface RelationScopes<T extends Base> {
    approved: ScopeOn<T, Topic>;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- a generated attribute accessor's reader and writer types differ (CLAUDE.md, "Generated attribute readers are properties"); a class body cannot hold a bodiless accessor, so the pair lives in an interface that merges with the class. */
export interface Topic {
  get content(): unknown;
  set content(value: unknown);
  get written_on(): RubyTime | Temporal.PlainDateTime;
  set written_on(value: unknown);
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- the reader/writer accessor pair for this model's generated attributes lives in the interface merged above. */
export class Topic extends Base {
  declare static base: () => Relation<Topic>;
  declare static writtenBefore: (time: any) => Relation<Topic>;
  declare static approved: () => Relation<Topic>;
  declare static rejected: () => Relation<Topic>;
  declare static children: () => Relation<Topic>;
  declare static hasChildren: () => Relation<Topic>;
  declare static byLifo: () => Relation<Topic>;
  declare static replied: () => Relation<Topic>;
  declare static true: () => Relation<Topic>;
  declare static false: () => Relation<Topic>;
  declare static scopeWithLambda: () => Relation<Topic>;
  declare static approvedAsString: () => Relation<Topic>;
  declare static anonymousExtension: () => Relation<Topic>;
  declare static scopeStats: (stats: { count?: number }) => Promise<Relation<Topic>>;
  declare static withObject: () => Relation<Topic>;
  declare static withKwargs: (approved?: boolean) => Relation<Topic>;
  declare replies: AssociationProxy<Reply>;
  declare approvedReplies: AssociationProxy<Reply>;
  declare openReplies: AssociationProxy<Reply>;
  declare uniqueReplies: AssociationProxy<UniqueReply>;
  declare sillyUniqueReplies: AssociationProxy<SillyUniqueReply>;
  declare customApproved: unknown;
  declare author_email_address: string;
  declare author_name: string;
  declare binary_content: Uint8Array;
  declare bonus_time: (RubyTime | TimeWithZone) | null;
  declare created_at: (RubyTime | Temporal.PlainDateTime) | null;
  declare group: string;
  declare important: string;
  declare last_read: Temporal.PlainDate;
  declare parent_id: number;
  declare parent_title: string;
  declare replies_count: number | null;
  declare title: string | null;
  declare "type": string;
  declare unique_replies_count: number | null;
  declare updated_at: (RubyTime | Temporal.PlainDateTime) | null;

  static {
    this.scope("base", function () {
      return this.all();
    });
    this.scope("writtenBefore", function (time: any) {
      if (time) {
        return this.where("written_on < ?", time);
      }
    });
    this.scope("approved", function () {
      return this.where({ approved: true });
    });
    this.scope("rejected", function () {
      return this.where({ approved: false });
    });
    this.scope("children", function () {
      return this.where().not({ parent_id: null });
    });
    this.scope("hasChildren", function (this: any) {
      return this.where({ id: this.model.children().select("parent_id") });
    });
    this.scope("byLifo", function () {
      return this.where({ author_name: "lifo" });
    });
    this.scope("replied", function () {
      return this.where("replies_count > 0");
    });
    this.scope("true", function () {
      return this.where({ approved: true });
    });
    this.scope("false", function () {
      return this.where({ approved: false });
    });
    this.scope("scopeWithLambda", function () {
      return this.all();
    });
    this.scope("approvedAsString", function () {
      return this.where({ approved: true });
    });
    this.scope(
      "anonymousExtension",
      function (this: any) {
        return this;
      },
      { one: () => 1 },
    );
    this.scope("scopeStats", function (this: any, stats: { count?: number }) {
      return this.count().then((c: number) => {
        stats.count = c;
        return this;
      });
    } as any);
    const klass = this;
    this.scope("withObject", {
      call() {
        return klass.where({ approved: true });
      },
    });
    this.scope("withKwargs", function (approved = false) {
      return this.where({ approved });
    });

    this.hasMany("replies", { dependent: "destroy", autosave: true, inverseOf: "topic" });
    this.hasMany(
      "approvedReplies",
      function () {
        return this.approved();
      },
      {
        className: "Reply",
        foreignKey: "parent_id",
        counterCache: "replies_count",
      },
    );
    this.hasMany(
      "openReplies",
      function () {
        return this.open();
      },
      {
        className: "Reply",
        foreignKey: "parent_id",
      },
    );
    this.hasMany("uniqueReplies", { dependent: "destroy", foreignKey: "parent_id" });
    this.hasMany("sillyUniqueReplies", { dependent: "destroy", foreignKey: "parent_id" });

    this.serialize("content");

    this.aliasAttribute("heading", "title");

    this.beforeCreate(async (record: Topic) => {
      await record.defaultWrittenOn();
    });
    this.beforeDestroy(async (record: Topic) => {
      await record.destroyChildren();
    });
    this.beforeValidation((record: Topic) => record.beforeValidationForTransaction());
    this.beforeSave((record: Topic) => record.beforeSaveForTransaction());
    this.beforeDestroy((record: Topic) => record.beforeDestroyForTransaction());
    this.afterSave((record: Topic) => record.afterSaveForTransaction());
    this.afterCreate((record: Topic) => record.afterCreateForTransaction());
    this.afterInitialize((record: Topic) => {
      record.setEmailAddress();
    });
  }

  changeApprovedBeforeSave: boolean | null | undefined;

  static {
    this.beforeSave((record: Topic) => record.changeApprovedCallback());
  }

  static afterInitializeCalled: boolean | null = null;

  static {
    this.afterInitialize(() => {
      Topic.afterInitializeCalled = true;
    });
  }

  declare afterTouchCalled: number;

  static {
    this.afterInitialize((record: Topic) => {
      record.afterTouchCalled = 0;
    });

    this.afterTouch(async (record: Topic) => {
      record.afterTouchCalled += 1;
    });
  }

  static async klassStats(this: typeof Topic, stats: { count?: number }): Promise<typeof Topic> {
    stats.count = await this.count();
    return this;
  }

  get approved(): boolean | null {
    return this.readAttribute("approved") as boolean | null;
  }

  set approved(val: boolean | null) {
    this.customApproved = val;
    this.writeAttribute("approved", val);
  }

  static nestedScoping(scope: any): Relation<Topic> {
    return scope.base();
  }

  async parent() {
    return Topic.find(this.readAttribute("parent_id") as number);
  }

  topicId() {
    return this.id;
  }

  /** @internal */
  private async defaultWrittenOn() {
    if (!this.attributePresent("written_on")) {
      this.writeAttribute("written_on", RubyTime.now());
    }
  }

  /** @internal */
  private async destroyChildren() {
    await Topic.deleteBy({ parent_id: this.id });
  }

  /** @internal */
  private setEmailAddress() {
    if (!this.isPersisted() && !this.isWillSaveChangeToAttribute("author_email_address")) {
      this.writeAttribute("author_email_address", "test@test.com");
    }
  }

  /** @internal */
  private beforeValidationForTransaction() {}
  /** @internal */
  private beforeSaveForTransaction() {}
  /** @internal */
  private beforeDestroyForTransaction() {}
  /** @internal */
  private afterSaveForTransaction() {}
  /** @internal */
  private afterCreateForTransaction() {}

  /** @internal */
  private changeApprovedCallback() {
    if (this.changeApprovedBeforeSave != null) {
      this.approved = this.changeApprovedBeforeSave;
    }
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Topic {
  get heading(): string | null;
  set heading(value: unknown);
  headingPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  headingChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  headingChange(): [string | null, string | null] | null;
  headingWillChange(): unknown;
  headingWas(): string | null;
  headingPreviousChange(): [string | null, string | null] | null;
  headingPreviouslyWas(): string | null;
  restoreHeading(): void;
  clearHeadingChange(): void;
  isSavedChangeToHeading(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToHeading(): [string | null, string | null] | null;
  headingBeforeLastSave(): string | null;
  isWillSaveChangeToHeading(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  headingChangeToBeSaved(): [string | null, string | null] | null;
  headingInDatabase(): string | null;
  constructor: typeof Topic;
}

constSet(TopLevel, "Topic", Topic);
DescendantsTracker.registerSubclass(Base, Topic);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DefaultRejectedTopic extends Topic {
  static {
    this.defaultScope(function () {
      return this.where({ approved: false });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DefaultRejectedTopic {
  constructor: typeof DefaultRejectedTopic;
}

constSet(TopLevel, "DefaultRejectedTopic", DefaultRejectedTopic);
DescendantsTracker.registerSubclass(Topic, DefaultRejectedTopic);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class BlankTopic extends Topic {
  blank() {
    return true;
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface BlankTopic {
  constructor: typeof BlankTopic;
}

constSet(TopLevel, "BlankTopic", BlankTopic);
DescendantsTracker.registerSubclass(Topic, BlankTopic);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class TitlePrimaryKeyTopic extends Topic {
  static {
    this.primaryKey = "title";
    this.aliasAttribute("id_value", "id");
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface TitlePrimaryKeyTopic {
  constructor: typeof TitlePrimaryKeyTopic;
}

constSet(TopLevel, "TitlePrimaryKeyTopic", TitlePrimaryKeyTopic);
DescendantsTracker.registerSubclass(Topic, TitlePrimaryKeyTopic);

export const Web = {};
constSet(TopLevel, "Web", Web);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class WebTopic extends Base {
  declare replies: AssociationProxy<WebReply>;

  static tableName = "topics";

  static {
    constSet(Web, "Topic", this);
    DescendantsTracker.registerSubclass(Base, this);
    this.hasMany("replies", {
      dependent: "destroy",
      foreignKey: "parent_id",
      className: "Web::Reply",
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface WebTopic {
  get approved(): boolean | null;
  set approved(value: boolean | null | string | number);
  approvedPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  approvedChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  approvedChange(): [boolean | null, boolean | null] | null;
  approvedWillChange(): unknown;
  approvedWas(): boolean | null;
  approvedPreviousChange(): [boolean | null, boolean | null] | null;
  approvedPreviouslyWas(): boolean | null;
  restoreApproved(): void;
  clearApprovedChange(): void;
  isSavedChangeToApproved(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToApproved(): [boolean | null, boolean | null] | null;
  approvedBeforeLastSave(): boolean | null;
  isWillSaveChangeToApproved(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  approvedChangeToBeSaved(): [boolean | null, boolean | null] | null;
  approvedInDatabase(): boolean | null;
  get author_email_address(): string;
  set author_email_address(value: string | number | boolean);
  author_email_addressPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  author_email_addressChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  author_email_addressChange(): [string, string] | null;
  author_email_addressWillChange(): unknown;
  author_email_addressWas(): string;
  author_email_addressPreviousChange(): [string, string] | null;
  author_email_addressPreviouslyWas(): string;
  restoreAuthor_email_address(): void;
  clearAuthor_email_addressChange(): void;
  isSavedChangeToAuthor_email_address(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  savedChangeToAuthor_email_address(): [string, string] | null;
  author_email_addressBeforeLastSave(): string;
  isWillSaveChangeToAuthor_email_address(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  author_email_addressChangeToBeSaved(): [string, string] | null;
  author_email_addressInDatabase(): string;
  get author_name(): string;
  set author_name(value: string | number | boolean);
  author_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  author_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  author_nameChange(): [string, string] | null;
  author_nameWillChange(): unknown;
  author_nameWas(): string;
  author_namePreviousChange(): [string, string] | null;
  author_namePreviouslyWas(): string;
  restoreAuthor_name(): void;
  clearAuthor_nameChange(): void;
  isSavedChangeToAuthor_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToAuthor_name(): [string, string] | null;
  author_nameBeforeLastSave(): string;
  isWillSaveChangeToAuthor_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  author_nameChangeToBeSaved(): [string, string] | null;
  author_nameInDatabase(): string;
  get binary_content(): Uint8Array;
  set binary_content(value: Uint8Array | string);
  binary_contentPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  binary_contentChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  binary_contentChange(): [Uint8Array, Uint8Array] | null;
  binary_contentWillChange(): unknown;
  binary_contentWas(): Uint8Array;
  binary_contentPreviousChange(): [Uint8Array, Uint8Array] | null;
  binary_contentPreviouslyWas(): Uint8Array;
  restoreBinary_content(): void;
  clearBinary_contentChange(): void;
  isSavedChangeToBinary_content(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToBinary_content(): [Uint8Array, Uint8Array] | null;
  binary_contentBeforeLastSave(): Uint8Array;
  isWillSaveChangeToBinary_content(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  binary_contentChangeToBeSaved(): [Uint8Array, Uint8Array] | null;
  binary_contentInDatabase(): Uint8Array;
  get bonus_time(): TimeWithZone | RubyTime;
  set bonus_time(value: TimeWithZone | RubyTime | string);
  bonus_timePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  bonus_timeChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  bonus_timeChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  bonus_timeWillChange(): unknown;
  bonus_timeWas(): TimeWithZone | RubyTime;
  bonus_timePreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  bonus_timePreviouslyWas(): TimeWithZone | RubyTime;
  restoreBonus_time(): void;
  clearBonus_timeChange(): void;
  isSavedChangeToBonus_time(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToBonus_time(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  bonus_timeBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToBonus_time(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  bonus_timeChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  bonus_timeInDatabase(): TimeWithZone | RubyTime;
  get content(): string;
  set content(value: string | number | boolean);
  contentPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  contentChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  contentChange(): [string, string] | null;
  contentWillChange(): unknown;
  contentWas(): string;
  contentPreviousChange(): [string, string] | null;
  contentPreviouslyWas(): string;
  restoreContent(): void;
  clearContentChange(): void;
  isSavedChangeToContent(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToContent(): [string, string] | null;
  contentBeforeLastSave(): string;
  isWillSaveChangeToContent(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  contentChangeToBeSaved(): [string, string] | null;
  contentInDatabase(): string;
  get created_at(): (TimeWithZone | RubyTime) | null;
  set created_at(value: (TimeWithZone | RubyTime) | null | string | RubyTime);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null] | null;
  created_atWillChange(): unknown;
  created_atWas(): (TimeWithZone | RubyTime) | null;
  created_atPreviousChange():
    | [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null]
    | null;
  created_atPreviouslyWas(): (TimeWithZone | RubyTime) | null;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at():
    | [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null]
    | null;
  created_atBeforeLastSave(): (TimeWithZone | RubyTime) | null;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved():
    | [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null]
    | null;
  created_atInDatabase(): (TimeWithZone | RubyTime) | null;
  get group(): string;
  set group(value: string | number | boolean);
  groupPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  groupChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  groupChange(): [string, string] | null;
  groupWillChange(): unknown;
  groupWas(): string;
  groupPreviousChange(): [string, string] | null;
  groupPreviouslyWas(): string;
  restoreGroup(): void;
  clearGroupChange(): void;
  isSavedChangeToGroup(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToGroup(): [string, string] | null;
  groupBeforeLastSave(): string;
  isWillSaveChangeToGroup(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  groupChangeToBeSaved(): [string, string] | null;
  groupInDatabase(): string;
  get important(): string;
  set important(value: string | number | boolean);
  importantPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  importantChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  importantChange(): [string, string] | null;
  importantWillChange(): unknown;
  importantWas(): string;
  importantPreviousChange(): [string, string] | null;
  importantPreviouslyWas(): string;
  restoreImportant(): void;
  clearImportantChange(): void;
  isSavedChangeToImportant(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToImportant(): [string, string] | null;
  importantBeforeLastSave(): string;
  isWillSaveChangeToImportant(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  importantChangeToBeSaved(): [string, string] | null;
  importantInDatabase(): string;
  get last_read(): Temporal.PlainDate;
  set last_read(value: Temporal.PlainDate | string | { toDate(): unknown });
  last_readPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  last_readChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  last_readChange(): [Temporal.PlainDate, Temporal.PlainDate] | null;
  last_readWillChange(): unknown;
  last_readWas(): Temporal.PlainDate;
  last_readPreviousChange(): [Temporal.PlainDate, Temporal.PlainDate] | null;
  last_readPreviouslyWas(): Temporal.PlainDate;
  restoreLast_read(): void;
  clearLast_readChange(): void;
  isSavedChangeToLast_read(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLast_read(): [Temporal.PlainDate, Temporal.PlainDate] | null;
  last_readBeforeLastSave(): Temporal.PlainDate;
  isWillSaveChangeToLast_read(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  last_readChangeToBeSaved(): [Temporal.PlainDate, Temporal.PlainDate] | null;
  last_readInDatabase(): Temporal.PlainDate;
  get parent_id(): PrimaryKeyValue;
  set parent_id(value: PrimaryKeyValue);
  parent_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  parent_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  parent_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  parent_idWillChange(): unknown;
  parent_idWas(): PrimaryKeyValue;
  parent_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  parent_idPreviouslyWas(): PrimaryKeyValue;
  restoreParent_id(): void;
  clearParent_idChange(): void;
  isSavedChangeToParent_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToParent_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  parent_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToParent_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  parent_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  parent_idInDatabase(): PrimaryKeyValue;
  get parent_title(): string;
  set parent_title(value: string | number | boolean);
  parent_titlePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  parent_titleChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  parent_titleChange(): [string, string] | null;
  parent_titleWillChange(): unknown;
  parent_titleWas(): string;
  parent_titlePreviousChange(): [string, string] | null;
  parent_titlePreviouslyWas(): string;
  restoreParent_title(): void;
  clearParent_titleChange(): void;
  isSavedChangeToParent_title(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToParent_title(): [string, string] | null;
  parent_titleBeforeLastSave(): string;
  isWillSaveChangeToParent_title(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  parent_titleChangeToBeSaved(): [string, string] | null;
  parent_titleInDatabase(): string;
  get replies_count(): number | null;
  set replies_count(value: number | null | string | bigint);
  replies_countPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  replies_countChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  replies_countChange(): [number | null, number | null] | null;
  replies_countWillChange(): unknown;
  replies_countWas(): number | null;
  replies_countPreviousChange(): [number | null, number | null] | null;
  replies_countPreviouslyWas(): number | null;
  restoreReplies_count(): void;
  clearReplies_countChange(): void;
  isSavedChangeToReplies_count(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToReplies_count(): [number | null, number | null] | null;
  replies_countBeforeLastSave(): number | null;
  isWillSaveChangeToReplies_count(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  replies_countChangeToBeSaved(): [number | null, number | null] | null;
  replies_countInDatabase(): number | null;
  get title(): string | null;
  set title(value: string | null | number | boolean);
  titlePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  titleChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  titleChange(): [string | null, string | null] | null;
  titleWillChange(): unknown;
  titleWas(): string | null;
  titlePreviousChange(): [string | null, string | null] | null;
  titlePreviouslyWas(): string | null;
  restoreTitle(): void;
  clearTitleChange(): void;
  isSavedChangeToTitle(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToTitle(): [string | null, string | null] | null;
  titleBeforeLastSave(): string | null;
  isWillSaveChangeToTitle(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  titleChangeToBeSaved(): [string | null, string | null] | null;
  titleInDatabase(): string | null;
  get "type"(): string;
  set "type"(value: string | number | boolean);
  typePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  typeChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  typeChange(): [string, string] | null;
  typeWillChange(): unknown;
  typeWas(): string;
  typePreviousChange(): [string, string] | null;
  typePreviouslyWas(): string;
  restoreType(): void;
  clearTypeChange(): void;
  isSavedChangeToType(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToType(): [string, string] | null;
  typeBeforeLastSave(): string;
  isWillSaveChangeToType(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  typeChangeToBeSaved(): [string, string] | null;
  typeInDatabase(): string;
  get unique_replies_count(): number | null;
  set unique_replies_count(value: number | null | string | bigint);
  unique_replies_countPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  unique_replies_countChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  unique_replies_countChange(): [number | null, number | null] | null;
  unique_replies_countWillChange(): unknown;
  unique_replies_countWas(): number | null;
  unique_replies_countPreviousChange(): [number | null, number | null] | null;
  unique_replies_countPreviouslyWas(): number | null;
  restoreUnique_replies_count(): void;
  clearUnique_replies_countChange(): void;
  isSavedChangeToUnique_replies_count(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  savedChangeToUnique_replies_count(): [number | null, number | null] | null;
  unique_replies_countBeforeLastSave(): number | null;
  isWillSaveChangeToUnique_replies_count(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  unique_replies_countChangeToBeSaved(): [number | null, number | null] | null;
  unique_replies_countInDatabase(): number | null;
  get updated_at(): (TimeWithZone | RubyTime) | null;
  set updated_at(value: (TimeWithZone | RubyTime) | null | string | RubyTime);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): (TimeWithZone | RubyTime) | null;
  updated_atPreviousChange():
    | [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null]
    | null;
  updated_atPreviouslyWas(): (TimeWithZone | RubyTime) | null;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at():
    | [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null]
    | null;
  updated_atBeforeLastSave(): (TimeWithZone | RubyTime) | null;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved():
    | [(TimeWithZone | RubyTime) | null, (TimeWithZone | RubyTime) | null]
    | null;
  updated_atInDatabase(): (TimeWithZone | RubyTime) | null;
  get written_on(): TimeWithZone | RubyTime;
  set written_on(value: TimeWithZone | RubyTime | string);
  written_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  written_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  written_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  written_onWillChange(): unknown;
  written_onWas(): TimeWithZone | RubyTime;
  written_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  written_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreWritten_on(): void;
  clearWritten_onChange(): void;
  isSavedChangeToWritten_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToWritten_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  written_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToWritten_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  written_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  written_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof WebTopic;
}
