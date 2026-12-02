import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { Notifications, type NotificationEvent } from "@blazetrails/activesupport";
import { asyncQueryExecutor, setAsyncQueryExecutor } from "../../../lib/active-record.js";
import { Rollback } from "../../../lib/errors.js";
import { Post } from "../../models/post.js";
import "../../models/comment.js";
import { fixtures } from "../../support/use-fixtures.js";
import { inMemoryDb } from "../../support/adapter-helper.js";
import { FutureResult } from "../../../lib/future-result.js";

describe("load_async on the null executor (trails-only)", () => {
  fixtures(["posts"]);

  let oldConfig: ReturnType<typeof asyncQueryExecutor>;

  beforeEach(() => {
    oldConfig = asyncQueryExecutor();
    setAsyncQueryExecutor(null);
  });

  afterEach(() => {
    setAsyncQueryExecutor(oldConfig);
  });

  it("loads when the caller already holds the connection's lock", async () => {
    const connection = await Post.leaseConnection();
    const posts = await connection.lock.synchronize(() => Post.where({ author_id: 1 }).loadAsync());

    expect(posts.length).toBeGreaterThan(0);
  });

  it("holds the lock ahead of a statement issued after it returns", async () => {
    const connection = await Post.leaseConnection();
    const names: unknown[] = [];
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      names.push(event.payload.name);
    });
    try {
      const posts = Post.where({ author_id: 1 }).loadAsync();
      await connection.selectValue("SELECT 1", "Later");
      await posts;
    } finally {
      Notifications.unsubscribe(subscriber);
    }

    expect(names).toEqual(["Post Load", "Later"]);
  });

  const heldLock = async (connection: Awaited<ReturnType<typeof Post.leaseConnection>>) => {
    let release!: () => void;
    const held = connection.lock.synchronize(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    return async () => {
      release();
      await held;
    };
  };

  it("loads a relation scheduled while the connection's lock is held", async () => {
    const connection = await Post.leaseConnection();
    const expected = (await Post.where({ author_id: 2 }).order({ id: "asc" })).map((p) => p.id);
    expect(expected.length).toBe(3);

    const release = await heldLock(connection);
    const posts = Post.where({ author_id: 2 }).order({ id: "asc" }).loadAsync();
    await release();

    expect((await posts).map((p) => p.id)).toEqual(expected);
  });

  it("issues one statement when a reader arrives before the scheduled load runs", async () => {
    const connection = await Post.leaseConnection();
    const names: unknown[] = [];
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      names.push(event.payload.name);
    });
    try {
      const release = await heldLock(connection);
      const posts = Post.where({ author_id: 2 }).loadAsync();
      const reader = posts.records();
      await release();

      expect((await reader).length).toBe(3);
      await connection.lock.synchronize(() => undefined);
    } finally {
      Notifications.unsubscribe(subscriber);
    }

    expect(names).toEqual(["Post Load"]);
  });

  it("leaves a relation unloaded and raises on the reader when its load rejects", async () => {
    const connection = await Post.leaseConnection();
    const posts = Post.where("no_such_column = 1").loadAsync();

    await expect(posts.records()).rejects.toThrow(/no_such_column/);
    await connection.lock.synchronize(() => undefined);
    await Promise.resolve();

    expect(posts.isLoaded).toBe(false);
  });
});

for (const executor of ["configured", "null"] as const) {
  describe(`load_async on several relations, ${executor} executor (trails-only)`, () => {
    fixtures(["posts"]);

    let oldConfig: ReturnType<typeof asyncQueryExecutor>;

    beforeEach(() => {
      oldConfig = asyncQueryExecutor();
      if (executor === "null") setAsyncQueryExecutor(null);
    });

    afterEach(() => {
      setAsyncQueryExecutor(oldConfig);
    });

    const posts = (authorId: number) => Post.where({ author_id: authorId }).order({ id: "asc" });
    const ids = async (authorId: number) => (await posts(authorId)).map((post) => post.id);

    it("three scheduled relations all carry their rows", async () => {
      const expected = [await ids(1), await ids(2), await ids(3)];
      expect(expected.map((rows) => rows.length)).toEqual([5, 3, 2]);

      const scheduled = [posts(1).loadAsync(), posts(2).loadAsync(), posts(3).loadAsync()];
      const loaded: unknown[][] = [];
      for (const relation of scheduled) {
        loaded.push((await relation).map((post) => post.id));
      }

      expect(loaded).toEqual(expected);
    });

    it("three scheduled relations carry their rows when consumed in reverse order", async () => {
      const expected = [await ids(1), await ids(2), await ids(3)];

      const scheduled = [posts(1).loadAsync(), posts(2).loadAsync(), posts(3).loadAsync()];
      const loaded: unknown[][] = [];
      for (const index of [2, 1, 0]) {
        loaded[index] = (await scheduled[index]).map((post) => post.id);
      }

      expect(loaded).toEqual(expected);
    });

    it("a load_async after an earlier one was consumed still returns rows", async () => {
      const expected = [await ids(1), await ids(2), await ids(3)];

      const loaded: unknown[][] = [];
      for (const authorId of [1, 2, 3]) {
        loaded.push((await posts(authorId).loadAsync()).map((post) => post.id));
      }

      expect(loaded).toEqual(expected);
    });
  });
}

describe("load_async prerequisites (trails-only)", () => {
  fixtures(["posts", "comments"]);

  const postLoads = async (block: () => Promise<void>) => {
    const loads: unknown[] = [];
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Load") loads.push(event.payload.sql);
    });
    try {
      await block();
    } finally {
      Notifications.unsubscribe(subscriber);
    }
    return loads;
  };

  const excludingPosts = async () => {
    const post = (await Post.where({ author_id: 2 }).order({ id: "asc" }).first())!;
    return () => Post.excluding(post, Post.where({ author_id: 1 })).order({ id: "asc" });
  };

  it("drains a deferred predicate before the query is scheduled", async () => {
    const posts = await excludingPosts();
    const expected = (await posts()).map((p) => p.id);
    expect(expected.length).toBe(5);

    const scheduled = posts().loadAsync();

    expect(scheduled.isLoaded).toBe(true);
    expect((await scheduled).map((p) => p.id)).toEqual(expected);
  });

  it("loads the schema before the query is scheduled", async () => {
    const posts = () => Post.eagerLoad("comments").where("posts.author_id = 1").order("posts.id");
    const expected = (await posts()).map((p) => [p.id, p.title]);
    expect(expected.length).toBe(5);

    await Post.resetColumnInformation();
    await Post.connectionPool().schemaCache.clearDataSourceCacheBang("posts");
    const scheduled = posts().loadAsync();

    expect(scheduled.isLoaded).toBe(true);
    expect((await scheduled).map((p) => [p.id, p.title])).toEqual(expected);
  });

  it("drains a deferred predicate for a relation scheduled inside a transaction", async () => {
    const posts = await excludingPosts();
    const expected = (await posts()).map((p) => p.id);

    await Post.transaction(async () => {
      const scheduled = posts().loadAsync();

      expect((await scheduled).map((p) => p.id)).toEqual(expected);
    });
  });

  it("a relation scheduled behind its prerequisites runs inside the transaction that scheduled it", async () => {
    const posts = await excludingPosts();
    let scheduled = null as ReturnType<typeof posts> | null;
    await Post.transaction(async () => {
      await Post.where({ author_id: 2 }).updateAll({ title: "In Transaction" });
      scheduled = posts().loadAsync();
      throw new Rollback();
    });

    const titles = (await scheduled!).filter((p) => p.author_id === 2).map((p) => p.title);
    expect(titles.length).toBe(2);
    expect([...new Set(titles)]).toEqual(["In Transaction"]);
  });

  it("raises a failed prerequisite on the reader", async () => {
    const post = (await Post.order({ id: "asc" }).first())!;
    const scheduled = Post.excluding(post, Post.where("no_such_column = 1")).loadAsync();

    await expect(scheduled.records()).rejects.toThrow(/no_such_column/);
  });

  it.skipIf(inMemoryDb())(
    "a relation scheduled behind its prerequisites is cancelled by reset",
    async () => {
      const posts = await excludingPosts();
      const loads = await postLoads(async () => {
        const scheduled = posts().loadAsync();
        const scheduling = (scheduled as unknown as { _futureResult?: unknown })._futureResult;
        expect(scheduled.reset().isScheduled).toBe(false);
        expect(scheduled.isLoaded).toBe(false);
        await scheduling;
        await (await Post.leaseConnection()).lock.synchronize(() => undefined);
      });

      expect(loads).toEqual([]);
    },
  );

  it.skipIf(inMemoryDb())(
    "reset cancels the future result its prerequisites handed over",
    async () => {
      const posts = await excludingPosts();
      const scheduled = posts().loadAsync();
      const held = scheduled as unknown as { _futureResult?: unknown };
      for (let i = 0; i < 100 && !(held._futureResult instanceof FutureResult); i++) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(held._futureResult).toBeInstanceOf(FutureResult);
      const future = held._futureResult as FutureResult;

      expect(scheduled.reset().isScheduled).toBe(false);
      expect(future.pending()).toBe(false);
    },
  );

  it("a relation scheduled behind its prerequisites loads again after reset", async () => {
    const posts = await excludingPosts();
    const expected = (await posts()).map((p) => p.id);

    const scheduled = posts().loadAsync().reset();

    expect((await scheduled).map((p) => p.id)).toEqual(expected);
  });
});
