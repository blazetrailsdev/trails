import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

import { with as with_ } from "../lib/core-ext/object/with.js";
import { CurrentAttributes } from "../lib/current-attributes.js";
import { ExecutionContext } from "../lib/execution-context.js";
import { Executor } from "../lib/executor.js";
import { assertSame, assertNil } from "../lib/testing/assertions.js";
import { zone, setZone } from "../lib/time-zone-config.js";
import type { TimeZone } from "../lib/values/time-zone.js";

describe("CurrentAttributesTest", () => {
  class Person {
    constructor(
      public id: number,
      public name: string,
      public timeZone?: string,
    ) {}
  }

  class Session extends CurrentAttributes {
    static {
      this.attribute("current", "previous");
    }
    declare static current: number | null | undefined;
    declare static previous: number | null | undefined;
  }

  const CurrentClass = class Current extends CurrentAttributes {
    static {
      this.attribute("counterInteger", { default: 0 });
      this.attribute("counterCallable", { default: () => 0 });
      this.attribute("world", "account", "person", "request");

      this.beforeReset(function (this: Current) {
        Session.previous = this.person?.id;
      });

      this.resets(function () {
        Session.current = null;
      });

      this.resets(":clearTimeZone");
    }

    get timeZone(): string | undefined {
      return this.person?.timeZone;
    }

    get account(): string | undefined {
      return rbCallSuper(
        this,
        Object.getOwnPropertyDescriptor(Current.prototype, "account")!.get!,
      ) as string | undefined;
    }
    set account(account: string | undefined) {
      rbCallSuper(
        this,
        Object.getOwnPropertyDescriptor(Current.prototype, "account")!.set!,
        account,
      );
      this.person = new Person(1, `${account}'s person`);
    }

    get person(): Person | undefined {
      return rbCallSuper(
        this,
        Object.getOwnPropertyDescriptor(Current.prototype, "person")!.get!,
      ) as Person | undefined;
    }
    set person(person: Person | undefined) {
      rbCallSuper(this, Object.getOwnPropertyDescriptor(Current.prototype, "person")!.set!, person);
      setZone(person?.timeZone ?? null);
      Session.current = person?.id;
    }

    setWorldAndAccount({ world, account }: { world: string; account: string }): void {
      this.world = world;
      this.account = account;
    }

    getWorldAndAccount(hash: Record<string, unknown>): Record<string, unknown> {
      hash["world"] = this.world;
      hash["account"] = this.account;
      return hash;
    }

    respondToTest(): void {}

    get request(): string | undefined {
      return `${(rbCallSuper(this, Object.getOwnPropertyDescriptor(Current.prototype, "request")!.get!) as string | null) ?? ""} something`;
    }
    set request(request: string | undefined) {
      rbCallSuper(
        this,
        Object.getOwnPropertyDescriptor(Current.prototype, "request")!.set!,
        request,
      );
    }

    intro(): string {
      return `${this.person?.name}, in ${this.timeZone}`;
    }

    private clearTimeZone(): void {
      setZone("UTC");
    }

    declare world: string | undefined;
    declare counterInteger: number;
    declare counterCallable: number;
  };

  const Current = CurrentClass as typeof CurrentClass & InstanceType<typeof CurrentClass>;

  let originalTimeZone: ReturnType<typeof zone>;

  beforeEach(() => {
    originalTimeZone = zone();
    Current.reset();
    Session.reset();
  });

  afterEach(() => {
    Current.reset();
    Session.reset();
    setZone(originalTimeZone);
  });

  it("read and write attribute", () => {
    Current.world = "world/1";
    expect(Current.world).toBe("world/1");
  });

  it("read and write attribute with default value", () => {
    expect(Current.counterInteger).toBe(0);

    Current.counterInteger += 1;

    expect(Current.counterInteger).toBe(1);

    Current.reset();

    expect(Current.counterInteger).toBe(0);
  });

  it("read attribute with default callable", () => {
    expect(Current.counterCallable).toBe(0);

    Current.counterCallable += 1;

    expect(Current.counterCallable).toBe(1);

    Current.reset();

    expect(Current.counterCallable).toBe(0);
  });

  it("read overwritten attribute method", () => {
    Current.request = "request/1";
    expect(Current.request).toBe("request/1 something");
  });

  it("set attribute via overwritten method", () => {
    Current.account = "account/1";
    expect(Current.account).toBe("account/1");
    expect(Current.person!.name).toBe("account/1's person");
  });

  it("set auxiliary class via overwritten method", () => {
    Current.person = new Person(42, "David", "Central Time (US & Canada)");
    expect((zone() as TimeZone).name).toBe("Central Time (US & Canada)");
    expect(Session.current).toBe(42);
  });

  it("resets auxiliary classes via callback", () => {
    Current.person = new Person(42, "David", "Central Time (US & Canada)");
    expect((zone() as TimeZone).name).toBe("Central Time (US & Canada)");

    Current.reset();
    expect((zone() as TimeZone).name).toBe("UTC");
    expect(Session.previous).toBe(42);
    assertNil(Session.current);
  });

  it("set auxiliary class based on current attributes via before callback", () => {
    Current.person = new Person(42, "David", "Central Time (US & Canada)");
    expect(Session.previous).toBeNull();
    expect(Session.current).toBe(42);

    Current.reset();
    expect(Session.previous).toBe(42);
    assertNil(Session.current);
  });

  it("set attribute only via scope", () => {
    Current.world = "world/1";

    Current.set({ world: "world/2" }, () => {
      expect(Current.world).toBe("world/2");
    });

    expect(Current.world).toBe("world/1");
  });

  it("set multiple attributes", () => {
    Current.world = "world/1";
    Current.account = "account/1";

    Current.set({ world: "world/2", account: "account/2" }, () => {
      expect(Current.world).toBe("world/2");
      expect(Current.account).toBe("account/2");
    });

    expect(Current.world).toBe("world/1");
    expect(Current.account).toBe("account/1");

    const hash = { world: "world/2", account: "account/2" };
    Current.set(hash, () => {
      expect(Current.world).toBe("world/2");
      expect(Current.account).toBe("account/2");
    });
  });

  it("using keyword arguments", () => {
    Current.setWorldAndAccount({ world: "world/1", account: "account/1" });

    expect(Current.world).toBe("world/1");
    expect(Current.account).toBe("account/1");

    const hash: Record<string, unknown> = {};
    assertSame(hash, Current.getWorldAndAccount(hash));
    expect(hash["world"]).toBe("world/1");
    expect(hash["account"]).toBe("account/1");
  });

  let testingTeardown = false;

  beforeEach(() => {
    testingTeardown = false;
  });

  afterEach(() => {
    if (testingTeardown) expect(Session.current).toBe(42);
  });

  it("accessing attributes in teardown", () => {
    Session.current = 42;
    testingTeardown = true;
  });

  it("delegation", () => {
    Current.person = new Person(42, "David", "Central Time (US & Canada)");
    expect(Current.timeZone).toBe("Central Time (US & Canada)");
    expect(Current.instance().timeZone).toBe("Central Time (US & Canada)");
  });

  it("all methods forward to the instance", () => {
    Current.person = new Person(42, "David", "Central Time (US & Canada)");
    expect(Current.intro()).toBe("David, in Central Time (US & Canada)");
    expect(Current.instance().intro()).toBe("David, in Central Time (US & Canada)");
  });

  it("respond_to? for methods that have not been called", () => {
    expect(rbObjRespondTo(Current, "respondToTest")).toBe(true);
  });

  it("CurrentAttributes defaults do not leak between classes", () => {
    void class extends CurrentAttributes {
      static {
        this.attribute("counterInteger", { default: 100 });
      }
    };
    Current.reset();

    expect(Current.counterInteger).toBe(0);
  });

  it("CurrentAttributes use fiber-local variables", () => {
    Session.current = 42;
    const inner = new Thread(() => Session.current).value();
    expect(inner).toBeNull();
  });

  it("CurrentAttributes can use thread-local variables", () => {
    Session.current = 42;
    const inner = (() => Session.current)();
    expect(inner).toBe(42);
  });

  it("CurrentAttributes doesn't populate #attributes when not using defaults", () => {
    expect(Current.attributes).toEqual({ counterInteger: 0, counterCallable: 0 });
  });

  it("#attributes returns different objects each time", () => {
    expect(Current.attributes).not.toBe(Current.attributes);
  });

  it("CurrentAttributes restricted attribute names", () => {
    expect(() => {
      class InvalidAttributeNames extends CurrentAttributes {
        static {
          this.attribute("reset", "foo", "set");
        }
      }
      void InvalidAttributeNames;
    }).toThrow(/Restricted attribute names: reset, set/);
  });

  it("method_added hook doesn't reach the instance. Fix for #54646", () => {
    class MyCurrent extends CurrentAttributes {
      static {
        this.attribute("bar", { default: {} });
      }
      foo(): void {}
    }
    expect((MyCurrent as unknown as { bar: unknown }).bar).toBeInstanceOf(Object);
  });

  it("instance delegators are eagerly defined", () => {
    class MyCurrent extends CurrentAttributes {
      static {
        this.methodAdded("regular");
        this.attribute("attr", { default: "att" });
      }

      regular(): string {
        return "regular";
      }
    }

    expect(Object.hasOwn(MyCurrent, "attr")).toBeTruthy();
    expect(Object.getOwnPropertyDescriptor(MyCurrent, "attr")!.set).toBeTruthy();
    expect(Object.hasOwn(MyCurrent, "regular")).toBeTruthy();
  });

  it("attribute delegators have precise signature", () => {
    class MyCurrent extends CurrentAttributes {
      static {
        this.attribute("attr", { default: "att" });
      }
    }

    const delegator = Object.getOwnPropertyDescriptor(MyCurrent, "attr")!;
    expect(delegator.get!.length).toBe(0);
    expect(delegator.set!.length).toBe(1);
  });

  it("set and restore attributes when re-entering the executor", async () => {
    await with_(ExecutionContext, { nestable: true }, async () => {
      const executor = class extends Executor {};
      executor.toRun(() => {
        ExecutionContext.push();
      });

      executor.toComplete(() => {
        CurrentAttributes.clearAll();
        ExecutionContext.pop();
      });

      Current.world = "world/1";
      Current.account = "account/1";

      expect(Current.world).toBe("world/1");
      expect(Current.account).toBe("account/1");

      await Current.set({ world: "world/2", account: "account/2" }, async () => {
        expect(Current.world).toBe("world/2");
        expect(Current.account).toBe("account/2");

        await executor.wrap(() => {
          assertNil(Current.world);
          assertNil(Current.account);

          Current.world = "world/3";
          Current.account = "account/3";

          expect(Current.world).toBe("world/3");
          expect(Current.account).toBe("account/3");

          CurrentAttributes.clearAll();

          assertNil(Current.world);
          assertNil(Current.account);
        });
      });

      expect(Current.world).toBe("world/1");
      expect(Current.account).toBe("account/1");
    });
  });
});
