import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  IsolatedExecutionState,
  Notifications,
  getEnv,
  type NotificationEvent,
} from "@blazetrails/activesupport";
import { asyncQueryExecutor, setAsyncQueryExecutor } from "../../../lib/active-record.js";
import { Rollback } from "../../../lib/errors.js";
import type { Relation } from "../../../lib/relation.js";
import { Post } from "../../models/post.js";
import { fixtures } from "../../support/use-fixtures.js";
import { inMemoryDb } from "../../support/adapter-helper.js";
import { WaitForTestHelper } from "../helper.js";
import { Base } from "../../../lib/base.js";
import { ARUnit2Model } from "../../models/arunit2-model.js";
import { OtherDog } from "../../models/other-dog.js";
import { assertQueriesCount } from "../../../lib/testing/query-assertions.js";
import "../../models/category.js";
import "../../models/comment.js";

type LogMethod = (...args: unknown[]) => Promise<unknown>;
type Status = { executed?: boolean; async?: unknown };

const { waitForAsyncQuery } = WaitForTestHelper;

describe("LoadAsyncTest", () => {
  fixtures(["posts", "comments", "categories", "categoriesPosts"]);

  it("scheduled?", async () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
    if (inMemoryDb()) {
      expect(deferredPosts.isScheduled).toBeFalsy();
    } else {
      expect(deferredPosts.isScheduled).toBeTruthy();
    }
    expect(deferredPosts.isLoaded).toBeTruthy();
    await deferredPosts;
    expect(deferredPosts.isScheduled).toBeFalsy();
  });
  it("null scheduled?", async () => {
    const deferredNullPosts = Post.none().loadAsync();
    if (inMemoryDb()) {
      expect(deferredNullPosts.isScheduled).toBeFalsy();
    } else {
      expect(deferredNullPosts.isScheduled).toBeTruthy();
    }
    expect(deferredNullPosts.isLoaded).toBeTruthy();
    await deferredNullPosts;
    expect(deferredNullPosts.isScheduled).toBeFalsy();
  });
  it("reset", () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
    if (inMemoryDb()) {
      expect(deferredPosts.isScheduled).toBeFalsy();
    } else {
      expect(deferredPosts.isScheduled).toBeTruthy();
    }
    deferredPosts.reset();
    expect(deferredPosts.isScheduled).toBeFalsy();
  });
  it.skipIf(inMemoryDb())("load async has many association", async () => {
    const post = (await Post.first())!;

    const deferedComments = post.comments.loadAsync();
    expect(deferedComments.isScheduled).toBeTruthy();

    const events: NotificationEvent[] = [];
    const callback = (event: NotificationEvent) => {
      if (event.payload.name !== "SCHEMA") events.push(event);
    };

    await waitForAsyncQuery();
    await Notifications.subscribed(callback, "sql.active_record", async () => {
      await deferedComments;
    });

    expect(events.map((e) => [e.payload.name, e.payload.async])).toEqual([["Comment Load", true]]);
    expect(post.comments.isLoaded).toBeFalsy();
  });
  it.skipIf(inMemoryDb())("load async has many through association", async () => {
    const post = (await Post.first())!;

    const deferedCategories = post.scategories.loadAsync();
    expect(deferedCategories.isScheduled).toBeTruthy();

    const events: NotificationEvent[] = [];
    const callback = (event: NotificationEvent) => {
      if (event.payload.name !== "SCHEMA") events.push(event);
    };

    await waitForAsyncQuery();
    await Notifications.subscribed(callback, "sql.active_record", async () => {
      await deferedCategories;
    });

    expect(events.map((e) => [e.payload.name, e.payload.async])).toEqual([["Category Load", true]]);
    expect(post.scategories.isLoaded).toBeFalsy();
  });
  it("notification forwarding", async () => {
    const expectedRecords = await Post.where({ author_id: 1 });

    const status: {
      executed?: boolean;
      async?: unknown;
      thread_id?: unknown;
      lock_wait?: unknown;
    } = {};
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Load") {
        status.executed = true;
        status.async = event.payload.async;
        status.thread_id = Thread.current().id;
        status.lock_wait = event.payload.lock_wait;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
      await waitForAsyncQuery();

      expect(await deferredPosts).toEqual(expectedRecords);
      expect(status.async).toEqual((await Post.leaseConnection()).supportsConcurrentConnections());
      expect(status.thread_id).toEqual(Thread.current().id);
      if ((await Post.leaseConnection()).supportsConcurrentConnections()) {
        expect(Object(status.lock_wait)).toBeInstanceOf(Number);
      } else {
        expect(status.lock_wait).toBeUndefined();
      }
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });
  it("simple query", async () => {
    const expectedRecords = await Post.where({ author_id: 1 });

    const status: Status = {};

    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Load") {
        status.executed = true;
        status.async = event.payload.async;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
      await waitForAsyncQuery();

      expect(await deferredPosts).toEqual(expectedRecords);
      const connection = await Post.leaseConnection();
      expect(status.async).toEqual(connection.supportsConcurrentConnections());
    } finally {
      if (subscriber) Notifications.unsubscribe(subscriber);
    }
  });
  it("load async from transaction", async () => {
    let posts = null as Relation<Post> | null;
    await Post.transaction(async () => {
      await Post.where({ author_id: 1 }).updateAll({ title: "In Transaction" });
      posts = Post.where({ author_id: 1 }).loadAsync();
      if (inMemoryDb()) {
        expect(posts.isScheduled).toBeFalsy();
      } else {
        expect(posts.isScheduled).toBeTruthy();
      }
      expect(posts.isLoaded).toBeTruthy();
      throw new Rollback();
    });

    expect(posts).not.toBeNull();
    expect([...new Set((await posts!).map((post) => post.title))]).toEqual(["In Transaction"]);
  });
  it("load async instrumentation is thread safe", async (ctx) => {
    ctx.skip(!(await Base.leaseConnection()).isAsyncEnabled());

    const connection = (await Base.leaseConnection()) as unknown as { log: LogMethod };
    const latch1 = new Concurrent.CountDownLatch();
    const latch2 = new Concurrent.CountDownLatch();
    let promise: Promise<unknown> | undefined;
    try {
      const oldLog = connection.log.bind(connection);
      connection.log = async (...args) => {
        if (!args[4]) {
          return oldLog(...args);
        }

        latch1.countDown();
        await latch2.wait();
        return oldLog(...args);
      };

      promise = Post.asyncCount();
      await latch1.wait();

      let notificationCalled = false;
      await Notifications.subscribed(
        () => {
          notificationCalled = true;
        },
        "sql.active_record",
        async () => {
          await Post.count();
        },
      );

      expect(notificationCalled).toBeTruthy();
    } finally {
      latch2.countDown();
      delete (connection as { log?: LogMethod }).log;
    }
    await promise;
  });

  it("execute or skip does not contaminate caller thread instrumenter", async (ctx) => {
    ctx.skip(!(await Base.leaseConnection()).isAsyncEnabled());

    const pool = Post.connectionPool() as unknown as {
      scheduleQuery(futureResult: { executeOrSkip(): Promise<void> | void }): void;
    };
    const oldScheduleQuery = pool.scheduleQuery;
    let executed: Promise<void> | void = undefined;
    try {
      pool.scheduleQuery = (futureResult) => {
        executed = futureResult.executeOrSkip();
      };

      await Post.asyncCount();
      await executed;

      let notificationCalled = false;
      await Notifications.subscribed(
        () => {
          notificationCalled = true;
        },
        "sql.active_record",
        async () => {
          await Post.count();
        },
      );

      expect(
        notificationCalled,
        "sql.active_record notification was not published after execute_or_skip ran on the caller thread",
      ).toBeTruthy();
    } finally {
      pool.scheduleQuery = oldScheduleQuery;
      IsolatedExecutionState.delete("active_record_instrumenter");
    }
  });
  it("eager loading query", async () => {
    const expectedRecords = await Post.where({ author_id: 1 }).eagerLoad("comments");

    const status: Status = {};

    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Eager Load") {
        status.executed = true;
        status.async = event.payload.async;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).eagerLoad("comments").loadAsync();
      await waitForAsyncQuery();

      if (inMemoryDb()) {
        expect(deferredPosts.isScheduled).toBeFalsy();
      } else {
        expect(deferredPosts.isScheduled).toBeTruthy();
      }
      expect(await deferredPosts).toEqual(expectedRecords);
      await assertQueriesCount(0, async () => {
        for (const post of await deferredPosts) await post.comments;
      });
      const connection = await Post.leaseConnection();
      expect(status.async).toEqual(connection.supportsConcurrentConnections());
    } finally {
      if (subscriber) Notifications.unsubscribe(subscriber);
    }
  });
  it("contradiction", async () => {
    await assertQueriesCount(0, async () => {
      expect(await Post.where({ id: [] }).loadAsync()).toEqual([]);
    });

    Post.where({ id: [] }).loadAsync().reset();
  });
  it("pluck", async () => {
    const titles = await Post.where({ author_id: 1 }).pluck("title");
    expect(await Post.where({ author_id: 1 }).loadAsync().pluck("title")).toEqual(titles);
  });
  it("count", async () => {
    const count = await Post.where({ author_id: 1 }).count();
    expect(await Post.where({ author_id: 1 }).loadAsync().count()).toEqual(count);
  });
  it("size", async () => {
    const expectedSize = await Post.where({ author_id: 1 }).size();

    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();

    expect(await deferredPosts.size()).toEqual(expectedSize);
    expect(deferredPosts.isLoaded).toBeTruthy();
  });
  it("empty?", async () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();

    expect(await deferredPosts.isEmpty()).toEqual(false);
    expect(deferredPosts.isLoaded).toBeTruthy();
  });
  it("load async pluck with query cache", async () => {
    const titles = await Post.where({ author_id: 1 }).pluck("title");
    await Post.cache(async () => {
      expect(await Post.where({ author_id: 1 }).loadAsync().pluck("title")).toEqual(titles);
    });
  });
  it("load async count with query cache", async () => {
    const count = await Post.where({ author_id: 1 }).count();
    await Post.cache(async () => {
      expect(await Post.where({ author_id: 1 }).loadAsync().count()).toEqual(count);
    });
  });
});

describe.skipIf(inMemoryDb())("LoadAsyncNullExecutorTest", () => {
  fixtures(["posts", "comments"]);

  let oldConfig: ReturnType<typeof asyncQueryExecutor>;

  beforeEach(() => {
    oldConfig = asyncQueryExecutor();
    setAsyncQueryExecutor(null);
  });

  afterEach(() => {
    setAsyncQueryExecutor(oldConfig);
  });

  it("scheduled?", async () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
    expect(deferredPosts.isScheduled).toBeFalsy();
    expect(deferredPosts.isLoaded).toBeTruthy();
    await deferredPosts;
    expect(deferredPosts.isScheduled).toBeFalsy();
  });
  it("reset", () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
    expect(deferredPosts.isScheduled).toBeFalsy();
    deferredPosts.reset();
    expect(deferredPosts.isScheduled).toBeFalsy();
  });
  it("simple query", async () => {
    const expectedRecords = await Post.where({ author_id: 1 });

    const status: Status = {};

    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Load") {
        status.executed = true;
        status.async = event.payload.async;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).loadAsync();

      expect(await deferredPosts).toEqual(expectedRecords);
      const connection = await Post.leaseConnection();
      expect(status.async).not.toEqual(connection.supportsConcurrentConnections());
    } finally {
      if (subscriber) Notifications.unsubscribe(subscriber);
    }
  });
  it("load async from transaction", async () => {
    let posts = null as Relation<Post> | null;
    await Post.transaction(async () => {
      await Post.where({ author_id: 1 }).updateAll({ title: "In Transaction" });
      posts = Post.where({ author_id: 1 }).loadAsync();
      expect(posts.isScheduled).toBeFalsy();
      expect(posts.isLoaded).toBeTruthy();
      throw new Rollback();
    });

    expect(posts).not.toBeNull();
    expect([...new Set((await posts!).map((post) => post.title))]).toEqual(["In Transaction"]);
  });
  it("eager loading query", async () => {
    const expectedRecords = await Post.where({ author_id: 1 }).eagerLoad("comments");

    const status: Status = {};

    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "SQL") {
        status.executed = true;
        status.async = event.payload.async;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).eagerLoad("comments").loadAsync();

      expect(deferredPosts.isScheduled).toBeFalsy();
      expect(await deferredPosts).toEqual(expectedRecords);
      await assertQueriesCount(0, async () => {
        for (const post of await deferredPosts) await post.comments;
      });

      const connection = await Post.leaseConnection();
      expect(connection.supportsConcurrentConnections()).toBeTruthy();
      expect(status.async, "Expected status[:async] to be false with NullExecutor").toBeFalsy();
    } finally {
      if (subscriber) Notifications.unsubscribe(subscriber);
    }
  });
  it("contradiction", async () => {
    await assertQueriesCount(0, async () => {
      expect(await Post.where({ id: [] }).loadAsync()).toEqual([]);
    });

    Post.where({ id: [] }).loadAsync().reset();
  });
  it("pluck", async () => {
    const titles = await Post.where({ author_id: 1 }).pluck("title");
    expect(await Post.where({ author_id: 1 }).loadAsync().pluck("title")).toEqual(titles);
  });
  it("size", async () => {
    const expectedSize = await Post.where({ author_id: 1 }).size();

    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();

    expect(await deferredPosts.size()).toEqual(expectedSize);
    expect(deferredPosts.isLoaded).toBeTruthy();
  });
  it("empty?", async () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();

    expect(await deferredPosts.isEmpty()).toEqual(false);
    expect(deferredPosts.isLoaded).toBeTruthy();
  });
});

describe.skipIf(inMemoryDb())("LoadAsyncMultiThreadPoolExecutorTest", () => {
  const { self } = fixtures(["posts", "comments"]);

  let oldConfig: ReturnType<typeof asyncQueryExecutor>;

  beforeEach(async () => {
    oldConfig = asyncQueryExecutor();
    setAsyncQueryExecutor("multi_thread_pool");

    const configHash1 = {
      ...Base.connectionPool().dbConfig.configurationHash,
      minThreads: 0,
      maxThreads: 10,
    };
    const configHash2 = {
      ...ARUnit2Model.connectionPool().dbConfig.configurationHash,
      minThreads: 0,
      maxThreads: 10,
    };

    await Base.establishConnection(configHash1);
    await ARUnit2Model.establishConnection(configHash2);
  });

  afterEach(async () => {
    setAsyncQueryExecutor(oldConfig);
    await self().cleanUpConnectionHandler();
    await Base.establishConnection(":arunit");
    await ARUnit2Model.establishConnection(":arunit2");
  });

  it("async query executor and configuration", () => {
    expect(asyncQueryExecutor()).toEqual("multi_thread_pool");

    expect(Base.connectionPool().dbConfig.configurationHash.minThreads).toEqual(0);
    expect(ARUnit2Model.connectionPool().dbConfig.configurationHash.minThreads).toEqual(0);

    expect(Base.connectionPool().dbConfig.configurationHash.maxThreads).toEqual(10);
    expect(ARUnit2Model.connectionPool().dbConfig.configurationHash.maxThreads).toEqual(10);
  });
  it("scheduled?", async () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
    expect(deferredPosts.isScheduled).toBeTruthy();
    expect(deferredPosts.isLoaded).toBeTruthy();
    await deferredPosts;
    expect(deferredPosts.isScheduled).toBeFalsy();
  });
  it("reset", () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
    expect(deferredPosts.isScheduled).toBeTruthy();
    deferredPosts.reset();
    expect(deferredPosts.isScheduled).toBeFalsy();
  });
  it("simple query", async () => {
    const expectedRecords = await Post.where({ author_id: 1 });

    const status: Status = {};
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Load") {
        status.executed = true;
        status.async = event.payload.async;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
      await waitForAsyncQuery();

      expect(await deferredPosts).toEqual(expectedRecords);
      const connection = await Post.leaseConnection();
      expect(status.async).toEqual(connection.supportsConcurrentConnections());
    } finally {
      if (subscriber) Notifications.unsubscribe(subscriber);
    }
  });
  it("load async from transaction", async () => {
    let posts = null as Relation<Post> | null;
    await Post.transaction(async () => {
      await Post.where({ author_id: 1 }).updateAll({ title: "In Transaction" });
      posts = Post.where({ author_id: 1 }).loadAsync();
      expect(posts.isScheduled).toBeTruthy();
      expect(posts.isLoaded).toBeTruthy();
      throw new Rollback();
    });

    expect(posts).not.toBeNull();
    expect([...new Set((await posts!).map((post) => post.title))]).toEqual(["In Transaction"]);
  });
  it("eager loading query", async () => {
    const expectedRecords = await Post.where({ author_id: 1 }).eagerLoad("comments");

    const status: Status = {};
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Eager Load") {
        status.executed = true;
        status.async = event.payload.async;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).eagerLoad("comments").loadAsync();
      await waitForAsyncQuery();

      expect(deferredPosts.isScheduled).toBeTruthy();

      expect(await deferredPosts).toEqual(expectedRecords);
      await assertQueriesCount(0, async () => {
        for (const post of await deferredPosts) await post.comments;
      });
      const connection = await Post.leaseConnection();
      expect(status.async).toEqual(connection.supportsConcurrentConnections());
    } finally {
      if (subscriber) Notifications.unsubscribe(subscriber);
    }
  });
  it("contradiction", async () => {
    await assertQueriesCount(0, async () => {
      expect(await Post.where({ id: [] }).loadAsync()).toEqual([]);
    });

    Post.where({ id: [] }).loadAsync().reset();
  });
  it("pluck", async () => {
    const titles = await Post.where({ author_id: 1 }).pluck("title");
    expect(await Post.where({ author_id: 1 }).loadAsync().pluck("title")).toEqual(titles);
  });
  it("size", async () => {
    const expectedSize = await Post.where({ author_id: 1 }).size();

    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();

    expect(await deferredPosts.size()).toEqual(expectedSize);
    expect(deferredPosts.isLoaded).toBeTruthy();
  });
  it("empty?", async () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();

    expect(await deferredPosts.isEmpty()).toEqual(false);
    expect(deferredPosts.isLoaded).toBeTruthy();
  });
});

describe.skipIf(inMemoryDb())("LoadAsyncMixedThreadPoolExecutorTest", () => {
  const { self } = fixtures(["posts", "comments", "otherDogs"]);

  let previousEnv: string | undefined;
  let oldConfig: ReturnType<typeof asyncQueryExecutor>;
  let prevConfigs: ReturnType<typeof Base.configurations>;

  beforeEach(async () => {
    previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "default_env");
    oldConfig = asyncQueryExecutor();
    setAsyncQueryExecutor("multi_thread_pool");
    const configHash1 = Base.configurations().configsFor({
      envName: "arunit",
      name: "primary",
    })!.configurationHash;
    const configHash2 = Base.configurations().configsFor({
      envName: "arunit2",
      name: "primary",
    })!.configurationHash;
    const config = {
      default_env: {
        animals: { ...configHash2, minThreads: 0, maxThreads: 0 },
        primary: { ...configHash1, minThreads: 0, maxThreads: 10 },
      },
    };
    prevConfigs = Base.configurations();
    Base.configurations(config);

    await Base.establishConnection(":primary");
    await ARUnit2Model.establishConnection(":animals");
  });

  afterEach(async () => {
    setEnv("TRAILS_ENV", previousEnv);
    Base.configurations(prevConfigs);
    setAsyncQueryExecutor(oldConfig);
    await self().cleanUpConnectionHandler();
  });

  // BLOCKED: load-async-mixed-pool-scheduled-test-needs-a-synchronous-null-executor-load
  it.skip("scheduled?", async () => {
    const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
    expect(deferredPosts.isScheduled).toBeTruthy();
    expect(deferredPosts.isLoaded).toBeTruthy();
    await deferredPosts;
    expect(deferredPosts.isScheduled).toBeFalsy();

    const deferredDogs = OtherDog.where({ id: 1 }).loadAsync();
    expect(deferredDogs.isScheduled).toBeFalsy();
    expect(deferredDogs.isLoaded).toBeTruthy();
  });
  it("simple query", async () => {
    const expectedRecords = await Post.where({ author_id: 1 });
    const expectedDogs = await OtherDog.where({ id: 1 });

    const status: Status = {};
    const dogStatus: Status = {};

    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      if (event.payload.name === "Post Load") {
        status.executed = true;
        status.async = event.payload.async;
      }

      if (event.payload.name === "OtherDog Load") {
        dogStatus.executed = true;
        dogStatus.async = event.payload.async;
      }
    });

    try {
      const deferredPosts = Post.where({ author_id: 1 }).loadAsync();
      const deferredDogs = OtherDog.where({ id: 1 }).loadAsync();

      await waitForAsyncQuery();
      await waitForAsyncQuery();

      expect(await deferredPosts).toEqual(expectedRecords);
      expect(await deferredDogs).toEqual(expectedDogs);

      expect(status.async).toEqual((await Post.leaseConnection()).isAsyncEnabled());
      expect(dogStatus.async).toEqual((await OtherDog.leaseConnection()).isAsyncEnabled());
    } finally {
      if (subscriber) Notifications.unsubscribe(subscriber);
    }
  });
});
