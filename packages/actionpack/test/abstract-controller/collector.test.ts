import { include } from "@blazetrails/ruby-compat/include";
import { rbModMethodDefined, rbModRemoveMethod } from "@blazetrails/ruby-compat/object";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { describe, expect, it } from "vitest";
import { assertNotRespondTo, assertRespondTo } from "@blazetrails/activesupport/testing/assertions";
import { Mime, MimeType } from "../../lib/action-dispatch/http/mime-type.js";
import { Collector, methodMissing } from "../../lib/abstract-controller/collector.js";

class MyCollector {
  responses: [MimeType, unknown[], (() => unknown) | null][] = [];
  custom(mime: MimeType, ...args: unknown[]): unknown {
    const last = args[args.length - 1];
    const block = typeof last === "function" ? (last as () => unknown) : null;
    const positional = block ? args.slice(0, -1) : args;
    this.responses.push([mime, positional, block]);
    return undefined;
  }
}
include(MyCollector, Collector);

describe("TestCollector", () => {
  it("responds to default mime types", () => {
    const collector = new MyCollector();
    assertRespondTo(collector, "html");
    assertRespondTo(collector, "text");
  });

  it("does not respond to unknown mime types", () => {
    const collector = new MyCollector();
    assertNotRespondTo(collector, "unknown");
  });

  it("register mime types on method missing", () => {
    rbModRemoveMethod(Collector, "js");
    try {
      const collector = new MyCollector() as MyCollector & { js: (...a: unknown[]) => unknown };
      assertNotRespondTo(collector, "js");
      collector.js();
      assertRespondTo(collector, "js");
    } finally {
      if (!rbModMethodDefined(Collector, "js")) {
        Collector.generateMethodForMime(":js");
      }
    }
  });

  it("does not register unknown mime types", () => {
    const collector = new MyCollector() as MyCollector & { unknown: () => void };
    expect(() => collector.unknown()).toThrow(NoMethodError);
  });

  it("generated methods call custom with arguments received", () => {
    const collector = new MyCollector() as MyCollector & {
      html: (...a: unknown[]) => unknown;
      text: (...a: unknown[]) => unknown;
      js: (...a: unknown[]) => unknown;
    };
    collector.html();
    collector.text("foo", { bar: "baz" });
    const block = (): string => "baz";
    collector.js("bar", block);

    expect(collector.responses[0]).toEqual([Mime.get(":html")!, [], null]);
    expect(collector.responses[1]).toEqual([Mime.get(":text")!, ["foo", { bar: "baz" }], null]);
    expect(collector.responses[2].slice(0, 2)).toEqual([Mime.get(":js")!, ["bar"]]);
    expect((collector.responses[2][2] as () => string)()).toBe("baz");
  });
});

class TestCollector {
  readonly calls: [string, unknown[]][] = [];
  custom(mime: MimeType, ...args: unknown[]): unknown {
    this.calls.push([symbolToS(mime.symbol!), args]);
    return `dispatched:${symbolToS(mime.symbol!)}`;
  }
}
include(TestCollector, Collector);

describe("AbstractController::Collector — trails-only Proxy edges", () => {
  it("dispatches per-MIME methods through custom()", () => {
    const c = new TestCollector() as TestCollector & {
      html: (...args: unknown[]) => unknown;
      json: (...args: unknown[]) => unknown;
    };
    expect(c.html(1, 2)).toBe("dispatched:html");
    expect(c.json("x")).toBe("dispatched:json");
    expect(c.calls).toEqual([
      ["html", [1, 2]],
      ["json", ["x"]],
    ]);
  });

  it("picks up MIME types registered AFTER construction", () => {
    const existing = new TestCollector() as TestCollector & { latefmt(x: string): unknown };
    MimeType.register("application/latefmt", ":latefmt");
    try {
      expect(typeof Collector.latefmt).toBe("function");
      expect(existing.latefmt("ok")).toBe("dispatched:latefmt");
      class LaterCollector {
        custom(mime: MimeType): unknown {
          return `dispatched:${symbolToS(mime.symbol!)}`;
        }
      }
      include(LaterCollector, Collector);
      const c = new LaterCollector() as LaterCollector & { latefmt(x: string): unknown };
      expect(c.latefmt("ok")).toBe("dispatched:latefmt");
    } finally {
      MimeType.unregister(":latefmt");
      delete Collector.latefmt;
    }
  });

  it("preserves real subclass properties and methods", () => {
    class WithState {
      counter = 0;
      bump(): number {
        return ++this.counter;
      }
      custom(_mime: MimeType): unknown {
        return null;
      }
    }
    include(WithState, Collector);
    const c = new WithState();
    expect(c.bump()).toBe(1);
    expect(c.bump()).toBe(2);
    expect(c.counter).toBe(2);
  });

  it("binds `this` inside custom() to the Proxy receiver, not the raw target", () => {
    class ThisChecker {
      seenThis: unknown;
      custom(_mime: MimeType): unknown {
        this.seenThis = this;
        return null;
      }
    }
    include(ThisChecker, Collector);
    const c = new ThisChecker() as ThisChecker & { html: () => unknown };
    c.custom(Mime.get(":html")!);
    const viaDirect = c.seenThis;
    c.seenThis = undefined;
    c.html();
    expect(c.seenThis).toBe(viaDirect);
  });

  it("is not assimilated by Promise.resolve (no synthesized `then`)", async () => {
    const c = new TestCollector();
    const resolved = await Promise.resolve(c);
    expect(resolved).toBe(c);
  });

  it("JSON.stringify does not trip the unknown-format thrower (toJSON is inert)", () => {
    const c = new TestCollector();
    expect(() => JSON.stringify(c)).not.toThrow();
  });

  it("util.inspect / logging does not trip the unknown-format thrower", () => {
    const c = new TestCollector();
    expect((c as unknown as { inspect?: unknown }).inspect).toBeUndefined();
    expect("inspect" in c).toBe(false);
  });

  it("shadows real properties even when they hold undefined", () => {
    class WithUndef {
      myFlag: string | undefined = undefined;
      custom(_mime: MimeType): unknown {
        return null;
      }
    }
    include(WithUndef, Collector);
    const c = new WithUndef();
    expect(c.myFlag).toBeUndefined();
  });

  it("has() responds true for both real props and registered MIME symbols", () => {
    const c = new TestCollector();
    expect("custom" in c).toBe(true);
    expect("html" in c).toBe(true);
    expect("bogusFormatXyz" in c).toBe(false);
  });
});

describe("AbstractController::Collector — the method_missing splice", () => {
  it("reaches method_missing with a module included after Collector", () => {
    class Late {
      custom(mime: MimeType): unknown {
        return mime;
      }
    }
    include(Late, Collector);
    include(Late, { extra: () => "extra" });
    const c = new Late() as Late & { extra(): string; unknown(): void; html(): unknown };
    expect(c.extra()).toBe("extra");
    expect(c.html()).toBe(Mime.get(":html")!);
    expect(() => c.unknown()).toThrow(NoMethodError);
  });

  it("reaches method_missing from a subclass, and including twice splices once", () => {
    class Sub extends MyCollector {}
    include(Sub, Collector);
    include(MyCollector, Collector);
    const c = new Sub() as Sub & { unknown(): void; html(): unknown };
    c.html();
    expect(c.responses[0][0]).toBe(Mime.get(":html")!);
    expect(() => c.unknown()).toThrow(NoMethodError);
    expect(c).toBeInstanceOf(MyCollector);
  });

  it("dispatches to a class's own methodMissing", () => {
    class Own {
      custom(): unknown {
        return null;
      }
      methodMissing(symbol: string): string {
        return `own:${symbol}`;
      }
    }
    include(Own, Collector);
    const c = new Own() as Own & { unknown(): string };
    expect(c.unknown()).toBe("own:unknown");
  });
});

describe("generateMethodForMime", () => {
  it("defines the method for a MIME symbol", () => {
    delete Collector.html;
    Collector.generateMethodForMime(":html");
    expect(Object.hasOwn(Collector, "html")).toBe(true);
  });

  it("defines the method for a MimeType instance", () => {
    delete Collector.json;
    Collector.generateMethodForMime(Mime.get(":json")!);
    expect(Object.hasOwn(Collector, "json")).toBe(true);
  });

  it("round-trips a multi-word MIME symbol registered later, and through method_missing", () => {
    MimeType.register("application/tablet-phone", ":tablet_phone");
    try {
      expect(Object.hasOwn(Collector, "tabletPhone")).toBe(true);
      const existing = new TestCollector() as TestCollector & { tabletPhone(): unknown };
      expect(existing.tabletPhone()).toBe("dispatched:tablet_phone");
      expect(methodMissing.call(existing, "tablet_phone")).toBe("dispatched:tablet_phone");
      class Later {
        custom(mime: MimeType): unknown {
          return `dispatched:${symbolToS(mime.symbol!)}`;
        }
      }
      include(Later, Collector);
      expect((new Later() as Later & { tabletPhone(): unknown }).tabletPhone()).toBe(
        "dispatched:tablet_phone",
      );
    } finally {
      MimeType.unregister(":tablet_phone");
      delete Collector.tabletPhone;
    }
  });
});
