import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  assertChanges,
  assertEmpty,
  assertEqual,
  assertIncludes,
  assertNoChanges,
  assertNotEqual,
  assertNil,
  assertNotEmpty,
  assertNotIncludes,
  assertPredicate,
  assertRaises,
  assertSame,
  Minitest,
} from "@blazetrails/activesupport/testing/assertions";
import {
  Mock,
  MockExpectationError,
  assertCalledWith,
} from "@blazetrails/activesupport/testing/method-call-assertions";
import { aryIncludes } from "@blazetrails/ruby-compat/array";
import { rbAnyToS, rbInspect } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Data, Struct } from "@blazetrails/ruby-compat/struct";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { ConnectionPool } from "../../../lib/connection-adapters/abstract/connection-pool.js";
import {
  raiseOnAssignToAttrReadonly,
  setRaiseOnAssignToAttrReadonly,
} from "../../../lib/active-record.js";
import { Rollback } from "../../../lib/errors.js";
import { Author } from "../../models/author.js";
import { College } from "../../models/college.js";
import { Base } from "@blazetrails/activerecord";
import { Comment } from "../../models/comment.js";
import { Company } from "../../models/company.js";
import { Contract } from "../../models/contract.js";
import { Course } from "../../models/course.js";
import { Entrant } from "../../models/entrant.js";
import { Essay } from "../../models/essay.js";
import { Post } from "../../models/post.js";
import { currentAdapter } from "../../support/adapter-helper.js";
import { fixtures } from "../../support/use-fixtures.js";

const RELATION = "#<ActiveRecord::Relation [#<Post ";

describe("the message of an assertion that fails on an unloaded relation", () => {
  const { self } = fixtures(["authors", "posts"]);

  it("shows the records when the assertion awaits its answer", async () => {
    const post = (await Post.first())!;
    const none = Post.where({ id: -1 });

    await expect(assertEmpty(Post.limit(1))).rejects.toThrow(`Expected ${RELATION}`);
    await expect(assertEmpty(Post.limit(1), "custom")).rejects.toThrow(
      /^custom\.\nExpected .*\]> to be empty\.$/s,
    );
    await expect(assertNotEmpty(none)).rejects.toThrow(
      "Expected #<ActiveRecord::Relation []> to not be empty.",
    );
    await expect(assertIncludes(none, post)).rejects.toThrow(
      `Expected #<ActiveRecord::Relation []> to include ${post.inspect()}.`,
    );
    await expect(assertNotIncludes(Post.where({ id: post.id }), post)).rejects.toThrow(
      `Expected ${RELATION}`,
    );
  });

  it("starts no query when the assertion is synchronous", async () => {
    const author = (await Author.first())!;
    for (const relation of [Post.all(), author.posts]) {
      const sql = await self().captureSql({}, async () => {
        for (const failing of [
          () => assertNil(relation),
          () => assertPredicate(relation, () => false),
          () => assertSame(relation, null),
        ]) {
          expect(failing).toThrow(/^Expected (?:nil to be the same as )?#<[\w:]+:0x/);
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      expect(sql).toEqual([]);
    }
  });

  it("shows the records of a loaded association to a synchronous assertion", async () => {
    const author = (await Author.first())!;
    await author.posts.load();
    expect(() => assertNil(author.posts)).toThrow(
      "Expected #<ActiveRecord::Associations::CollectionProxy [#<",
    );
  });

  it("shows the built records of a new owner, which need no query", async () => {
    const author = new Author();
    const post = author.posts.build({ title: "Built" });
    const inspected = `#<ActiveRecord::Associations::CollectionProxy [${post.inspect()}]>`;
    expect(() => assertNil(author.posts)).toThrow(`Expected ${inspected} to be nil.`);

    const other = new Author();
    const built = other.posts.build({ title: "Built" });
    expect(await other.posts.inspect()).toBe(
      `#<ActiveRecord::Associations::CollectionProxy [${built.inspect()}]>`,
    );
  });
});

describe("the message of an assertion that fails on a relation inside a container", () => {
  const { self } = fixtures(["authors", "posts"]);

  it("starts no query and shows no promise when the assertion is synchronous", async () => {
    const recursive: unknown[] = [Post.all()];
    recursive.push(recursive);
    const sql = await self().captureSql({}, async () => {
      for (const [failing, message] of [
        [() => assertNil([Post.all()]), /^Expected \[#<[\w:]+:0x\w+>\] to be nil\.$/],
        [() => assertNil(recursive), /^Expected \[#<[\w:]+:0x\w+>, \[\.\.\.\]\] to be nil\.$/],
        [
          () => assertNil(new Set([Post.all()])),
          /^Expected #<Set: \{#<[\w:]+:0x\w+>\}> to be nil\.$/,
        ],
        [() => assertNil(new Map([["posts", [Post.all()]]])), /^Expected \{"posts"=>\[#<[\w:]+:0x/],
        [() => assertEqual({ posts: Post.all() }, {}), /"posts"=>#<[\w:]+:0x/],
      ] as [() => void, RegExp][]) {
        expect(failing).toThrow(message);
        expect(failing).not.toThrow("[object Promise]");
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(sql).toEqual([]);
  });

  it("shows the nested records when the assertion awaits its answer", async () => {
    const post = (await Post.first())!;
    const nested = Post.where({ id: post.id });
    await expect(assertIncludes(Post.where({ id: -1 }), [nested])).rejects.toThrow(
      `Expected #<ActiveRecord::Relation []> to include [#<ActiveRecord::Relation [${post.inspect()}]>].`,
    );
  });
});

describe("the message of an assertion that fails on a relation in an instance variable", () => {
  const { self } = fixtures(["posts"]);

  class Holder {
    owner: Holder | null = null;
    constructor(readonly _recentPosts: unknown) {}
  }

  it("starts no query and shows no promise when the assertion is synchronous", async () => {
    const recursive = new Holder([Post.all()]);
    recursive.owner = recursive;
    const sql = await self().captureSql({}, async () => {
      for (const [failing, message] of [
        [
          () => assertNil(new Holder(Post.all())),
          /^Expected #<[\w:]*Holder:0x\w+ @recent_posts=#<Post::ActiveRecord_Relation:0x\w+>, @owner=nil> to be nil\.$/,
        ],
        [
          () => assertNil([new Holder({ posts: Post.all() })]),
          /^Expected \[#<[\w:]*Holder:0x\w+ @recent_posts=\{"posts"=>#<Post::ActiveRecord_Relation:0x\w+>\}, @owner=nil>\] to be nil\.$/,
        ],
        [
          () => assertNil(recursive),
          /^Expected #<[\w:]*Holder:(0x\w+) @recent_posts=\[#<[\w:]+:0x\w+>\], @owner=#<[\w:]*Holder:\1 \.\.\.>> to be nil\.$/,
        ],
        [
          () => assertNil(Object.assign(new Holder(Post.all()), { inspect: true })),
          /^Expected #<[\w:]*Holder:0x\w+ @recent_posts=#<Post::ActiveRecord_Relation:0x\w+>, @owner=nil, @inspect=true> to be nil\.$/,
        ],
        [
          () => assertNil(new Holder([Post.all(), new Uint8Array([97, 255])])),
          /@recent_posts=\[#<Post::ActiveRecord_Relation:0x\w+>, "a\\xFF"\], @owner=nil>/,
        ],
        [
          () => assertNil(Object.create({}, { posts: { value: Post.all(), enumerable: true } })),
          /^Expected \{"posts"=>#<Post::ActiveRecord_Relation:0x\w+>\} to be nil\.$/,
        ],
      ] as [() => void, RegExp][]) {
        expect(failing).toThrow(message);
      }
      expect(() => assertNil(recursive)).toThrow(rbAnyToS(recursive).slice(0, -1));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(sql).toEqual([]);
  });

  it("shows the records when the assertion awaits its answer", async () => {
    const post = (await Post.first())!;
    const holder = new Holder(Post.where({ id: post.id }));
    const inspected = `@recent_posts=#<ActiveRecord::Relation [${post.inspect()}]>, @owner=nil>`;

    await expect(assertIncludes(Post.where({ id: -1 }), holder)).rejects.toThrow(
      `Expected #<ActiveRecord::Relation []> to include ${rbAnyToS(holder).slice(0, -1)} ${inspected}.`,
    );
    await expect(assertEqual(holder, Post.where({ id: -1 }))).rejects.toThrow(inspected);
  });
});

describe("the message of an assertion that fails on a relation in a struct", () => {
  const { self } = fixtures(["posts"]);

  const Holder = Struct.new("posts", "owner");

  class Feed extends Struct.new("posts") {
    #title = "feed";
    override inspect(): string {
      return `#<Feed ${this.#title} ${rbInspect(this.posts)}>`;
    }
  }

  it("starts no query and shows no promise when the assertion is synchronous", async () => {
    const recursive = new Holder([Post.all()], null);
    recursive.owner = recursive;
    const frozen = Object.freeze(new Holder(Post.all(), 1));
    const sql = await self().captureSql({}, async () => {
      for (const [failing, message] of [
        [
          () => assertNil(frozen),
          /^Expected #<struct posts=#<Post::ActiveRecord_Relation:0x\w+>, owner=1> to be nil\.$/,
        ],
        [
          () => assertNil([recursive]),
          /^Expected \[#<struct posts=\[#<[\w:]+:0x\w+>\], owner=#<struct #<Class:0x\w+>:\.\.\.>>\] to be nil\.$/,
        ],
        [
          () => assertNil(new Feed(Post.all())),
          /^Expected #<Feed feed #<Post::ActiveRecord_Relation:0x\w+>> to be nil\.$/,
        ],
      ] as [() => void, RegExp][]) {
        expect(failing).toThrow(message);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(sql).toEqual([]);
  });

  it("shows the records when the assertion awaits its answer", async () => {
    const post = (await Post.first())!;
    const relation = Post.where({ id: post.id });
    const inspected = `#<ActiveRecord::Relation [${post.inspect()}]>`;

    await expect(
      assertIncludes(Post.where({ id: -1 }), new Holder(relation, null)),
    ).rejects.toThrow(
      `Expected #<ActiveRecord::Relation []> to include #<struct posts=${inspected}, owner=nil>.`,
    );
    await expect(assertEqual(new Feed(relation), Post.where({ id: -1 }))).rejects.toThrow(
      `#<Feed feed ${inspected}>`,
    );
    expect(await relation.inspect()).toBe(inspected);
  });

  it("shows a frozen relation and leaves its class as it was", async () => {
    const relation = Object.freeze(Post.all());
    const proto = Object.getPrototypeOf(relation) as object;
    const before = Object.getOwnPropertyDescriptor(proto, "inspect");
    expect(() => assertNil(relation)).toThrow(
      /^Expected #<Post::ActiveRecord_Relation:0x\w+> to be nil\.$/,
    );
    expect(Object.getOwnPropertyDescriptor(proto, "inspect")).toEqual(before);
  });
});

describe("the message of an assertion that fails on a relation in a Data", () => {
  const { self } = fixtures(["posts"]);

  const Holder = Data.define("posts");

  it("starts no query and shows no promise when the assertion is synchronous", async () => {
    const sql = await self().captureSql({}, async () => {
      for (const holder of [new Holder(Post.all()), new Holder([Post.all()])]) {
        const failing = () => assertNil(holder);
        expect(failing).toThrow(/posts=\[?#<Post::ActiveRecord_Relation:0x\w+>\]?> to be nil\.$/);
        expect(failing).not.toThrow("[object Promise]");
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(sql).toEqual([]);
  });

  it("shows the records when the assertion awaits its answer", async () => {
    const post = (await Post.first())!;
    const holder = new Holder(Post.where({ id: post.id }));
    await expect(assertIncludes(Post.where({ id: -1 }), holder)).rejects.toThrow(
      `posts=#<ActiveRecord::Relation [${post.inspect()}]>>.`,
    );
  });
});

describe("an assertion that compares a relation", () => {
  const { self } = fixtures(["authors", "posts"]);

  it("awaits the comparison in assertEqual and assertNotEqual", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const same = relation();

    await assertEqual(relation(), [post]);
    await assertEqual([post], relation());
    await assertEqual(relation(), relation());
    await assertEqual(same, same).then((result) => expect(result).toBe(true));
    await assertNotEqual(relation(), []);
    await assertNotEqual([], relation());
    await assertNotEqual(relation(), null);
    const unequal: Promise<true> = assertEqual(5, relation());
    await expect(unequal).rejects.toThrow(post.inspect());
    const refuted: Promise<true> = assertNotEqual(5, relation());
    await refuted;
    await expect(assertEqual(null, relation())).rejects.toThrow(post.inspect());

    await expect(assertEqual(relation(), [])).rejects.toThrow(post.inspect());
    await expect(assertEqual([], relation())).rejects.toThrow(post.inspect());
    await expect(assertEqual(relation(), 1, "custom")).rejects.toThrow(/^custom\.\n/);
    await expect(assertNotEqual(relation(), [post])).rejects.toThrow(
      `Expected [${post.inspect()}] to not be equal to ${RELATION}`,
    );
    await expect(assertEqual(relation(), Post.where({ id: [post.id] }).limit(1))).rejects.toThrow(
      "No visible difference in the Post::ActiveRecord_Relation#inspect output.",
    );
  });

  it("compares the records of an association", async () => {
    const author = (await Author.first())!;
    const posts = await author.posts;
    await assertEqual(author.posts, posts);
    await assertEqual(posts, author.posts);
    await expect(assertEqual(author.posts, [])).rejects.toThrow("CollectionProxy");
  });

  it("raises where a nested comparison cannot be awaited", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    expect(() => rbEqual([relation()], [[]])).toThrow(TypeError);
    expect(() => rbEqual({ posts: relation() }, { posts: [] })).toThrow(TypeError);
  });

  it("awaits the comparison of a relation inside a container", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const S = Struct.new("posts");
    const D = Data.define("posts");
    const containers: ((posts: unknown) => unknown)[] = [
      (posts) => [1, posts],
      (posts) => ({ posts }),
      (posts) => new Map([["posts", posts]]),
      (posts) => new S(posts),
      (posts) => new D(posts),
      (posts) => [{ posts: new S(new D([posts])) }],
    ];

    for (const hold of containers) {
      const assertions: [unknown, unknown, boolean][] = [
        [hold(relation()), hold([post]), true],
        [hold([post]), hold(relation()), true],
        [hold(relation()), hold(relation()), true],
        [hold(relation()), hold([]), false],
        [hold([]), hold(relation()), false],
        [hold(await relation().load()), hold([post]), true],
      ];
      for (const [exp, act, equal] of assertions) {
        const run = async (assertion: typeof assertEqual) => assertion(exp, act);
        if (equal) {
          expect(await run(assertEqual)).toBe(true);
          await expect(run(assertNotEqual)).rejects.toThrow("to not be equal to");
        } else {
          expect(await run(assertNotEqual)).toBe(true);
          await expect(run(assertEqual)).rejects.toThrow(post.inspect());
        }
      }
    }
    await assertNotEqual([relation()], [null]);
    await expect((async () => assertEqual([relation(), 1], [[post], 2]))()).rejects.toThrow(
      post.inspect(),
    );
    await expect(
      (async () => assertEqual([relation(), relation()], [[post], []]))(),
    ).rejects.toThrow(post.inspect());
  });

  it("stops at the first unequal element, before a later relation is queried", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const invalid = () => Post.where("no_such_column = 1");

    expect(await assertNotEqual([relation(), invalid()], [[], []])).toBe(true);
    expect(await assertNotEqual([relation(), Post.all()], [[post], Post.limit(1)])).toBe(true);
    await expect(
      (async () => assertNotEqual([relation(), invalid()], [[post], []]))(),
    ).rejects.toThrow("no_such_column");
  });

  it("stops at the first unequal relation, before a later element that raises", async () => {
    const post = (await Post.first())!;
    const strict = {
      equals() {
        throw new TypeError("foreign operand");
      },
    };
    expect(assertNotEqual([Post.all(), strict], [Post.limit(1), 1])).toBe(true);
    expect(await assertNotEqual([Post.all(), strict], [[], 1])).toBe(true);
    await expect(
      (async () => assertNotEqual([Post.where({ id: post.id }), strict], [[post], 1]))(),
    ).rejects.toThrow("foreign operand");
  });

  it("answers a container's own == with a comparison that needs no query", async () => {
    class Either extends Struct.new("id", "posts") {
      equals(other: Either): boolean {
        return rbEqual(this.posts, other.posts) || this.id === other.id;
      }
    }
    await assertEqual(new Either(1, Post.all()), new Either(1, Post.limit(1)));
    await assertNotEqual(new Either(1, Post.all()), new Either(2, Post.limit(1)));

    const post = (await Post.first())!;
    const pending = (id: number) => [Post.where({ id: post.id }), new Either(id, Post.all())];
    expect(await assertEqual(pending(1), [[post], new Either(1, Post.limit(1))])).toBe(true);
    expect(await assertNotEqual(pending(1), [[post], new Either(2, Post.limit(1))])).toBe(true);
  });

  it("awaits a nested relation in assertChanges and assertNoChanges", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const run = (assertion: typeof assertChanges, from: unknown, to: unknown, options: object) => {
      let value = from;
      return assertion(
        () => value,
        null,
        options,
        () => {
          value = to;
        },
      );
    };

    await run(assertChanges, [relation()], [[]], {});
    await run(assertChanges, { posts: [post] }, {}, { from: { posts: relation() } });
    await run(assertChanges, {}, { posts: [post] }, { to: { posts: relation() } });
    await expect(run(assertChanges, [relation()], [[post]], {})).rejects.toThrow("didn't change");
    await run(assertNoChanges, [relation()], [[post]], {});
    await run(assertNoChanges, [[post]], [[post]], { from: [relation()] });
    await expect(run(assertNoChanges, [relation()], [[]], {})).rejects.toThrow("changed");
    await expect(run(assertNoChanges, [[]], [[]], { from: [relation()] })).rejects.toThrow(
      "Expected initial value of",
    );
  });

  it("awaits a relation inside an Array in assertIncludes and assertNotIncludes", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const S = Struct.new("posts");
    const containers: ((posts: unknown) => unknown)[] = [
      (posts) => posts,
      (posts) => [posts],
      (posts) => ({ posts }),
      (posts) => new S(posts),
    ];

    for (const hold of containers) {
      for (const [collection, obj, included] of [
        [[1, hold(relation())], hold([post]), true],
        [[hold([]), hold([post])], hold(relation()), true],
        [[hold(Post.where({ id: -1 })), hold(relation())], hold([post]), true],
        [[hold(relation()), 1], hold([]), false],
        [[hold([])], hold(relation()), false],
      ] as [unknown[], unknown, boolean][]) {
        const run = async (assertion: typeof assertIncludes) => assertion(collection, obj);
        const [passing, failing] = included
          ? [assertIncludes, assertNotIncludes]
          : [assertNotIncludes, assertIncludes];
        expect(await run(passing)).toBe(true);
        await expect(run(failing)).rejects.toThrow(post.inspect());
      }
    }
  });

  it("stops at the first match in an Array, before a later relation is queried", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const invalid = () => Post.where("no_such_column = 1");

    const sql = await self().captureSql({}, async () => {
      expect(await assertIncludes([relation(), invalid()], [post])).toBe(true);
    });
    expect(sql).toHaveLength(1);
    await expect((async () => assertIncludes([relation(), invalid()], []))()).rejects.toThrow(
      "no_such_column",
    );
  });

  it("answers at once in assertIncludes where no comparison is pending", () => {
    expect(assertIncludes([1, Post.all()], Post.all())).toBe(true);
    expect(assertNotIncludes([1, Post.all()], Post.limit(1))).toBe(true);
    expect(() => assertIncludes([1, Post.all()], Post.limit(1))).toThrow("to include");
    expect(assertIncludes([1, [2]], [2])).toBe(true);
  });

  it("types assertIncludes on an Array of relations as one to await", async () => {
    const post = (await Post.first())!;
    const held = assertIncludes([Post.where({ id: post.id })], [post]);
    const nested = assertNotIncludes([[Post.where({ id: post.id })]], [[]]);
    const obj = assertIncludes([[post]], Post.where({ id: post.id }));
    expectTypeOf(held).toEqualTypeOf<true | Promise<true>>();
    expectTypeOf(nested).toEqualTypeOf<true | Promise<true>>();
    expectTypeOf(obj).toEqualTypeOf<true | Promise<true>>();
    for (const answer of [held, nested, obj]) expect(await answer).toBe(true);
    expectTypeOf(assertIncludes([post], post)).toEqualTypeOf<true>();
    expectTypeOf(assertIncludes(Post.all(), post)).toEqualTypeOf<Promise<true>>();
    await assertIncludes(Post.all(), post);
  });

  it("types an assertion on a container of a relation as one to await", async () => {
    const relation = () => Post.limit(1);
    const posts = await relation();
    const S = Struct.new<"posts", { posts: ReturnType<typeof relation> }>("posts");
    type Awaited = true | Promise<true>;
    const answers = [
      assertEqual([relation()], [posts]),
      assertEqual({ held: [relation()] }, { held: [posts] }),
      assertEqual(new Map([["posts", posts]]), new Map([["posts", relation()]])),
      assertEqual(new S(relation()), new S(posts)),
      assertNotEqual([relation()], [[]]),
    ] as const;
    expectTypeOf(answers[0]).toEqualTypeOf<Awaited>();
    expectTypeOf(answers[1]).toEqualTypeOf<Awaited>();
    expectTypeOf(answers[2]).toEqualTypeOf<Awaited>();
    expectTypeOf(answers[3]).toEqualTypeOf<Awaited>();
    expectTypeOf(answers[4]).toEqualTypeOf<Awaited>();
    for (const answer of answers) expect(await answer).toBe(true);
    expectTypeOf(assertEqual([1, { a: "b" }], [1, { a: "b" }])).toEqualTypeOf<true>();
    expectTypeOf(assertEqual(posts, [...posts])).toEqualTypeOf<true>();
  });

  it("leaves the equals of a relation's class as it was", async () => {
    const relation = Post.all();
    const proto = Object.getPrototypeOf(relation) as object;
    const before = Object.getOwnPropertyDescriptor(proto, "equals");
    await expect((async () => assertEqual([relation], [[]]))()).rejects.toThrow("+[[]]");
    expect(Object.getOwnPropertyDescriptor(proto, "equals")).toEqual(before);
  });

  it("raises where a comparison of Struct members cannot be awaited", () => {
    const S = Struct.new("posts");
    const failing = () => rbEqual(new S(Post.all()), new S([]));
    expect(failing).toThrow(TypeError);
    expect(failing).toThrow("== answered a promise for a Struct member");
    assertEqual(new S(Post.all()), new S(Post.all()));
    assertNotEqual(new S(Post.all()), new S(Post.limit(1)));
  });

  it("raises where an Array search cannot await a relation's comparison", () => {
    const failing = () => aryIncludes([Post.all()], []);
    expect(failing).toThrow(TypeError);
    expect(failing).toThrow("== answered a promise for an Array element");
    expect(aryIncludes([Post.all()], Post.all())).toBe(true);
    expect(aryIncludes([Post.all()], Post.limit(1))).toBe(false);
  });

  it("compares before with to: only once the value did not change", async () => {
    const strict = (value: number) => ({
      equals(other: { value: number }) {
        if (typeof other !== "object") throw new TypeError("foreign operand");
        return other.value === value;
      },
      value,
    });
    let value = strict(1);
    await assertChanges(
      () => value,
      null,
      {},
      () => {
        value = strict(2);
      },
    );
  });

  it("shows the nested records in the diff of assertNoChanges", async () => {
    const post = (await Post.first())!;
    const version = Minitest.VERSION;
    Minitest.VERSION = "6.0.6";
    try {
      for (const before of [[Post.where({ id: post.id })], null]) {
        let value: unknown = before;
        const after = before === null ? [Post.where({ id: post.id })] : [];
        await expect(
          assertNoChanges(
            () => value,
            null,
            {},
            () => {
              value = after;
            },
          ),
        ).rejects.toThrow(post.inspect());
      }
    } finally {
      Minitest.VERSION = version;
    }
  });

  it("awaits from: and to: in assertChanges and assertNoChanges", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const inspected = `#<ActiveRecord::Relation [${post.inspect()}]>`;
    let value: unknown;
    const run = (assertion: typeof assertChanges, from: unknown, to: unknown, options: object) => {
      value = from;
      return assertion(
        () => value,
        null,
        options,
        () => {
          value = to;
        },
      );
    };

    await run(assertChanges, [post], [], { from: relation() });
    await run(assertChanges, [], [post], { to: relation() });
    await run(assertNoChanges, [post], [post], { from: relation() });

    await expect(run(assertChanges, [], [post], { from: relation() })).rejects.toThrow(
      `Expected change from ${inspected}, got []`,
    );
    await expect(run(assertChanges, [post], [], { to: relation() })).rejects.toThrow(
      `Expected change to ${inspected}, got []`,
    );
    await expect(run(assertChanges, [post], [post], { to: relation() })).rejects.toThrow(
      `didn't change. It was already ${inspected}.`,
    );
    await expect(run(assertNoChanges, [], [], { from: relation() })).rejects.toThrow(
      `Expected initial value of ${inspected}, got []`,
    );
  });
});

describe("assertCalledWith on a relation", () => {
  const { self } = fixtures(["authors", "posts", "comments"]);

  const object = { foo: (..._args: unknown[]): unknown => "original" };
  const reset = (relation: { reset(): object | void }) => {
    relation.reset();
  };

  it("awaits the comparison of an argument", async () => {
    const post = (await Post.first())!;
    const author = (await Author.first())!;
    const relation = () => Post.where({ id: post.id });

    await assertCalledWith(object, "foo", [relation(), 1], { returns: 2 }, async () => {
      expect(object.foo([post], 1)).toBe(2);
    });
    await assertCalledWith(object, "foo", [[post]], {}, async () => {
      object.foo(relation());
    });
    await assertCalledWith(object, "foo", [author.posts], {}, async () => {
      object.foo(await author.posts);
    });

    await expect(
      assertCalledWith(object, "foo", [relation()], {}, async () => {
        object.foo([]);
        await new Promise((resolve) => setTimeout(resolve, 10));
        throw new Error("raised after the call");
      }),
    ).rejects.toThrow(
      new MockExpectationError("mocked method :call called with unexpected arguments [[]]"),
    );
    await expect(
      assertCalledWith(object, "foo", [[]], {}, async () => {
        object.foo(relation());
      }),
    ).rejects.toThrow(
      `called with unexpected arguments [#<ActiveRecord::Relation [${post.inspect()}]>]`,
    );
  });

  it("awaits the comparison of a relation inside a container", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });
    const S = Struct.new("posts");
    const D = Data.define("posts");
    const containers: ((posts: unknown) => unknown)[] = [
      (posts) => [{ posts }],
      (posts) => ({ posts }),
      (posts) => new S(posts),
      (posts) => new D(posts),
    ];

    for (const hold of containers) {
      await assertCalledWith(object, "foo", [hold(relation()), 1], {}, async () => {
        object.foo(hold([post]), 1);
      });
      await assertCalledWith(object, "foo", [hold([post])], {}, async () => {
        object.foo(hold(relation()));
      });
      await assertCalledWith(object, "foo", [], { held: hold(relation()) }, async () => {
        object.foo({ held: hold([post]) });
      });

      const argument = assertCalledWith(object, "foo", [hold([])], {}, async () => {
        object.foo(hold(relation()));
      });
      await expect(argument).rejects.toThrow(MockExpectationError);
      await expect(argument).rejects.toThrow(`#<ActiveRecord::Relation [${post.inspect()}]>`);
      await expect(
        assertCalledWith(object, "foo", [], { held: hold(relation()) }, async () => {
          object.foo({ held: hold([]) });
        }),
      ).rejects.toThrow(MockExpectationError);

      const error = await assertRaises([TypeError], {}, () =>
        assertCalledWith(
          object,
          "foo",
          [hold(relation())],
          {},
          () => void object.foo(hold([post])),
        ),
      );
      await (error.cause as Thread).value();
    }
  });

  describe("a block that deletes the rows after the call", () => {
    const first = () => Post.where({ id: 1 });
    const second = () => Post.where({ id: 2 });

    it("compares every relation in one argument", async () => {
      const posts = [[await Post.find(1)], [await Post.find(2)]];
      await assertCalledWith(object, "foo", [posts], {}, async () => {
        object.foo([first(), second()]);
        await Post.deleteAll();
      });
    });

    it("compares the relations of every argument", async () => {
      const posts = [await Post.find(1)];
      const others = [await Post.find(2)];
      await assertCalledWith(object, "foo", [[posts, others], [others]], {}, async () => {
        const called = [second()];
        object.foo([first(), second()], called);
        called.length = 0;
        await Post.deleteAll();
      });
    });

    it("compares every relation in one keyword", async () => {
      const posts = [[await Post.find(1)], [await Post.find(2)]];
      await assertCalledWith(object, "foo", [], { posts: [first(), second()] }, async () => {
        object.foo({ posts });
        await Post.deleteAll();
      });
    });

    it("compares a relation with an association, which both query", async () => {
      const author = (await Author.first())!;
      const posts = () => Post.where({ author_id: author.id }).order("id");
      await assertCalledWith(object, "foo", [[first(), posts()]], {}, async () => {
        object.foo([first(), author.posts.order("id")]);
        await Post.deleteAll();
      });
    });
  });

  it("raises for the first unequal relation, not for the error of a later one", async () => {
    let raised = false;
    const failing = Object.defineProperty(Post.where({ id: 2 }), "clone", {
      value: () => {
        if (raised) return Post.where({ id: 2 });
        raised = true;
        throw new Error("raised by the later query");
      },
    });
    const mock = new Mock();
    mock.expect("call", null, [[[], []]]);
    mock.call([Post.where({ id: 1 }), failing]);
    await expect(mock.awaitComparisons()).rejects.toThrow(MockExpectationError);
    expect(raised).toBe(true);

    raised = false;
    mock.expect("call", null, [[]]);
    mock.call(failing);
    await expect(mock.awaitComparisons()).rejects.toThrow("raised by the later query");
  });

  it("leaves the relation as it was for the block to read", async () => {
    const author = (await Author.first())!;
    const isPreloaded = (records: Author[]) => records[0].association("posts").isLoaded();
    for (const read of [
      async (relation: ReturnType<typeof Author.includes>) => relation.records(),
      async (relation: ReturnType<typeof Author.includes>) => relation.toArray(),
      async (relation: ReturnType<typeof Author.includes>) => (await relation.load()).records(),
      async (relation: ReturnType<typeof Author.includes>) =>
        relation.where({ id: author.id }).records(),
    ]) {
      await assertCalledWith(object, "foo", [[author]], {}, async () => {
        const relation = Author.where({ id: author.id }).includes("posts");
        object.foo(relation);
        expect(relation.skipPreloadingValue).toBe(false);
        expect(isPreloaded((await read(relation)) as Author[])).toBe(true);
      });
    }
  });

  it("shows the rows that were compared after the block deletes them", async () => {
    const author = (await Author.first())!;
    const post = await Post.find(1);
    for (const [relation, shown] of [
      [Post.where({ id: 1 }), "Relation"],
      [Post.where({ id: 1 }).includes("comments"), "Relation"],
      [author.posts, "Associations::CollectionProxy"],
      [author.postsWithComments, "Associations::CollectionProxy"],
    ] as const) {
      await expect(
        Post.transaction(
          async () => {
            await assertCalledWith(object, "foo", [[]], {}, async () => {
              object.foo(relation);
              await Post.deleteAll();
            });
          },
          { requiresNew: true },
        ),
      ).rejects.toThrow(
        `called with unexpected arguments [#<ActiveRecord::${shown} [${post.inspect()}`,
      );
    }
  });

  it("leaves a relation with nothing to preload loaded with the rows of the call", async () => {
    const posts = [await Post.find(1)];
    await assertCalledWith(object, "foo", [posts], {}, async () => {
      const relation = Post.where({ id: 1 });
      object.foo(relation);
      await Post.deleteAll();
      expect(await relation.records()).toHaveLength(1);
    });
  });

  describe("the argument after the call", () => {
    const isPreloaded = (records: unknown[], name: string) =>
      (records as Post[]).every((record) => record.association(name).isLoaded());

    const readsWithoutQuery = async (relation: { records(): Promise<unknown[]> }) => {
      let records: unknown[] = [];
      const sql = await self().captureSql({}, async () => {
        records = await relation.records();
      });
      expect(sql).toEqual([]);
      return records;
    };

    it("is an association loaded with the rows of the call", async () => {
      const author = (await Author.first())!;
      const posts = await Post.where({ author_id: author.id });
      await assertCalledWith(object, "foo", [posts], {}, async () => {
        object.foo(author.posts);
        await Post.deleteAll();
        await assertEqual(posts, await author.posts.records());
      });
      await assertEqual(posts, await readsWithoutQuery(author.posts));
      expect(await author.posts.size()).toBe(posts.length);
    });

    it("keeps the records built before and after the call", async () => {
      const author = (await Author.first())!;
      const posts = await Post.where({ author_id: author.id });
      const before = author.posts.build({ title: "Before", body: "Before" });
      let after: Post | undefined;
      await assertCalledWith(object, "foo", [[...posts, before]], {}, async () => {
        object.foo(author.posts);
        after = author.posts.build({ title: "After", body: "After" });
      });
      await assertEqual([...posts, before, after], await author.posts.records());
    });

    it("is a relation loaded with its preloads", async () => {
      const author = (await Author.first())!;
      const posts = await Post.where({ author_id: author.id });
      const relation = Author.where({ id: author.id }).includes("posts");
      await assertCalledWith(object, "foo", [[author]], {}, async () => {
        object.foo(relation);
        await Post.deleteAll();
        await Author.deleteAll();
      });
      const [loaded] = (await readsWithoutQuery(relation)) as Author[];
      await assertEqual(posts, await readsWithoutQuery(loaded.posts));
    });

    it("is an association loaded with the preloads of its scope", async () => {
      const author = (await Author.first())!;
      const posts = await Post.where({ author_id: author.id }).order("id");
      const called = await Author.find(author.id);
      await assertCalledWith(object, "foo", [posts], {}, async () => {
        object.foo(called.postsWithComments);
        expect(isPreloaded(await called.postsWithComments.records(), "comments")).toBe(true);
      });
      await assertEqual(posts, await readsWithoutQuery(called.postsWithComments));
    });

    it("is queried again once the block resets it", async () => {
      const author = (await Author.first())!;
      const posts = await Post.where({ author_id: author.id });
      const relation = Post.where({ id: 1 });
      await assertCalledWith(object, "foo", [posts, [await Post.find(1)]], {}, async () => {
        object.foo(author.posts, relation);
        await Post.deleteAll();
        await author.posts.reload();
        reset(relation);
        expect(await author.posts.records()).toEqual([]);
        expect(await relation.records()).toEqual([]);
      });
    });

    it("stays unloaded once the block resets it", async () => {
      const author = (await Author.first())!;
      for (const target of [author.posts, author.association("posts")]) {
        const posts = await Post.where({ author_id: author.id });
        await assertCalledWith(object, "foo", [posts], {}, async () => {
          object.foo(author.posts);
          reset(target);
        });
        expect(author.posts.isLoaded).toBe(false);
      }
      const posts = await Post.where({ author_id: author.id });
      await assertCalledWith(object, "foo", [posts], {}, async () => {
        object.foo(author.posts);
        reset(author.posts);
        await Post.deleteAll();
        expect(await author.posts.records()).toEqual([]);
      });
    });

    it("drops a built record that the block removes", async () => {
      const author = (await Author.first())!;
      const posts = await Post.where({ author_id: author.id });
      for (const remove of [
        async (built: Post) => author.posts.delete(built),
        async () => author.posts.reset(),
      ]) {
        reset(author.posts);
        const built = author.posts.build({ title: "Built", body: "Built" });
        await assertCalledWith(object, "foo", [[...posts, built]], {}, async () => {
          object.foo(author.posts);
          await remove(built);
        });
        await assertEqual(posts, await author.posts.records());
      }
    });

    it("keeps a record that the block creates", async () => {
      const author = (await Author.first())!;
      const posts = await Post.where({ author_id: author.id });
      let created: unknown;
      await assertCalledWith(object, "foo", [[...posts]], {}, async () => {
        object.foo(author.posts);
        created = await author.posts.create({ title: "New", body: "New" });
      });
      await assertEqual([...posts, created], await author.posts.records());
    });

    it("raises the error of a preload, as the call does in Ruby", async () => {
      const author = (await Author.first())!;
      await expect(
        assertCalledWith(object, "foo", [[author]], {}, async () => {
          object.foo(Author.where({ id: author.id }).includes("noSuchAssociation"));
        }),
      ).rejects.toThrow("noSuchAssociation");
    });
  });

  describe("the preloads of the argument", () => {
    fixtures(["essays"]);

    const essays = () => Essay.where({ writer_type: "Author" }).order("id");

    it("holds a polymorphic preload of the call", async () => {
      const expected = await essays();
      const relation = essays().includes("writer");
      await assertCalledWith(object, "foo", [[...expected]], {}, async () => {
        object.foo(relation);
        await Author.deleteAll();
        expect(relation.isLoaded).toBe(true);
      });
      const records = await relation.records();
      expect(records.map((essay) => (essay.association("writer").target as Author).name)).toEqual(
        records.map((essay) => essay.readAttribute("writer_id")),
      );
    });

    it("holds the preloads nested in a polymorphic one", async () => {
      const posts = await Post.where({ author_id: 1 }).order("id");
      const relation = essays().includes({ writer: "posts" });
      await assertCalledWith(object, "foo", [[...(await essays())]], {}, async () => {
        object.foo(relation);
        await Post.deleteAll();
      });
      const writers = (await relation.records()).map((essay) => essay.association("writer").target);
      const david = (writers as Author[]).find((author) => author.id === 1)!;
      const ids = (david.association("posts").target as Post[]).map((post) => post.id);
      expect(ids.sort()).toEqual(posts.map((post) => post.id).sort());
    });

    it("holds a preload whose scope takes the owner", async () => {
      const author = (await Author.first())!;
      await Post.where({ id: 1 }).updateAll({ body: `hello ${author.name}` });
      for (const associations of [
        "postsMentioningAuthor",
        ["postsMentioningAuthor", "postsWithComments"],
      ]) {
        await Author.transaction(async () => {
          const relation = Author.where({ id: author.id }).includes(associations);
          await assertCalledWith(object, "foo", [[author]], {}, async () => {
            object.foo(relation);
            await Post.deleteAll();
          });
          const [record] = await relation.records();
          const target = record.association("postsMentioningAuthor").target as Post[];
          expect(target.map((post) => post.id)).toEqual([1]);
          throw new Rollback();
        });
      }
    });

    it("holds a preload through an association whose source scope takes the owner", async () => {
      class AuthorWithMentions extends Author {
        static {
          this.tableName = "authors";
          this.hasMany("posts", { className: "PostWithMentions", foreignKey: "author_id" });
          this.hasMany("mentions", { through: "posts", source: "mentions" });
        }
      }
      class PostWithMentions extends Base {
        static {
          this.tableName = "posts";
          this.inheritanceColumn = "disabled";
          this.hasMany(
            "mentions",
            function (post: Base | null) {
              return post ? this.where({ body: post.readAttribute("title") }) : this;
            },
            { className: "Comment", foreignKey: "post_id" },
          );
        }
      }
      constSet(TopLevel, "PostWithMentions", PostWithMentions);
      const comment = (await Comment.where({ post_id: 1 }).order("id").first())!;
      await Post.where({ id: 1 }).updateAll({ title: comment.body });
      const author = await AuthorWithMentions.find(1);
      const relation = AuthorWithMentions.where({ id: 1 }).includes("mentions");
      const [loaded] = await AuthorWithMentions.where({ id: 1 }).includes("mentions");
      await assertCalledWith(object, "foo", [[author]], {}, async () => {
        object.foo(relation);
        await Comment.deleteAll();
      });
      const [record] = await relation.records();
      const ids = (record.association("mentions").target as Comment[]).map(({ id }) => id);
      expect(ids).toEqual([comment.id]);
      expect(record.association("posts").isLoaded()).toBe(loaded.association("posts").isLoaded());
    });

    it("holds the preloads of every argument", async () => {
      const author = (await Author.first())!;
      const count = (await Post.where({ author_id: author.id })).length;
      const relations = ["posts", "postsWithComments"].map((name) =>
        Author.where({ id: author.id }).includes(name),
      );
      await assertCalledWith(object, "foo", [[author], [author]], {}, async () => {
        object.foo(...relations);
        await Post.deleteAll();
      });
      const [first, second] = [await relations[0].records(), await relations[1].records()];
      expect(first[0].association("posts").target).toHaveLength(count);
      expect(second[0].association("postsWithComments").target).toHaveLength(count);

      await expect(
        assertCalledWith(object, "foo", [[author], [author]], {}, async () => {
          object.foo(
            Author.where({ id: author.id }),
            Author.where({ id: author.id }).includes("noSuchAssociation"),
          );
        }),
      ).rejects.toThrow("noSuchAssociation");
    });

    it("raises the error of a preload where the relation is unequal too", async () => {
      await expect(
        assertCalledWith(object, "foo", [[]], {}, async () => {
          object.foo(Author.where({ id: 1 }).includes("noSuchAssociation"));
        }),
      ).rejects.toThrow("noSuchAssociation");
      await expect(
        assertCalledWith(object, "foo", [[[], []]], {}, async () => {
          object.foo([
            Author.where({ id: 1 }),
            Author.where({ id: 1 }).includes("noSuchAssociation"),
          ]);
        }),
      ).rejects.toThrow(MockExpectationError);
    });
  });

  it("shows a JSON attribute that the block changes in place as it was at the call", async () => {
    const company = await Company.create({ name: "Contracting" });
    const contract = await Contract.create({ company_id: company.id });
    const record = await Contract.find(contract.id);
    company.contracts.target.push(record);
    record.metadata = { theme: { name: "light" } };
    await expect(
      assertCalledWith(object, "foo", [[]], {}, async () => {
        object.foo(company.contracts);
        (record.metadata as { theme: { name: string } }).theme.name = "dark";
      }),
    ).rejects.toThrow(/light/);
    expect((await company.contracts.records())[0]).toBe(record);
    expect(record.metadata).toEqual({ theme: { name: "dark" } });
  });

  it("shows the rows that each call of a mock compared", async () => {
    const author = (await Author.first())!;
    const posts = await Post.where({ author_id: author.id });
    const mock = new Mock();
    mock.expect("call", null, [[]]);
    mock.expect("call", null, [[]]);
    mock.call(author.posts);
    await Post.deleteAll();
    reset(author.posts);
    mock.call(author.posts);
    await expect(mock.awaitComparisons()).rejects.toThrow(posts[0].inspect());
  });

  it("compares a relation in a second call with the rows that the first call loaded", async () => {
    const author = (await Author.first())!;
    const posts = await Post.where({ author_id: author.id });
    const mock = new Mock();
    mock.expect("call", null, [posts]);
    mock.expect("call", null, [posts]);
    mock.call(author.posts);
    const deleted = Post.deleteAll();
    mock.call(author.posts);
    await deleted;
    await mock.awaitComparisons();
  });

  it("shows a record of an association as it was at the call", async () => {
    const author = (await Author.first())!;
    const posts = author.posts;
    const rows = await Post.where({ author_id: author.id });
    const record = await Post.find(rows[0].id);
    posts.target.push(record);
    const built = posts.build({ title: "Built", body: "Built" });
    const shown = [...rows, built].map((post) => post.inspect()).join(", ");
    await expect(
      assertCalledWith(object, "foo", [[]], {}, async () => {
        object.foo(posts);
        record.title = "changed";
        built.title = "changed";
      }),
    ).rejects.toThrow(`[${shown}]`);
    expect((await posts.records())[0]).toBe(record);
    expect(record.title).toBe("changed");
  });

  it("shows a relation that the comparison never reached as it was at the call", async () => {
    const [first, second] = [await Post.find(1), await Post.find(2)];
    const shown = `[[#<ActiveRecord::Relation [${first.inspect()}]>, 1, #<ActiveRecord::Relation [${second.inspect()}]>]]`;
    const unreached = Post.where({ id: 2 });
    await expect(
      assertCalledWith(object, "foo", [[[first], 2, []]], {}, async () => {
        object.foo([Post.where({ id: 1 }), 1, unreached]);
        await Post.deleteAll();
      }),
    ).rejects.toThrow(`called with unexpected arguments ${shown}`);
    expect(unreached.isLoaded).toBe(false);
  });

  it("shows the rows where a later argument is unequal at once", async () => {
    const post = await Post.find(1);
    const called = `[#<ActiveRecord::Relation [${post.inspect()}]>, 1]`;
    await expect(
      assertCalledWith(object, "foo", [[post], 2], {}, async () => {
        object.foo(Post.where({ id: 1 }), 1);
      }),
    ).rejects.toThrow(`called with unexpected arguments ${called}`);

    const keywords = `{"posts"=>#<ActiveRecord::Relation [${post.inspect()}]>, "id"=>1}`;
    await expect(
      assertCalledWith(object, "foo", [], { posts: [post], id: 2 }, async () => {
        object.foo({ posts: Post.where({ id: 1 }), id: 1 });
      }),
    ).rejects.toThrow(`vs ${keywords}`);
  });

  it("compares a relation whose subquery has to run first", async () => {
    const author = (await Author.first())!;
    const limited = Author.includes("posts").references("posts").order("authors.id").limit(1);
    await assertCalledWith(object, "foo", [[author]], {}, async () => {
      object.foo(Author.where({ id: limited }));
      await Author.deleteAll();
    });
  });

  it("compares a relation that the block loads or changes while it waits", async () => {
    const expected = [[await Post.find(1)], [await Post.find(2)]];
    const call = (use: (relation: ReturnType<typeof Post.where>) => unknown) =>
      assertCalledWith(object, "foo", [expected], {}, async () => {
        const relation = Post.where({ id: 2 });
        object.foo([Post.where({ id: 1 }), relation]);
        await use(relation);
      });

    await call((relation) => relation.records());
    await call((relation) => void relation.whereBang({ id: 1 }));
  });

  it("compares an association that the block is already loading", async () => {
    const author = (await Author.first())!;
    const posts = await Post.where({ author_id: author.id });
    await assertCalledWith(object, "foo", [posts], {}, async () => {
      const loading = author.posts.load();
      object.foo(author.posts);
      await loading;
    });
  });

  it("compares an association whose scope preloads with the rows as they were", async () => {
    const author = (await Author.first())!;
    const posts = await Post.where({ author_id: author.id }).order("id");
    const called = await Author.find(author.id);
    await assertCalledWith(object, "foo", [posts], {}, async () => {
      object.foo(called.postsWithComments);
      await Post.deleteAll();
    });
  });

  it("compares the built records of an association after its rows", async () => {
    const author = (await Author.first())!;
    const posts = await Post.where({ author_id: author.id });
    const built = author.posts.build({ title: "Built", body: "Built" });
    await assertCalledWith(object, "foo", [[...posts, built]], {}, async () => {
      object.foo(author.posts);
      await Post.deleteAll();
    });
  });

  it("compares an association that disables joins with the rows as they were", async () => {
    const author = (await Author.first())!;
    const noJoinsComments = (author: Author) =>
      (author as Author & { noJoinsComments: Author["posts"] }).noJoinsComments;
    const expected = await noJoinsComments(author);
    const called = await Author.find(author.id);
    expect(expected.length).toBeGreaterThan(0);
    await assertCalledWith(object, "foo", [[...expected]], {}, async () => {
      object.foo(noJoinsComments(called));
      await Comment.deleteAll();
    });
  });

  it("raises the strict loading violation of an association", async () => {
    const author = (await Author.first())!;
    author.strictLoadingBang();
    await expect(
      assertCalledWith(object, "foo", [[]], {}, async () => void object.foo(author.posts)),
    ).rejects.toThrow("strict_loading");
  });

  it("compares a relation inside a transaction that deletes the rows", async () => {
    const author = [(await Author.first())!];
    await Author.transaction(async () => {
      await assertCalledWith(object, "foo", [[author]], {}, async () => {
        object.foo([Author.where({ id: author[0].id }).includes("posts")]);
        await Author.deleteAll();
      });
    });
  });

  describe("relations of two databases", () => {
    fixtures(["courses", "entrants", "colleges"]);

    class CollegeWithEntrants extends College {
      static {
        this.tableName = "colleges";
        this.hasMany("courses", { foreignKey: "college_id" });
        this.hasMany(
          "otherEntrants",
          function () {
            return this.excluding(Entrant.where({ id: 3 }));
          },
          { through: "courses", source: "entrants", disableJoins: true },
        );
        this.hasMany("entrants", { through: "courses", disableJoins: true });
        this.hasMany("entrantCourses", {
          through: "entrants",
          source: "course",
          disableJoins: true,
        });
      }
    }
    class CourseWithEntrants extends Course {
      static {
        this.tableName = "courses";
        this.hasMany(
          "entrantsWithCourse",
          function () {
            return this.includes("course");
          },
          { className: "Entrant", foreignKey: "course_id" },
        );
      }
    }
    type Held = Record<string, Author["posts"]>;

    const posts = () => Post.where({ id: 1 });
    const courses = () => Course.where({ id: 1 });

    const whileHeld = async (block: (release: () => void) => Promise<void>) =>
      Course.connectionPool().withConnection(async (c) => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => (release = resolve));
        await new Promise<void>((resolve, reject) => {
          const held = c.lock.synchronize(async () => {
            resolve();
            await released;
          });
          Promise.resolve(held).catch(reject);
        });
        await block(release);
      });

    it("compares each with the rows as they were at the call", async () => {
      const held = [[await Post.find(1)], [await Course.find(1)]];
      await assertCalledWith(object, "foo", [held], {}, async () => {
        object.foo([posts(), courses()]);
        await Course.deleteAll();
        await Post.deleteAll();
      });
    });

    it("compares an association that disables joins across them", async () => {
      await Course.where({ id: 1 }).updateAll({ college_id: 1 });
      const college = async () =>
        (await CollegeWithEntrants.find(1)) as unknown as Held & CollegeWithEntrants;
      for (const name of ["entrants", "entrantCourses"]) {
        const expected = [...(await (await college())[name].records())];
        expect(expected.length).toBeGreaterThan(0);
        for (const klasses of [
          [Entrant, Course],
          [Course, Entrant],
        ]) {
          await Course.transaction(
            async () => {
              await Entrant.transaction(
                async () => {
                  const called = await college();
                  await assertCalledWith(object, "foo", [expected], {}, async () => {
                    object.foo(called[name]);
                    for (const klass of klasses) await klass.deleteAll();
                  });
                  await assertEqual(expected, await called[name].records());
                  throw new Rollback();
                },
                { requiresNew: true },
              );
              throw new Rollback();
            },
            { requiresNew: true },
          );
          expect([await Entrant.count(), await Course.count()]).toEqual([3, 2]);
        }
      }
    });

    it("instantiates only the records of the association", async () => {
      await Course.where({ id: 1 }).updateAll({ college_id: 1 });
      const found: unknown[] = [];
      class FoundEntrant extends Entrant {
        static {
          this.tableName = "entrants";
          this.afterFind((record: Entrant) => void found.push(record.id));
        }
      }
      const reflection = CollegeWithEntrants._reflectOnAssociation("entrants")!;
      const klass = Object.getOwnPropertyDescriptor(reflection, "klass");
      Object.defineProperty(reflection, "klass", { configurable: true, value: FoundEntrant });
      try {
        const called = (await CollegeWithEntrants.find(1)) as unknown as Held;
        const entrants = await FoundEntrant.where({ course_id: 1 }).order("id");
        found.length = 0;
        await assertCalledWith(object, "foo", [[...entrants]], {}, async () => {
          object.foo(called.entrants);
        });
      } finally {
        if (klass) Object.defineProperty(reflection, "klass", klass);
        else Reflect.deleteProperty(reflection, "klass");
      }
      expect(found).toEqual([1, 2]);
    });

    it("loads an association across them while the block holds the other", async () => {
      await Course.where({ id: 1 }).updateAll({ college_id: 1 });
      const called = (await CollegeWithEntrants.find(1)) as unknown as Held;
      const expected = [await Entrant.find(1), await Entrant.find(2)];
      await assertCalledWith(object, "foo", [expected], {}, async () => {
        object.foo(called.entrants);
        await Course.transaction(async () => {
          await Course.find(1);
          await Entrant.transaction(async () => {
            await assertEqual(expected, await called.entrants.records());
          });
        });
      });
    });

    it("preloads from the other database for a block that holds it", async () => {
      const entrants = [await Entrant.find(1), await Entrant.find(2)];
      const course = (await CourseWithEntrants.find(1)) as unknown as Held;
      const relation = Entrant.where({ course_id: 1 }).includes("course");
      for (const argument of [relation, course.entrantsWithCourse]) {
        await assertCalledWith(object, "foo", [entrants], {}, async () => {
          object.foo(argument);
          await Entrant.count();
          await Course.transaction(async () => {
            const records = (await argument.records()) as unknown as Entrant[];
            expect(records).toHaveLength(2);
            for (const record of records) {
              expect(record.association("course").isLoaded()).toBe(true);
            }
          });
        });
        expect(argument.isLoaded).toBe(true);
      }
    });

    it("loads the preloads from the other database where the block reads nothing", async () => {
      const entrants = [await Entrant.find(1), await Entrant.find(2)];
      const course = (await CourseWithEntrants.find(1)) as unknown as Held;
      const relation = Entrant.where({ course_id: 1 }).includes("course");
      for (const argument of [relation, course.entrantsWithCourse]) {
        await assertCalledWith(object, "foo", [entrants], {}, async () => {
          object.foo(argument);
        });
        expect(argument.isLoaded).toBe(true);
        const [record] = (await argument.records()) as unknown as Entrant[];
        expect(record.association("course").isLoaded()).toBe(true);
      }
    });

    describe("a block that changes an association while its load waits", () => {
      const associations: [string, string, () => Promise<unknown>][] = [
        [
          "preloads from the other database",
          "entrantsWithCourse",
          async () => CourseWithEntrants.find(1),
        ],
        [
          "disables joins across the databases",
          "entrants",
          async () => {
            await Course.where({ id: 1 }).updateAll({ college_id: 1 });
            return CollegeWithEntrants.find(1);
          },
        ],
      ];
      const held = (owner: unknown, name: string) => (owner as Held)[name];
      const ids = async (association: Author["posts"]) =>
        (await association.records()).map((record) => record.id);
      const compares = async (
        association: Author["posts"],
        expected: unknown[],
        block: () => unknown,
      ) =>
        assertCalledWith(object, "foo", [expected], {}, async () => {
          object.foo(association);
          await block();
        });

      for (const [name, associationName, find] of associations) {
        it(`keeps an update of a record in the target: ${name}`, async () => {
          const association = held(await find(), associationName);
          const record = (await Entrant.find(1)) as unknown as Post & Entrant;
          association.target.push(record);
          const expected = [await Entrant.find(1), await Entrant.find(2)];
          await compares(association, expected, () => record.update({ name: "changed" }));
          expect((await association.records())[0]).toBe(record);
          expect(record.name).toBe("changed");
          expect(record.isChanged).toBe(false);
        });

        it(`keeps a record that the block destroys by itself: ${name}`, async () => {
          const association = held(await find(), associationName);
          const record = (await Entrant.find(1)) as unknown as Post;
          association.target.push(record);
          const expected = [await Entrant.find(1), await Entrant.find(2)];
          await compares(association, expected, () => record.destroy());
          expect(await ids(association)).toEqual([1, 2]);
          expect((await association.records())[0]).toBe(record);
        });
      }

      describe("while the other database is held", () => {
        it("shows a record of the target as it was at the call", async () => {
          const association = held(await associations[1][2](), "entrants");
          const record = (await Entrant.find(1)) as unknown as Post & Entrant;
          association.target.push(record);
          const built = new Entrant({ name: "Built" });
          association.target.push(built as unknown as Post);
          const other = await Entrant.find(2);
          const shown = [record, other, built].map((entrant) => entrant.inspect()).join(", ");
          await whileHeld((release) =>
            expect(
              compares(association, [], async () => {
                await record.update({ name: "changed" });
                built.name = "changed";
                release();
              }),
            ).rejects.toThrow(`[${shown}]`),
          );
          expect(record.name).toBe("changed");
        });

        it("keeps a change made before the call that the block saves", async () => {
          const association = held(await associations[1][2](), "entrants");
          const record = (await Entrant.find(1)) as unknown as Post & Entrant;
          association.target.push(record);
          const expected = [await Entrant.find(1), await Entrant.find(2)];
          record.name = "changed";
          await whileHeld((release) =>
            compares(association, expected, async () => {
              await record.save();
              release();
            }),
          );
          expect((await association.records())[0]).toBe(record);
          expect(record.name).toBe("changed");
          expect(record.isChanged).toBe(false);
        });
      });

      it("shows a loaded association as it was at the call", async () => {
        const course = (await CourseWithEntrants.find(1)) as unknown as Held;
        const association = course.entrantsWithCourse;
        const [record] = (await association.records()) as unknown as Entrant[];
        const shown = record.inspect();
        await expect(compares(association, [], () => (record.name = "changed"))).rejects.toThrow(
          shown,
        );
      });

      it("adds a record of a row that the association already holds", async () => {
        const course = (await CourseWithEntrants.find(1)) as unknown as Held;
        const association = course.entrantsWithCourse;
        const expected = [await Entrant.find(1), await Entrant.find(2)];
        const record = (await Entrant.find(1)) as unknown as Post & Entrant;
        await compares(association, expected, async () => {
          await association.concat(record);
          await record.update({ name: "changed" });
        });
        expect(await ids(association)).toEqual([1, 2, 1]);
        expect((await association.records())[2]).toBe(record);
        expect(record.name).toBe("changed");
      });

      it("holds a record that the block adds once where its query runs late", async () => {
        class GroupedEntrant extends Entrant {
          static {
            this.tableName = "entrants";
            this.defaultScope(function () {
              return this.group("id").order("id");
            });
          }
        }
        class CollegeWithGrouped extends College {
          static {
            this.tableName = "colleges";
            this.hasMany("courses", { foreignKey: "college_id" });
            this.hasMany("entrants", { through: "courses", disableJoins: true });
          }
        }
        const reflection = CollegeWithGrouped._reflectOnAssociation("entrants")!;
        Object.defineProperty(reflection, "klass", { value: GroupedEntrant });
        await Course.where({ id: 1 }).updateAll({ college_id: 1 });
        const college = (await CollegeWithGrouped.find(1)) as unknown as Held;
        const association = college.entrants;
        const expected = [await GroupedEntrant.find(1), await GroupedEntrant.find(2)];
        const record = (await GroupedEntrant.find(1)) as unknown as Post;
        await whileHeld((release) =>
          compares(association, expected, () => {
            association.target.push(record);
            release();
          }),
        );
        expect([...(await ids(association))].sort()).toEqual([1, 2]);
        expect(await association.records()).toContain(record);
      });

      it("leaves out a record that the block destroys through the association", async () => {
        for (const inTarget of [false, true]) {
          await Entrant.transaction(async () => {
            const course = (await CourseWithEntrants.find(1)) as unknown as Held;
            const association = course.entrantsWithCourse;
            const record = (await Entrant.find(1)) as unknown as Post;
            if (inTarget) association.target.push(record);
            const expected = [await Entrant.find(1), await Entrant.find(2)];
            await compares(association, expected, () => association.destroy(record));
            expect(await ids(association)).toEqual([2]);
            throw new Rollback();
          });
        }
      });
    });

    it("compares an association whose target holds a record with a readonly attribute", async () => {
      const previousValue = raiseOnAssignToAttrReadonly();
      setRaiseOnAssignToAttrReadonly(true);
      try {
        class ReadonlyEntrant extends Entrant {
          static {
            this.tableName = "entrants";
            this.attrReadonly("name");
          }
        }
        class CourseWithReadonly extends Course {
          static {
            this.tableName = "courses";
            this.hasMany("entrants", { anonymousClass: ReadonlyEntrant, foreignKey: "course_id" });
          }
        }
        const course = await CourseWithReadonly.find(1);
        const association = (course as unknown as Record<string, Author["posts"]>).entrants;
        const rows = await ReadonlyEntrant.where({ course_id: 1 }).order("id");
        const record = (await ReadonlyEntrant.find(rows[0].id)) as unknown as Post;
        association.target.push(record);
        await assertCalledWith(object, "foo", [[...rows]], {}, async () => {
          object.foo(association);
          await Entrant.where({ id: record.id }).updateAll({ name: "changed" });
          await record.reload();
        });
        expect((await association.records())[0]).toBe(record);
      } finally {
        setRaiseOnAssignToAttrReadonly(previousValue);
      }
    });

    it("shows an unsaved change to a readonly attribute", async () => {
      const previousValue = raiseOnAssignToAttrReadonly();
      setRaiseOnAssignToAttrReadonly(false);
      try {
        class DirtyEntrant extends Entrant {
          static {
            this.tableName = "entrants";
            this.attrReadonly("name");
          }
        }
        class CourseWithDirty extends Course {
          static {
            this.tableName = "courses";
            this.hasMany("entrants", { anonymousClass: DirtyEntrant, foreignKey: "course_id" });
          }
        }
        const association = ((await CourseWithDirty.find(1)) as unknown as Held).entrants;
        const record = await DirtyEntrant.find(1);
        association.target.push(record as unknown as Post);
        record.name = "dirty";
        const shown = record.inspect();
        expect(shown).toContain("dirty");
        await expect(
          assertCalledWith(object, "foo", [[]], {}, async () => {
            object.foo(association);
            record.name = "later";
          }),
        ).rejects.toThrow(shown);
        expect(record.name).toBe("later");
      } finally {
        setRaiseOnAssignToAttrReadonly(previousValue);
      }
    });

    it("drops the rows of the call where the block resets before it preloads", async () => {
      const entrants = [await Entrant.find(1), await Entrant.find(2)];
      const course = (await CourseWithEntrants.find(1)) as unknown as Held;
      const relation = Entrant.where({ course_id: 1 }).includes("course");
      for (const argument of [relation, course.entrantsWithCourse]) {
        await assertCalledWith(object, "foo", [entrants], {}, async () => {
          object.foo(argument);
          reset(argument);
          expect(argument.isLoaded).toBe(false);
        });
        expect(argument.isLoaded).toBe(false);
        expect(Object.hasOwn(argument, "reset")).toBe(false);
      }
    });

    it("compares arguments that hold them in opposite orders", async () => {
      const post = [await Post.find(1)];
      const course = [await Course.find(1)];
      const expected = [
        [post, course],
        [course, post],
      ];
      await assertCalledWith(object, "foo", expected, {}, async () => {
        object.foo([posts(), courses()], [courses(), posts()]);
        await Course.deleteAll();
      });
    });

    it("compares a relation that preloads from the other database", async () => {
      const entrant = [await Entrant.find(1)];
      const course = [await Course.find(1)];
      const entrants = () => Entrant.where({ id: 1 }).includes("course");

      await assertCalledWith(object, "foo", [[entrant, course]], {}, async () => {
        object.foo([entrants(), courses()]);
        await Course.deleteAll();
      });
    });

    it("compares arguments that preload from each other's database", async () => {
      const entrant = [await Entrant.find(1)];
      const course = [await Course.find(1)];
      await assertCalledWith(object, "foo", [entrant, course], {}, async () => {
        object.foo(
          Entrant.where({ id: 1 }).includes("course"),
          Course.where({ id: 1 }).includes("entrants"),
        );
        await Course.deleteAll();
      });
    });

    it("holds the preloads from the other database as they were at the call", async () => {
      const entrant = [await Entrant.find(1)];
      await Course.where({ id: 1 }).updateAll({ college_id: 1 });
      const relation = Entrant.where({ id: 1 }).includes({ course: "college" });
      await assertCalledWith(object, "foo", [[courses(), entrant]], {}, async () => {
        object.foo([[await Course.find(1)], relation]);
        await College.deleteAll();
        await Course.deleteAll();
        await Entrant.deleteAll();
      });
      const course = (await relation.records())[0].association("course").target as Course;
      expect(course.id).toBe(1);
      expect((course.association("college").target as College).id).toBe(1);
    });

    it("preloads for a block that held the other database before the call", async () => {
      const entrant = [await Entrant.find(1)];
      await assertCalledWith(object, "foo", [entrant], {}, async () => {
        let called = () => {};
        const call = new Promise<void>((resolve) => (called = resolve));
        const relation = Entrant.where({ id: 1 }).includes("course");
        const transaction = Course.transaction(async () => {
          await call;
          const [record] = await relation.records();
          expect(record.association("course").isLoaded()).toBe(true);
        });
        await new Promise((resolve) => setTimeout(resolve, 10));
        object.foo(relation);
        called();
        await transaction;
      });
    });

    it("raises the error of a preload from the other database that is unequal too", async () => {
      class FailingEntrant extends Entrant {
        static {
          this.tableName = "entrants";
          this.belongsTo(
            "failing",
            function () {
              throw new Error("raised by the scope");
            },
            { className: "Course", foreignKey: "course_id" },
          );
        }
      }
      await whileHeld(async (release) => {
        await expect(
          assertCalledWith(object, "foo", [[]], {}, async () => {
            object.foo(FailingEntrant.where({ id: 1 }).includes("course", "failing"));
            release();
          }),
        ).rejects.toThrow("raised by the scope");
      });
    });

    describe("a chained association that disables joins across them", () => {
      type Chained = (association: Author["posts"]) => unknown;
      const college = async () => {
        await Course.where({ id: 1 }).updateAll({ college_id: 1 });
        return (await CollegeWithEntrants.find(1)) as unknown as Held;
      };
      const chains: [string, Chained, number[]][] = [
        ["limit", (entrants) => entrants.order("id").limit(1), [1]],
        ["offset", (entrants) => entrants.order("id").limit(1).offset(1), [2]],
        ["excluding", (entrants) => entrants.excluding(Entrant.where({ id: 2 })), [1]],
      ];
      const queried: typeof chains = [
        ["group", (entrants) => entrants.group("id").order("id"), [1, 2]],
        ["select", (entrants) => entrants.select("id", "name").order("id"), [1, 2]],
      ];
      const found = async (ids: number[]) => Promise.all(ids.map(async (id) => Entrant.find(id)));

      for (const [name, chain, ids] of [...chains, ...queried]) {
        it(`compares the rows of the call: ${name}`, async () => {
          const expected = await found(ids);
          const { entrants } = await college();
          await assertCalledWith(object, "foo", [[courses(), expected]], {}, async () => {
            object.foo([[await Course.find(1)], chain(entrants)]);
            await Entrant.where({ id: 1 }).deleteAll();
            await Course.deleteAll();
          });
        });
      }

      for (const [name, chain, ids] of chains) {
        it(`compares the rows of the call while the other database is held: ${name}`, async () => {
          const expected = await found(ids);
          const { entrants } = await college();
          await whileHeld((release) =>
            assertCalledWith(object, "foo", [expected], {}, async () => {
              object.foo(chain(entrants));
              await Entrant.where({ id: 1 }).deleteAll();
              release();
            }),
          );
        });
      }

      it("compares the rows of the call: excluding in the scope", async () => {
        const expected = await found([1, 2]);
        const { otherEntrants } = await college();
        await whileHeld((release) =>
          assertCalledWith(object, "foo", [expected], {}, async () => {
            object.foo(otherEntrants.order("id"));
            await Entrant.deleteAll();
            release();
          }),
        );
      });

      it("compares the rows of the call: an eager load", async () => {
        const { entrantCourses } = await college();
        const expected = [await Course.find(1)];
        await assertCalledWith(object, "foo", [expected], {}, async () => {
          object.foo(entrantCourses.eagerLoad("college"));
          await Course.deleteAll();
          await Entrant.deleteAll();
        });
      });

      it("matches string keys as the database does", async () => {
        class CollegeWithNamesakes extends College {
          static {
            this.tableName = "colleges";
            this.hasMany("courses", { className: "CourseWithNamesakes", foreignKey: "college_id" });
            this.hasMany("namesakes", { through: "courses", disableJoins: true });
          }
        }
        class CourseWithNamesakes extends Course {
          static {
            this.tableName = "courses";
            this.hasMany("namesakes", {
              className: "Entrant",
              foreignKey: "name",
              primaryKey: "name",
            });
          }
        }
        const courses = CollegeWithNamesakes._reflectOnAssociation("courses")!;
        Object.defineProperty(courses, "klass", { value: CourseWithNamesakes });
        await Course.where({ id: 1 }).updateAll({ college_id: 1, name: "RUBY GURU" });
        const college = async () => (await CollegeWithNamesakes.find(1)) as unknown as Held;
        const ids = (await (await college()).namesakes.records()).map((record) => record.id);
        expect(ids).toEqual(currentAdapter("Mysql2Adapter") ? [2] : []);
        const expected = await found(ids as number[]);
        const called = await college();
        await assertCalledWith(object, "foo", [expected], {}, async () => {
          object.foo(called.namesakes);
          await Entrant.deleteAll();
        });
        for (const entrant of expected) await Entrant.create({ ...entrant.attributes });
        const late = await college();
        await whileHeld((release) =>
          assertCalledWith(object, "foo", [expected], {}, async () => {
            object.foo(late.namesakes);
            release();
          }),
        );
      });
    });

    it("compares while the block holds the database a preload waits for", async () => {
      const entrant = [await Entrant.find(1)];
      await assertCalledWith(object, "foo", [entrant], {}, async () => {
        object.foo(Entrant.where({ id: 1 }).includes("course"));
        await Course.transaction(async () => {
          await Course.find(1);
          await Entrant.find(1);
        });
      });
    });

    it("compares a relation the block is already loading", async () => {
      const entrant = [await Entrant.find(1)];
      await assertCalledWith(object, "foo", [entrant], {}, async () => {
        const relation = Entrant.where({ id: 1 }).includes("course");
        const loading = relation.load();
        object.foo(relation);
        await Course.transaction(async () => {
          await Course.find(1);
          await Entrant.find(1);
        });
        await loading;
      });
    });

    it("compares a nested call inside a transaction the outer call waits for", async () => {
      const other = { bar: (..._args: unknown[]): unknown => "original" };
      const first = [await Post.find(1)];
      const second = [await Post.find(2)];
      await assertCalledWith(object, "foo", [first], {}, async () => {
        let called = () => {};
        const outer = new Promise<void>((resolve) => (called = resolve));
        const transaction = Post.transaction(async () => {
          await outer;
          await assertCalledWith(other, "bar", [second], {}, async () => {
            other.bar(Post.where({ id: 2 }));
          });
        });
        await new Promise((resolve) => setTimeout(resolve, 10));
        object.foo(Post.where({ id: 1 }));
        called();
        await transaction;
      });
    });

    it("reads a second call while the first still holds its databases", async () => {
      const mock = new Mock();
      const entrant = [await Entrant.find(1)];
      const college = await CollegeWithEntrants.find(1);
      await Course.where({ id: 1 }).updateAll({ college_id: 1 });
      const ids = (await college.association("entrants").scope().records()).map(
        (record: Entrant) => record.id,
      );
      expect(ids).not.toEqual([]);
      const relations = [1, 2, 3].map(() => Entrant.where({ id: 1 }).includes("course"));
      for (const relation of relations) {
        mock.expect("call", null, [entrant]);
        mock.call(relation);
        await Promise.resolve();
      }
      const selected = (college as unknown as Held).entrants.select("id", "course_id").order("id");
      mock.expect("call", null, [await Entrant.where({ id: ids }).order("id")]);
      mock.call(selected);
      await Course.deleteAll();
      await mock.awaitComparisons();
      for (const relation of relations) {
        const [record] = await relation.records();
        expect((record.association("course").target as Course).id).toBe(1);
      }
    });

    it("queues a second call behind another flow that waits for the first", async () => {
      const mock = new Mock();
      const entrant = [await Entrant.find(1)];
      const entrants = () => Entrant.where({ id: 1 }).includes("course");
      mock.expect("call", null, [entrant]);
      mock.call(entrants());
      const other = Course.transaction(async () => {
        await Entrant.where({ id: 1 }).records();
        await Course.where({ id: 1 }).updateAll({ name: "renamed" });
      });
      await Promise.resolve();
      mock.expect("call", null, [entrant]);
      mock.call(entrants());
      await other;
      await mock.awaitComparisons();
      expect(mock.verify()).toBe(true);
    });

    it("compares a second call while the first still preloads", async () => {
      const mock = new Mock();
      mock.expect("call", null, [[await Entrant.find(1)]]);
      mock.expect("call", null, [[await Course.find(1)]]);
      mock.expect("call", null, [[await Entrant.find(2)]]);
      mock.call(Entrant.where({ id: 1 }).includes("course"));
      mock.call(Course.where({ id: 1 }).includes("entrants"));
      mock.call(Entrant.where({ id: 2 }));
      await Entrant.deleteAll();
      await mock.awaitComparisons();
      expect(mock.verify()).toBe(true);
    });
  });

  describe("a pool with no connection to spare", () => {
    fixtures(["courses"], { useTransactionalTests: false });

    it("leaves the relation to check out its own connection", async () => {
      const course = [await Course.find(1)];
      const pool = Course.connectionPool() as ConnectionPool & { maxConnections: number | null };
      await pool.releaseConnection();
      const busy = await pool.checkout();
      const { maxConnections } = pool;
      pool.maxConnections = pool.connections.length;
      try {
        await assertCalledWith(object, "foo", [course], {}, async () => {
          object.foo(Course.where({ id: 1 }));
          pool.checkin(busy);
        });
      } finally {
        pool.maxConnections = maxConnections;
      }
    });
  });

  it("answers at once for two relations while a query holds the connection", async () => {
    const loading = Post.where({ id: 1 }).loadAsync();
    assertCalledWith(object, "foo", [Post.all()], {}, () => void object.foo(Post.all()));
    await loading.load();

    const expected = [[await Post.find(1)], Post.all()];
    let returned = false;
    await expect(
      assertCalledWith(object, "foo", expected, {}, async () => {
        object.foo(Post.where({ id: 1 }), Post.limit(1));
        returned = true;
      }),
    ).rejects.toThrow(MockExpectationError);
    expect(returned).toBe(false);
  });

  it("compares a container as it was when the method was called", async () => {
    const post = (await Post.first())!;
    await assertCalledWith(object, "foo", [[Post.where({ id: post.id }), 1]], {}, async () => {
      const posts = [post];
      const called = [posts, 1];
      object.foo(called);
      posts.length = 0;
      called.length = 0;
    });
  });

  it("compares and shows an Array as it was when the method was called", async () => {
    const post = (await Post.first())!;
    const relation = () => Post.where({ id: post.id });

    await expect(
      assertCalledWith(object, "foo", [relation()], {}, async () => {
        const called: unknown[] = [];
        object.foo(called);
        called.push(post);
      }),
    ).rejects.toThrow("called with unexpected arguments [[]]");
    await assertCalledWith(object, "foo", [relation()], {}, async () => {
      const called = [post];
      object.foo(called);
      called.length = 0;
    });
  });

  it("calls an async matcher once", async () => {
    let calls = 0;
    const matcher = async (value: unknown) => {
      calls += 1;
      return value === 1;
    };
    await assertCalledWith(object, "foo", [matcher], {}, async () => {
      object.foo(1);
    });
    expect(calls).toBe(1);
    await expect(
      assertCalledWith(object, "foo", [matcher], {}, async () => {
        object.foo(2);
      }),
    ).rejects.toThrow("called with unexpected arguments [2]");
  });

  it("awaits the comparison of a keyword", async () => {
    const post = (await Post.first())!;
    const posts = Post.where({ id: post.id });

    await assertCalledWith(object, "foo", [], { posts }, async () => {
      object.foo({ posts: [post] });
    });
    await expect(
      assertCalledWith(object, "foo", [], { posts }, async () => {
        object.foo({ posts: [] });
      }),
    ).rejects.toThrow(
      `called with unexpected keyword arguments {"posts"=>#<ActiveRecord::Relation [${post.inspect()}]>} vs {"posts"=>[]}`,
    );
  });

  it("raises where a synchronous block leaves no promise to await", async () => {
    const posts = Post.all();
    for (const failing of [
      () => assertCalledWith(object, "foo", [posts], {}, () => void object.foo([])),
      () => assertCalledWith(object, "foo", [], { posts }, () => void object.foo({ posts: [] })),
    ]) {
      const error = await assertRaises([TypeError], {}, failing);
      await (error.cause as Thread).value();
    }
    assertCalledWith(object, "foo", [posts], {}, () => void object.foo(Post.all()));
  });

  it("starts no query for the message of a relation that was never passed", async () => {
    const sql = await self().captureSql({}, async () => {
      expect(() => assertCalledWith(object, "foo", [Post.all()], {}, () => {})).toThrow(
        /^Expected call\(#<Post::ActiveRecord_Relation:0x\w+>\) => false/,
      );
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(sql).toEqual([]);
  });
});
