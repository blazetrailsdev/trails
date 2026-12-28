import { stringSplit } from "@blazetrails/ruby-compat";
import { defineModule, extend, included } from "@blazetrails/activesupport";
import type { Base, Relation } from "@blazetrails/activerecord";
import type { Message } from "../message.ts";
import type { User } from "../user.ts";
import { Page } from "./pagination.ts";

type MessageClass = typeof Base & {
  matchTerms(query: string): string;
  sanitizeSql(statement: unknown[]): string;
};

type SearchRelation = Relation<Message> & {
  withPresentation(): SearchRelation;
  lastPageOfMatches(size: number): Promise<Page>;
};

export const ClassMethods = {
  matchTerms(query: string): string {
    return stringSplit(query)
      .map((word) => `"${word.replaceAll('"', '""')}"`)
      .join(" ");
  },

  async searchReachable(
    this: MessageClass,
    user: User,
    query: string,
    { size = 100 }: { size?: number } = {},
  ): Promise<Page> {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
    const relation = (user.reachableMessages as unknown as { search(q: string): SearchRelation })
      .search(query)
      .withPresentation() as SearchRelation;
    const connection = await this.leaseConnection();
    const probe = (await connection.selectRows(
      this.sanitizeSql([
        `SELECT m.id, mm.user_id IS NOT NULL FROM message_search_index idx
JOIN messages m ON m.id = idx.rowid
LEFT JOIN memberships mm ON mm.room_id = m.room_id AND mm.user_id = ?
WHERE idx.body MATCH ? ORDER BY idx.rowid DESC LIMIT 1000
`,
        user.id,
        this.matchTerms(query),
      ]),
    )) as [number, number][];
    const ids = probe
      .filter(([, reachable]) => reachable === 1)
      .map(([id]) => id)
      .slice(0, size);

    if (ids.length < size && probe.length === 1000) {
      return await relation.lastPageOfMatches(size);
    } else {
      return await Page.load(relation.where({ id: ids }).reorder(":id") as never, "last", size);
    }
  },

  async lastPageOfMatches(this: Relation<Message>, size: number): Promise<Page> {
    return await Page.load(this.reorder("idx.rowid") as never, "last", size);
  },
};

export const Searchable = defineModule(
  {
    [included](base: typeof Base): void {
      base.afterCreateCommit(":createInIndex");
      base.beforeUpdate(function (
        this: Message & {
          _attachmentReplaced?: boolean;
          attachmentChanges: Record<string, unknown>;
        },
      ) {
        this._attachmentReplaced = Object.hasOwn(this.attachmentChanges, "attachment");
      });
      base.afterUpdateCommit(":updateInIndex", { if: ":isIndexedTextChanged" });
      base.afterDestroyCommit(":removeFromIndex");

      base.scope("search", function (query: string) {
        return (
          this.joins("join message_search_index idx on messages.id = idx.rowid").where(
            "idx.body match ?",
            (base as unknown as MessageClass).matchTerms(query),
          ) as unknown as { ordered(): unknown }
        ).ordered();
      });
      extend(base, ClassMethods);
    },
  },
  undefined,
  {
    /** @internal */
    async createInIndex(this: Message): Promise<void> {
      await this.executeSqlWithBinds(
        "insert into message_search_index(rowid, body) values (?, ?)",
        this.id,
        await this.plainTextBody(),
      );
    },

    /** @internal */
    isIndexedTextChanged(this: Message & { _attachmentReplaced?: boolean }): boolean {
      const target = this.association("richTextBody").target as {
        isSavedChangeToBody(): boolean;
      } | null;
      return (target?.isSavedChangeToBody() ?? false) || this._attachmentReplaced === true;
    },

    /** @internal */
    async updateInIndex(this: Message): Promise<void> {
      await this.executeSqlWithBinds(
        "update message_search_index set body = ? where rowid = ?",
        await this.plainTextBody(),
        this.id,
      );
    },

    /** @internal */
    async removeFromIndex(this: Message): Promise<void> {
      await this.executeSqlWithBinds("delete from message_search_index where rowid = ?", this.id);
    },

    /** @internal */
    async executeSqlWithBinds(this: Message, ...statement: unknown[]): Promise<void> {
      const klass = this.constructor as unknown as MessageClass;
      await (await klass.leaseConnection()).execute(klass.sanitizeSql(statement));
    },
  },
);
