import {
  Deprecation,
  Duration,
  HashWithIndifferentAccess,
  isBlank,
  Notifications,
  Rescuable,
  SafeBuffer,
  underscore,
} from "@blazetrails/activesupport";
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
