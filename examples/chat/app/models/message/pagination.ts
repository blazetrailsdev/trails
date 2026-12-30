import { defineModule, extend, included, type TimeWithZone } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import type { Base, Relation } from "@blazetrails/activerecord";
import { sql } from "@blazetrails/arel";
import type { Message } from "../message.ts";

export const PAGE_SIZE = 40;

type MessageRelation = Relation<Message> & {
  ordered(): MessageRelation;
  pageBefore(message: Message): Promise<Page>;
  pageAfter(message: Message): Promise<Page>;
  preloadAssociations(records: Message[]): Promise<unknown>;
  skipPreloadingBang(): MessageRelation;
};

export class Page extends Array<Message> {
  static get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  static async load(
    relation: MessageRelation,
    direction: "first" | "last",
    size: number,
  ): Promise<Page> {
    const records = await relation.skipPreloadingBang()[direction](size);
    return new Page(records, relation);
  }

  private relation: MessageRelation;

  constructor(records: Message[], relation: MessageRelation) {
    super();
    this.push(...records);
    this.relation = relation;
  }

  isLoaded(): boolean {
    return true;
  }

  async preloadAssociations(records: Message[]): Promise<unknown> {
    return await this.relation.preloadAssociations(records);
  }
}

export const ClassMethods = {
  async lastPageOf(this: { ordered(): MessageRelation }, size: number): Promise<Page> {
    return await Page.load(this.ordered(), "last", size);
  },

  async pageAround(this: MessageRelation, message: Message): Promise<Page> {
    return new Page(
      [...(await this.pageBefore(message)), message, ...(await this.pageAfter(message))],
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
      this.ordered() as MessageRelation,
    );
  },

  async isPaged(this: typeof Base): Promise<boolean> {
    return await this.offset(Pagination.PAGE_SIZE).isExists();
  },
};

export const Pagination = defineModule({
  PAGE_SIZE,
  Page,

  [included](base: typeof Base): void {
    extend(base, ClassMethods);

    base.scope("lastPage", function () {
      return (this as unknown as typeof ClassMethods).lastPageOf.call(
        this as never,
        Pagination.PAGE_SIZE,
      );
    });
    base.scope("firstPage", function () {
      return Page.load(
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
        (this as unknown as MessageRelation).ordered() as MessageRelation,
        "first",
        Pagination.PAGE_SIZE,
      );
    });

    base.scope("before", function (message: Message) {
      return this.where("created_at < ?", message.created_at);
    });
    base.scope("after", function (message: Message) {
      return this.where("created_at > ?", message.created_at);
    });

    base.scope("pageBefore", function (message: Message) {
      return (this as unknown as { before(m: Message): { lastPage(): unknown } })
        .before(message)
        .lastPage();
    });
    base.scope("pageAfter", function (message: Message) {
      return (this as unknown as { after(m: Message): { firstPage(): unknown } })
        .after(message)
        .firstPage();
    });

    base.scope("pageCreatedSince", function (time: Time | TimeWithZone) {
      return (
        this.where("created_at > ?", time) as unknown as { firstPage(): unknown }
      ).firstPage();
    });
    base.scope("pageUpdatedSince", function (time: Time | TimeWithZone) {
      return Page.load(
        this.where("updated_at > ?", time).reorder(
          sql("+messages.created_at"),
        ) as unknown as MessageRelation,
        "last",
        Pagination.PAGE_SIZE,
      );
    });
  },
});
