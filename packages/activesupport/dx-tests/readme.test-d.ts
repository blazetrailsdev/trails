import {
  Deprecation,
  Duration,
  ErrorReporter,
  HashWithIndifferentAccess,
  isBlank,
  Notifications,
  Rescuable,
  SafeBuffer,
  underscore,
  type DefineCallbacksOptions,
} from "@blazetrails/activesupport";
import { FileStore } from "@blazetrails/activesupport/cache/file-store";
import { Time } from "@blazetrails/date";
import { describe, expectTypeOf, it } from "vitest";

describe("core extensions", () => {
  it("answer their Ruby types", () => {
    expectTypeOf(isBlank(" ")).toEqualTypeOf<boolean>();
    expectTypeOf(underscore("ActiveModel")).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into String
    underscore(1);
  });
});

describe("values", () => {
  it("hold their own types", () => {
    expectTypeOf(Duration.minutes(5)).toEqualTypeOf<Duration>();
    expectTypeOf(new SafeBuffer("a").toString()).toEqualTypeOf<string>();
    expectTypeOf(new HashWithIndifferentAccess<number>({ a: 1 }).get("a")).toEqualTypeOf<
      number | undefined
    >();
  });
});

describe("Notifications", () => {
  it("answers what its block does", () => {
    expectTypeOf(Notifications.instrument("render", { extra: 1 }, () => 1)).toEqualTypeOf<number>();
  });
});

class RecordInvalid extends Error {
  readonly record = "post";
}

describe("rescueFrom", () => {
  class Host {
    declare static rescueHandlers: unknown[][];
    declare static rescueFrom: typeof Rescuable.ClassMethods.rescueFrom;
    static {
      this.rescueFrom(RecordInvalid, { with: (error) => error.record });
      this.rescueFrom(RecordInvalid, TypeError, (error) => {
        expectTypeOf(error).toEqualTypeOf<RecordInvalid | TypeError>();
      });
      this.rescueFrom("RecordInvalid", (error) => error.message);
      this.rescueFrom(Error, (error: RecordInvalid) => error.record);
      this.rescueFrom(RecordInvalid, { with: ":renderInvalid" });
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'recrod' for a RecordInvalid
      this.rescueFrom(RecordInvalid, { with: (error) => error.recrod });
      // @ts-expect-error Ruby raises ArgumentError: Need a handler
      this.rescueFrom(RecordInvalid);
    }
  }

  it("types the error by the classes it is given", () => {
    expectTypeOf(Host.rescueFrom).returns.toEqualTypeOf<void>();
  });
});

describe("Deprecation#behavior", () => {
  it("types what a behavior block is given", () => {
    const deprecator = new Deprecation("2.0", "gem");
    deprecator.behavior = (message, callstack) => {
      expectTypeOf(message).toEqualTypeOf<string>();
      expectTypeOf(callstack).toEqualTypeOf<unknown[]>();
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'msg' for a String
      void message.msg;
    };
    deprecator.behavior = ["log", (message: string) => message.length];
    deprecator.behavior = (
      message: string,
      _callstack: unknown[],
      horizon: string,
      gemName: string,
    ) => [message, horizon, gemName].join();
  });
});

describe("a notification listener", () => {
  it("is typed as an Event, or as a name, times, id and payload", () => {
    Notifications.subscribe("render", (event) => {
      expectTypeOf(event.duration).toEqualTypeOf<number>();
    });
    Notifications.subscribe("render", (name, start, finish, id, payload) => {
      expectTypeOf(name).toExtend<string>();
      expectTypeOf(id).toEqualTypeOf<string>();
      return [start, finish, payload.extra];
    });
    Notifications.monotonicSubscribe({ call: (event) => event.payload.extra });
    void Notifications.subscribed(
      (event: { name: string }) => event.name,
      "render",
      () => 1,
    );
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'elapsed' for an Event
    Notifications.subscribe("render", (event) => event.elapsed);
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'elapsed' for an Event
    Notifications.monotonicSubscribe({ call: (event) => event.elapsed });
  });
});

describe("an object that answers call", () => {
  it("is typed as an error context middleware", () => {
    const reporter = new ErrorReporter();
    reporter.addMiddleware({
      call: (error, { context }) => ({ ...context, message: error.message }),
    });
    reporter.addMiddleware((_error, { context }) => context);
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'msg' for an Exception
    reporter.addMiddleware({ call: (error) => ({ message: error.msg }) });
  });

  it("is typed as a callback terminator", () => {
    const options: DefineCallbacksOptions<{ halted: boolean }> = {
      terminator: {
        call(target, fn) {
          fn();
          return target.halted;
        },
      },
    };
    options.terminator = (target) => target.halted;
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'stopped' for the target
    options.terminator = { call: (target) => target.stopped };
  });
});

describe("a cache store's options", () => {
  const store = new FileStore("/tmp/cache");

  it("name the keys every store reads, and take a store's own", () => {
    void store.increment("hits", 1, { expiresIn: Duration.minutes(5) });
    void store.write("hits", 1, { expiresIn: 60, compress: false, myStoreKey: 1 });
    void store.read("hits", { namespace: (): string | undefined => undefined });
    void store.fetch("hits", { raceConditionTtl: 10, skipNil: true }, () => 1);
  });

  it("reject a wrong value", () => {
    // @ts-expect-error compress is a flag
    void store.write("hits", 1, { compress: "yes" });
    // @ts-expect-error expiresIn is a duration
    void store.increment("hits", 1, { expiresIn: "soon" });
    // @ts-expect-error Ruby raises ArgumentError: expires_in parameter should not be a Time
    void store.write("hits", 1, { expiresIn: Time.now() });
  });
});
