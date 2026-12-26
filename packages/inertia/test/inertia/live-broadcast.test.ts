import { ActionCable } from "@blazetrails/actioncable";
import { TestRequest } from "@blazetrails/actionpack/testing";
import { Base as ActiveJobBase } from "@blazetrails/activejob";
import { ModelName as Name } from "@blazetrails/activemodel";
import { camelize, deepTransformKeys, include, Logger } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { Current, InertiaRails, LiveBroadcast, LiveBroadcastable } from "../../lib/index.js";
import { LiveBroadcastJob } from "../../lib/app/jobs/inertia-rails/live-broadcast-job.js";
import "../test-helper.js";
import { stubConst } from "../support/stub-const.js";

describe("Live prop broadcasts", () => {
  let server: { broadcast: Mock };
  const record = { toGidParam: () => "gid://dummy/Exhibit/1" };

  beforeEach(() => {
    server = { broadcast: vi.fn(() => null) };
    vi.spyOn(ActionCable, "server").mockReturnValue(server);
  });

  function envelope(fields: Record<string, unknown> = {}) {
    return { __inertia: { event: "refresh", ...fields } };
  }

  async function withRequest(headers: Record<string, string>, block: () => unknown) {
    try {
      Current.request = TestRequest.create(
        Object.fromEntries(
          Object.entries(headers).map(([name, value]) => [
            `HTTP_${name.toUpperCase().replaceAll("-", "_")}`,
            value,
          ]),
        ),
      );
      await block();
    } finally {
      Current.reset();
    }
  }

  describe("InertiaRails.broadcast", () => {
    it("tells the stream it changed, with no data", async () => {
      await InertiaRails.broadcast(record, "guestbook");

      expect(server.broadcast).toHaveBeenCalledWith(
        "inertia:gid://dummy/Exhibit/1:guestbook",
        envelope(),
      );
    });

    it("broadcasts to each stream from `streams:`", async () => {
      await InertiaRails.broadcast({ streams: [record, "feed"] });

      expect(server.broadcast).toHaveBeenCalledWith("inertia:gid://dummy/Exhibit/1", envelope());
      expect(server.broadcast).toHaveBeenCalledWith("inertia:feed", envelope());
    });

    it("pushes resolved values, keeping keys literal", async () => {
      const serializer = {
        toInertia() {
          return { id: 1, title: "Mona Lisa" };
        },
      };

      await InertiaRails.broadcast("feed", {
        props: { exhibit: serializer, "stats.revenue": 42, related: [serializer] },
      });

      expect(server.broadcast).toHaveBeenCalledWith(
        "inertia:feed",
        envelope({
          props: {
            exhibit: { id: 1, title: "Mona Lisa" },
            "stats.revenue": 42,
            related: [{ id: 1, title: "Mona Lisa" }],
          },
        }),
      );
    });

    it("honors to_inertia on hash and array subclasses", async () => {
      const user = new (class extends Map<string, unknown> {
        toInertia() {
          return { name: this.get("name") };
        }
      })([
        ["name", "Ada"],
        ["internal", true],
      ]);
      const users = new (class extends Array<unknown> {
        toInertia() {
          return [this[0]];
        }
      })(user, "hidden");

      await InertiaRails.broadcast("feed", { props: { users } });

      expect(server.broadcast).toHaveBeenCalledWith(
        "inertia:feed",
        envelope({ props: { users: [{ name: "Ada" }] } }),
      );
    });

    it("keeps the outer hash as the map of prop names", async () => {
      const props = new (class extends Map<string, unknown> {
        toInertia() {
          return "not a prop map";
        }
      })();
      props.set("score", 42);

      await InertiaRails.broadcast("feed", { props });

      expect(server.broadcast).toHaveBeenCalledWith(
        "inertia:feed",
        envelope({ props: { score: 42 } }),
      );
    });

    it("runs pushed values through the prop transformer, like a page", async () => {
      const configuration: { propTransformer: unknown } = InertiaRails.configuration();
      vi.spyOn(configuration, "propTransformer", "get").mockReturnValue(
        ({ props }: { props: Record<string, unknown> }) =>
          deepTransformKeys((({ secret: _, ...rest }) => rest)(props), (key) =>
            camelize(key, "lower"),
          ),
      );

      await InertiaRails.broadcast("feed", {
        props: { order: { updated_at: "12:00" }, catalog_size: 3, secret: "s3cr3t" },
      });
      await InertiaRails.broadcast("refresh");

      expect(server.broadcast).toHaveBeenCalledWith(
        "inertia:feed",
        envelope({ props: { order: { updatedAt: "12:00" }, catalogSize: 3 } }),
      );
      expect(server.broadcast).toHaveBeenCalledWith("inertia:refresh", envelope());
    });

    it("leaves big integers in pushed values unmarked, even with preserve_big_integers on", async () => {
      vi.spyOn(InertiaRails.configuration(), "preserveBigIntegers", "get").mockReturnValue(true);
      await InertiaRails.broadcast("feed", { props: { id: 2n ** 60n } });

      expect(server.broadcast).toHaveBeenCalledWith(
        "inertia:feed",
        envelope({ props: { id: 2n ** 60n } }),
      );
    });

    it("refuses prop types, closures and non-hash props", async () => {
      const refusal = (message: RegExp) =>
        expect.objectContaining({
          constructor: ArgumentError,
          message: expect.stringMatching(message),
        });
      await expect(
        InertiaRails.broadcast("feed", { props: { feed: InertiaRails.defer(() => 1) } }),
      ).rejects.toThrow(refusal(/not prop types/));
      await expect(
        InertiaRails.broadcast("feed", { props: { stats: { count: () => 1 } } }),
      ).rejects.toThrow(refusal(/not prop types or closures/));
      await expect(InertiaRails.broadcast("feed", { props: [1] as never })).rejects.toThrow(
        refusal(/hash/),
      );
    });

    it("skips the sender with `to_others: true`", async () => {
      await withRequest({ "X-Socket-Id": "tab-123.4" }, () =>
        InertiaRails.broadcast("feed", { toOthers: true }),
      );

      expect(server.broadcast).toHaveBeenCalledWith(
        "inertia:feed",
        envelope({ socketId: "tab-123.4" }),
      );
    });

    it("reaches everyone by default, even when the request has a socket id", async () => {
      await withRequest({ "X-Socket-Id": "tab-123" }, () => InertiaRails.broadcast("feed"));

      expect(server.broadcast).toHaveBeenCalledWith("inertia:feed", envelope());
    });

    it("reaches everyone when there is no request", async () => {
      await InertiaRails.broadcast("feed", { toOthers: true });

      expect(server.broadcast).toHaveBeenCalledWith("inertia:feed", envelope());
    });
  });

  describe("InertiaRails.broadcast_later", () => {
    let adapter: unknown;
    let logger: unknown;
    beforeEach(() => {
      const base = ActiveJobBase;
      adapter = base.queueAdapter;
      logger = base.logger;
      base.queueAdapter = "test";
      base.logger = new Logger(null);
    });
    afterEach(() => {
      const base = ActiveJobBase;
      base.queueAdapter = adapter;
      base.logger = logger as Logger;
    });

    const enqueued = () =>
      (ActiveJobBase.queueAdapter as { enqueuedJobs: { job: unknown; args: unknown }[] })
        .enqueuedJobs;

    it("enqueues stream names, not records, so destroyed records still broadcast", async () => {
      await withRequest({ "X-Socket-Id": "tab-1" }, async () => {
        await InertiaRails.broadcastLater(record, "guestbook", { toOthers: true });
        await InertiaRails.broadcastLater("feed");
      });

      expect([...new Set(enqueued().map((job) => job.job))]).toEqual([LiveBroadcastJob]);
      expect(enqueued().map((job) => job.args)).toEqual([
        [["inertia:gid://dummy/Exhibit/1:guestbook"], "tab-1"],
        [["inertia:feed"], null],
      ]);
    });

    it("publishes from the job", async () => {
      await LiveBroadcastJob.performNow(["inertia:a", "inertia:b"], "tab-1");

      expect(server.broadcast).toHaveBeenCalledWith("inertia:a", envelope({ socketId: "tab-1" }));
      expect(server.broadcast).toHaveBeenCalledWith("inertia:b", envelope({ socketId: "tab-1" }));
    });
  });

  describe("model macros", () => {
    interface Exhibited {
      exhibit(): unknown;
    }
    interface ExhibitClass {
      new (): Exhibited;
      callbacks: Record<string, ((this: unknown) => unknown)[]>;
      inertiaBroadcasts(): void;
      suppressingInertiaBroadcasts(block: () => unknown): Promise<unknown>;
      inertiaBroadcastsTo(target: string | ((record: Exhibited) => unknown)): void;
    }

    let model: ExhibitClass;
    let instance: Exhibited;
    let broadcastLater: Mock;

    beforeEach(() => {
      model = stubConst(
        "Exhibit",
        class Exhibit {
          static callbacks: Record<string, ((this: unknown) => unknown)[]> = {};
          static get modelName(): Name {
            return new Name(this);
          }
          static {
            for (const name of [
              "afterCreateCommit",
              "afterUpdateCommit",
              "afterDestroyCommit",
              "afterCommit",
            ]) {
              (this as unknown as Record<string, unknown>)[name] = (callback: () => unknown) =>
                (this.callbacks[name] ??= []).push(callback);
            }
            include(this, LiveBroadcastable);
          }
          exhibit() {
            return "parent";
          }
        },
      ) as unknown as ExhibitClass;
      instance = new model();
      broadcastLater = vi.spyOn(LiveBroadcast, "broadcastLater").mockResolvedValue(null);
    });

    async function run(callback: string) {
      for (const lambda of model.callbacks[callback]) await lambda.call(instance);
    }

    it("inertia_broadcasts: create refreshes the collection, update and destroy the record", async () => {
      model.inertiaBroadcasts();

      await run("afterCreateCommit");
      expect(broadcastLater).toHaveBeenCalledWith("exhibits");

      const broadcastInstance = vi.fn();
      broadcastLater.mockImplementation(async (stream) =>
        stream === instance ? broadcastInstance() : null,
      );
      await run("afterUpdateCommit");
      await run("afterDestroyCommit");
      expect(broadcastInstance).toHaveBeenCalledTimes(2);
    });

    it("inertia_broadcasts_to: a method name or a lambda", async () => {
      model.inertiaBroadcastsTo("exhibit");
      model.inertiaBroadcastsTo((record: Exhibited) => [record.exhibit(), "guestbook"]);

      await run("afterCommit");

      expect(broadcastLater).toHaveBeenCalledWith("parent");
      expect(broadcastLater).toHaveBeenCalledWith(["parent", "guestbook"]);
    });

    it("skips a missing target from either a method or a callable", async () => {
      vi.spyOn(instance, "exhibit").mockReturnValue(null);
      model.inertiaBroadcastsTo("exhibit");
      model.inertiaBroadcastsTo((record: Exhibited) => record.exhibit());

      await run("afterCommit");

      expect(broadcastLater).not.toHaveBeenCalled();
    });

    it("suppressing_inertia_broadcasts skips them inside the block and restores after an error", async () => {
      model.inertiaBroadcasts();

      await expect(
        model.suppressingInertiaBroadcasts(async () => {
          await run("afterUpdateCommit");
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");
      expect(broadcastLater).not.toHaveBeenCalled();

      await run("afterUpdateCommit");
      expect(broadcastLater).toHaveBeenCalledOnce();
    });

    it("suppressing_inertia_broadcasts nests, and stays on its thread", async () => {
      model.inertiaBroadcasts();

      await model.suppressingInertiaBroadcasts(async () => {
        await model.suppressingInertiaBroadcasts(() => null);
        await run("afterUpdateCommit");
        await new Thread(() => run("afterUpdateCommit")).join();
      });

      expect(broadcastLater).toHaveBeenCalledOnce();
    });
  });
});
