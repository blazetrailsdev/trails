import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { CollectionAssociation } from "../../../lib/associations/collection-association.js";
import { CpkAuthor, CpkBook, CpkOrder } from "../../models/cpk.js";
import { describe, it, expect, beforeEach } from "vitest";
import { Base } from "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { assertQueriesCount } from "../../../lib/testing/query-assertions.js";
import { DisableJoinsAssociationScope } from "../../../lib/associations/disable-joins-association-scope.js";

import { Author, AuthorAddress } from "../../models/author.js";
import { Post } from "../../models/post.js";
import { Comment } from "../../models/comment.js";
import { Rating } from "../../models/rating.js";
import { Member } from "../../models/member.js";
import { MemberType } from "../../models/member-type.js";

function djasScope(owner: Base, assocName: string): any {
  const ctor = owner.constructor;
  const reflection = (ctor as any)._reflectOnAssociation?.(assocName);
  if (!reflection) throw new Error(`No reflection found for ${assocName}`);
  const klass = reflection.klass;
  return DisableJoinsAssociationScope.create().scope({
    owner,
    reflection,
    klass,
  });
}

describe("HasManyThroughDisableJoinsAssociationsTest", () => {
  const { self, authors } = fixtures(["posts", "authors", "comments", "authorAddresses"]);

  constSet(TopLevel, "Author", Author);
  constSet(TopLevel, "AuthorAddress", AuthorAddress);
  constSet(TopLevel, "Post", Post);
  constSet(TopLevel, "Comment", Comment);
  constSet(TopLevel, "Rating", Rating);
  constSet(TopLevel, "Member", Member);
  constSet(TopLevel, "MemberType", MemberType);

  let author: Author;
  let post: Post;
  let post2: Post;
  let comment: Comment;
  let member: Member;
  let member2: Member;
  let memberType: MemberType;
  let rating1: Rating;
  let rating2: Rating;

  beforeEach(async () => {
    author = await Author.find(authors("mary").id);
    post = (await (author as any).posts.create({ title: "title", body: "body" })) as Post;
    memberType = await MemberType.create({ name: "club" });
    member = await Member.create({ member_type_id: memberType.id });
    comment = (await (post as any).comments.create({
      body: "text",
      origin_id: member.id,
      origin_type: "Member",
    })) as Comment;
    post2 = (await (author as any).posts.create({ title: "title", body: "body" })) as Post;
    member2 = await Member.create({ member_type_id: memberType.id });
    await (post2 as any).comments.create({
      body: "text",
      origin_id: member2.id,
      origin_type: "Member",
    });
    rating1 = (await (comment as any).ratings.create({ value: 8 })) as Rating;
    rating2 = (await (comment as any).ratings.create({ value: 9 })) as Rating;
  });

  const sortIds = (a: any, b: any) => (a < b ? -1 : a > b ? 1 : 0);

  const q = async <T>(n: number, fn: () => PromiseLike<T>): Promise<T> => {
    let result!: T;
    await assertQueriesCount(n, async () => {
      result = await fn();
    });
    return result;
  };

  it("counting on disable joins through", async () => {
    expect(await author.noJoinsComments.count()).toEqual(await author.comments.count());
    await assertQueriesCount(2, async () => {
      await author.noJoinsComments.count();
    });
    await assertQueriesCount(1, async () => {
      await author.comments.count();
    });
  });

  it("counting on disable joins through using custom foreign key", async () => {
    expect(await author.noJoinsCommentsWithForeignKey.count()).toEqual(
      await author.commentsWithForeignKey.count(),
    );
    await assertQueriesCount(2, async () => {
      await author.noJoinsCommentsWithForeignKey.count();
    });
    await assertQueriesCount(1, async () => {
      await author.commentsWithForeignKey.count();
    });
  });

  it("pluck on disable joins through", async () => {
    expect((await author.noJoinsComments.pluck("id")).sort(sortIds)).toEqual(
      (await author.comments.pluck("id")).sort(sortIds),
    );
    await assertQueriesCount(2, async () => {
      await author.noJoinsComments.pluck("id");
    });
    await assertQueriesCount(1, async () => {
      await author.comments.pluck("id");
    });
  });

  it("pluck on disable joins through using custom foreign key", async () => {
    expect((await author.noJoinsCommentsWithForeignKey.pluck("id")).sort(sortIds)).toEqual(
      (await author.commentsWithForeignKey.pluck("id")).sort(sortIds),
    );
    await assertQueriesCount(2, async () => {
      await author.noJoinsCommentsWithForeignKey.pluck("id");
    });
    await assertQueriesCount(1, async () => {
      await author.commentsWithForeignKey.pluck("id");
    });
  });

  it("fetching on disable joins through", async () => {
    expect((await (author as any).noJoinsComments.first())!.id).toBe(
      (await (author as any).comments.first())!.id,
    );
    await assertQueriesCount(2, async () => {
      void (await (author as any).noJoinsComments.first())!.id;
    });
    await assertQueriesCount(1, async () => {
      void (await (author as any).comments.first())!.id;
    });
  });

  it("fetching on disable joins through using custom foreign key", async () => {
    expect((await (author as any).noJoinsCommentsWithForeignKey.first())!.id).toBe(
      (await (author as any).commentsWithForeignKey.first())!.id,
    );
    await assertQueriesCount(2, async () => {
      void (await (author as any).noJoinsCommentsWithForeignKey.first())!.id;
    });
    await assertQueriesCount(1, async () => {
      void (await (author as any).commentsWithForeignKey.first())!.id;
    });
  });

  it("to a on disable joins through", async () => {
    const byId = (a: any, b: any) => sortIds(a.id, b.id);
    expect((await (author as any).noJoinsComments.toArray()).sort(byId)).toEqual(
      (await (author as any).comments.toArray()).sort(byId),
    );
    await author.reload();
    await assertQueriesCount(2, async () => {
      await (author as any).noJoinsComments;
    });
    await assertQueriesCount(1, async () => {
      await (author as any).comments;
    });
  });

  it("appending on disable joins through", async () => {
    await assertDifference(
      async () => (await (author as any).noJoinsComments.reload()).size(),
      1,
      null,
      async () => {
        await (post as any).comments.create({ body: "text" });
      },
    );
    await assertQueriesCount(2, async () => {
      await (author as any).noJoinsComments.reload();
    });
    await assertQueriesCount(1, async () => {
      await (author as any).comments.reload();
    });
  });

  it("appending on disable joins through using custom foreign key", async () => {
    await assertDifference(
      async () => (await (author as any).noJoinsCommentsWithForeignKey.reload()).size(),
      1,
      null,
      async () => {
        await (post as any).comments.create({ body: "text" });
      },
    );
    await assertQueriesCount(2, async () => {
      await (author as any).noJoinsCommentsWithForeignKey.reload();
    });
    await assertQueriesCount(1, async () => {
      await (author as any).commentsWithForeignKey.reload();
    });
  });

  // PERMANENT-SKIP: the through-id pluck is awaited on the way to SQL, not run at scope build (CLAUDE.md, "`Relation` is evaluated by an async query").
  it.skip("empty on disable joins through", async () => {
    const emptyAuthor = await Author.find(authors("bob").id);
    let comments: unknown;
    await assertQueriesCount(0, () => {
      comments = emptyAuthor.comments.all();
    });
    expect(await comments).toEqual([]);
    await assertQueriesCount(1, () => {
      comments = emptyAuthor.noJoinsComments.all();
    });
    expect(await comments).toEqual([]);
  });

  // PERMANENT-SKIP: the through-id pluck is awaited on the way to SQL, not run at scope build (CLAUDE.md, "`Relation` is evaluated by an async query").
  it.skip("empty on disable joins through using custom foreign key", async () => {
    const emptyAuthor = await Author.find(authors("bob").id);
    let comments: unknown;
    await assertQueriesCount(0, () => {
      comments = emptyAuthor.commentsWithForeignKey.all();
    });
    expect(await comments).toEqual([]);
    await assertQueriesCount(1, () => {
      comments = emptyAuthor.noJoinsCommentsWithForeignKey.all();
    });
    expect(await comments).toEqual([]);
  });

  it("pluck on disable joins through a through", async () => {
    const ratingIds = (await Rating.where({ comment_id: comment.id }).pluck("id")).sort(sortIds);
    expect((await q(1, () => author.ratings.pluck("id"))).sort(sortIds)).toEqual(ratingIds);
    expect((await q(3, () => author.noJoinsRatings.pluck("id"))).sort(sortIds)).toEqual(ratingIds);
  });

  it("count on disable joins through a through", async () => {
    const ratingsCount = await Rating.where({ comment_id: comment.id }).count();
    expect(await q(1, () => author.ratings.count())).toBe(ratingsCount);
    expect(await q(3, () => author.noJoinsRatings.count())).toBe(ratingsCount);
  });

  it("count on disable joins using relation with scope", async () => {
    expect(await q(1, () => author.goodRatings.count())).toBe(2);
    expect(await q(3, () => author.noJoinsGoodRatings.count())).toBe(2);
  });

  it("to a on disable joins with multiple scopes", async () => {
    expect(await q(1, () => author.goodRatings.toArray())).toEqual([rating1, rating2]);
    expect(await q(3, () => author.noJoinsGoodRatings.toArray())).toEqual([rating1, rating2]);
  });

  it("preloading has many through disable joins", async () => {
    await assertQueriesCount(3, async () => {
      const authorsList = await Author.all().preload(":goodRatings");
      authorsList.map((a: any) => a.goodRatings);
    });
    await assertQueriesCount(4, async () => {
      const authorsList = await Author.all().preload(":noJoinsGoodRatings");
      authorsList.map((a: any) => a.goodRatings);
    });
  });

  it("polymophic disable joins through counting", async () => {
    expect(await q(1, () => author.orderedMembers.count())).toBe(2);
    expect(await q(3, () => author.noJoinsOrderedMembers.count())).toBe(2);
  });

  it("polymophic disable joins through ordering", async () => {
    expect(await q(1, () => author.orderedMembers.toArray())).toEqual([member2, member]);
    expect(await q(3, () => author.noJoinsOrderedMembers.toArray())).toEqual([member2, member]);
  });

  it("polymorphic disable joins through reordering", async () => {
    expect(await q(1, () => author.orderedMembers.reorder({ id: "asc" }).toArray())).toEqual([
      member,
      member2,
    ]);
    expect(await q(3, () => author.noJoinsOrderedMembers.reorder({ id: "asc" }).toArray())).toEqual(
      [member, member2],
    );
  });

  it("polymorphic disable joins through ordered scopes", async () => {
    expect(await q(1, () => author.orderedMembers.unnamed().toArray())).toEqual([member2, member]);
    expect(await q(3, () => author.noJoinsOrderedMembers.unnamed().toArray())).toEqual([
      member2,
      member,
    ]);
  });

  it("polymorphic disable joins through ordered chained scopes", async () => {
    const member3 = await Member.create({ member_type_id: memberType.id });
    const member4 = await Member.create({ member_type_id: memberType.id, name: "named" });
    await (post2 as any).comments.create({
      body: "text",
      origin_id: member3.id,
      origin_type: "Member",
    });
    await (post2 as any).comments.create({
      body: "text",
      origin_id: member4.id,
      origin_type: "Member",
    });
    const expected = [member3, member2, member];
    expect(
      await q(1, () =>
        (author.association("orderedMembers") as CollectionAssociation).reader
          .unnamed()
          .withMemberTypeId(memberType.id)
          .toArray(),
      ),
    ).toEqual(expected);
    expect(
      await q(3, () =>
        (author.association("noJoinsOrderedMembers") as CollectionAssociation).reader
          .unnamed()
          .withMemberTypeId(memberType.id)
          .toArray(),
      ),
    ).toEqual(expected);
  });

  it("polymorphic disable joins through ordered scope limits", async () => {
    expect(await q(1, () => author.orderedMembers.unnamed().limit(1).toArray())).toEqual([member2]);
    expect(await q(3, () => author.noJoinsOrderedMembers.unnamed().limit(1).toArray())).toEqual([
      member2,
    ]);
  });

  it("polymorphic disable joins through ordered scope first", async () => {
    expect(await q(1, () => author.orderedMembers.unnamed().first())).toEqual(member2);
    expect(await q(3, () => author.noJoinsOrderedMembers.unnamed().first())).toEqual(member2);
  });

  it("order applied in double join", async () => {
    expect(await q(1, () => author.members.toArray())).toEqual([member2, member]);
    expect(await q(3, () => (author as any).noJoinsMembers.toArray())).toEqual([member2, member]);
  });

  it("first and scope applied in double join", async () => {
    expect(await q(1, () => author.members.unnamed().first())).toEqual(member2);
    expect(await q(3, () => (author as any).noJoinsMembers.unnamed().first())).toEqual(member2);
  });

  it("first and scope in double join applies order in memory", async () => {
    const disableJoinsSql = await self().captureSql({}, async () => {
      await (author as any).noJoinsMembers.unnamed().first();
    });
    expect(disableJoinsSql[disableJoinsSql.length - 1]).not.toMatch(/ORDER BY/);
  });

  it("limit and scope applied in double join", async () => {
    expect(await q(1, () => author.members.unnamed().limit(1).toArray())).toEqual([member2]);
    expect(await q(3, () => author.noJoinsMembers.unnamed().limit(1))).toEqual([member2]);
  });

  it("limit and scope in double join applies limit in memory", async () => {
    const disableJoinsSql = await self().captureSql({}, async () => {
      await author.noJoinsMembers.unnamed().first();
    });
    expect(disableJoinsSql[disableJoinsSql.length - 1]).not.toMatch(/LIMIT 1/);
  });

  it("ordered disable joins through with composite primary key source", async () => {
    const author = (await CpkAuthor.createBang({ name: "Eddie" })) as any;
    const order1 = await CpkOrder.createBang({ shop_id: 1, status: "open" });
    const order2 = await CpkOrder.createBang({ shop_id: 1, status: "closed" });
    await CpkBook.createBang({ id: [author.id, 1], title: "first", order: order1 });
    await CpkBook.createBang({ id: [author.id, 2], title: "second", order: order2 });

    expect(await author.noJoinsOrders.toArray()).toEqual(await author.orders.toArray());
    expect(await author.noJoinsOrders.toArray()).toEqual([order2, order1]);
  });
});
