import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SpanKind } from "@opentelemetry/api";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { DalliError } from "../lib/dalli.js";
import { Instrumentation } from "../lib/instrumentation.js";
import { isMemcachedConfigured, memcachedPersistent } from "./helper.js";

class MockSpan {
  name: string;
  attributes: { [key: string]: unknown };
  kind: number;

  constructor(name: string, { attributes, kind }: { attributes: object; kind: number }) {
    this.name = name;
    this.attributes = { ...attributes };
    this.kind = kind;
  }

  setAttribute(key: string, value: unknown) {
    this.attributes[key] = value;
  }

  setAttributes(attrs: object) {
    Object.assign(this.attributes, attrs);
  }

  recordException() {}
  setStatus() {}
  end() {}
}

class MockTracer {
  spans: MockSpan[] = [];

  startActiveSpan<T>(
    name: string,
    { attributes, kind }: { attributes: object; kind: number },
    block: (span: MockSpan) => T,
  ): T {
    const span = new MockSpan(name, { attributes, kind });
    this.spans.push(span);
    return block(span);
  }
}

const topLevel = TopLevel as { OpenTelemetry?: unknown };

function clearTracerCache() {
  Instrumentation._tracer = undefined;
}

function defineMockOpenTelemetry(): MockTracer {
  clearTracerCache();
  const mockTracer = new MockTracer();
  topLevel.OpenTelemetry = { trace: { getTracer: () => mockTracer } };
  return mockTracer;
}

function removeMockOpenTelemetry() {
  clearTracerCache();
  delete topLevel.OpenTelemetry;
}

describe("Dalli::Instrumentation", () => {
  beforeEach(removeMockOpenTelemetry);

  describe(".tracer", () => {
    it("returns nil when OpenTelemetry is not defined", () => {
      clearTracerCache();

      expect(topLevel.OpenTelemetry).toBeFalsy();
      expect(Instrumentation.tracer()).toBeNull();
    });
  });

  describe(".enabled?", () => {
    it("returns false when OpenTelemetry is not available", () => {
      clearTracerCache();

      expect(Instrumentation.isEnabled()).toBeFalsy();
    });
  });

  describe(".disable!", () => {
    it("causes .enabled? to return false", () => {
      Instrumentation.setTracer(new MockTracer());

      expect(Instrumentation.isEnabled()).toBeTruthy();

      Instrumentation.disableBang();

      expect(Instrumentation.isEnabled()).toBeFalsy();
    });
  });

  describe(".trace without OpenTelemetry", () => {
    it("yields the block and returns its result when tracing is disabled", () => {
      clearTracerCache();

      const result = Instrumentation.trace("test_operation", { "test.key": "value" }, () => {
        return "block result";
      });

      expect(result).toBe("block result");
    });

    it("propagates exceptions from the block", () => {
      clearTracerCache();

      expect(() =>
        Instrumentation.trace("test_operation", {}, () => {
          throw new RuntimeError("test error");
        }),
      ).toThrow(RuntimeError);
    });
  });

  describe("DEFAULT_ATTRIBUTES", () => {
    it("includes db.system.name set to memcached", () => {
      expect(Instrumentation.DEFAULT_ATTRIBUTES).toEqual({ "db.system.name": "memcached" });
    });

    it("is frozen", () => {
      expect(Object.isFrozen(Instrumentation.DEFAULT_ATTRIBUTES)).toBeTruthy();
    });
  });

  describe(".trace with mock OpenTelemetry", () => {
    let mockTracer: MockTracer;

    beforeEach(() => {
      mockTracer = defineMockOpenTelemetry();
    });

    afterEach(() => {
      removeMockOpenTelemetry();
    });

    it("returns true for enabled? when OpenTelemetry is available", () => {
      expect(Instrumentation.isEnabled()).toBeTruthy();
    });

    it("creates a span with correct name and attributes", () => {
      Instrumentation.trace("get", { "db.operation.name": "get" }, () => "result");

      expect(mockTracer.spans.length).toBe(1);
      const span = mockTracer.spans[0];

      expect(span.name).toBe("get");
      expect(span.attributes["db.system.name"]).toBe("memcached");
      expect(span.attributes["db.operation.name"]).toBe("get");
      expect(span.kind).toBe(SpanKind.CLIENT);
    });

    it("returns the block result", () => {
      const result = Instrumentation.trace("set", {}, () => "cached_value");

      expect(result).toBe("cached_value");
    });

    it("re-raises exceptions", () => {
      expect(() =>
        Instrumentation.trace("get", {}, () => {
          throw new DalliError("memcached error");
        }),
      ).toThrow(DalliError);
    });

    it("merges default attributes with provided attributes", () => {
      Instrumentation.trace("get_multi", { "custom.attr": "value" }, () => "result");

      const span = mockTracer.spans[0];

      expect(span.attributes["db.system.name"]).toBe("memcached");
      expect(span.attributes["custom.attr"]).toBe("value");
    });
  });

  describe(".trace_with_result with mock OpenTelemetry", () => {
    let mockTracer: MockTracer;

    beforeEach(() => {
      mockTracer = defineMockOpenTelemetry();
    });

    afterEach(() => {
      removeMockOpenTelemetry();
    });

    it("yields the span to the block", () => {
      let yieldedSpan: unknown = null;
      Instrumentation.traceWithResult("get_multi", {}, (span) => {
        yieldedSpan = span;
        return "result";
      });

      expect(yieldedSpan).toBe(mockTracer.spans[0]);
    });

    it("allows setting attributes on the span after execution", () => {
      Instrumentation.traceWithResult("get_multi", { "db.operation.name": "get_multi" }, (span) => {
        span!.setAttribute("db.memcached.hit_count", 5);
        span!.setAttribute("db.memcached.miss_count", 2);
        return "result";
      });

      const span = mockTracer.spans[0];

      expect(span.attributes["db.memcached.hit_count"]).toBe(5);
      expect(span.attributes["db.memcached.miss_count"]).toBe(2);
    });

    it("yields nil when tracing is disabled", () => {
      removeMockOpenTelemetry();

      let yieldedValue: unknown = ":not_set";
      const result = Instrumentation.traceWithResult("get_multi", {}, (span) => {
        yieldedValue = span;
        return "result";
      });

      expect(yieldedValue).toBeNull();
      expect(result).toBe("result");
    });
  });

  describe.skipIf(!isMemcachedConfigured)("client integration with mock OpenTelemetry", () => {
    let mockTracer: MockTracer;

    beforeEach(() => {
      mockTracer = defineMockOpenTelemetry();
    });

    afterEach(() => {
      removeMockOpenTelemetry();
    });

    describe("server.address and server.port attributes", () => {
      it("splits server.address and server.port for TCP servers", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("otel_test", "value");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["server.address"]).toBeTypeOf("string");
          expect(span.attributes["server.port"]).not.toBeNull();
          expect(span.attributes["server.port"]).toBeTypeOf("number");
          expect(span.attributes["server.address"]).not.toContain(":");
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::UNIX` is in `socket.rb`, and memjs connects over TCP only.
      it.skip("uses socket path for server.address on Unix sockets and omits server.port", () => {});
    });

    describe("db.query.text attribute", () => {
      it("includes full key text when otel_db_statement is :include", async () => {
        await memcachedPersistent({ otelDbStatement: "include" }, async (dc) => {
          await dc.set("mykey", "value");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["db.query.text"]).toBe("set mykey");
        });
      });

      it("obfuscates key when otel_db_statement is :obfuscate", async () => {
        await memcachedPersistent({ otelDbStatement: "obfuscate" }, async (dc) => {
          await dc.set("mykey", "value");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["db.query.text"]).toBe("set ?");
        });
      });

      it("omits db.query.text by default", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("mykey", "value");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["db.query.text"]).toBeUndefined();
        });
      });

      it("includes multiple keys for set_multi with :include", async () => {
        await memcachedPersistent({ otelDbStatement: "include" }, async (dc) => {
          await dc.setMulti({ key1: "v1", key2: "v2" });
          const span = mockTracer.spans.at(-1)!;
          const text = span.attributes["db.query.text"];
          expect(text).toContain("set_multi");
          expect(text).toContain("key1");
          expect(text).toContain("key2");
        });
      });

      it("includes keys for get_multi with :include", async () => {
        await memcachedPersistent({ otelDbStatement: "include" }, async (dc) => {
          await dc.set("gm1", "v1");
          await dc.set("gm2", "v2");
          mockTracer.spans.length = 0;

          await dc.getMulti("gm1", "gm2");

          const span = mockTracer.spans[0];
          const text = span.attributes["db.query.text"];

          expect(text).toContain("get_multi");
          expect(text).toContain("gm1");
          expect(text).toContain("gm2");
        });
      });

      it("includes keys for delete_multi with :include", async () => {
        await memcachedPersistent({ otelDbStatement: "include" }, async (dc) => {
          await dc.set("dm1", "v1");
          await dc.set("dm2", "v2");
          mockTracer.spans.length = 0;
          await dc.deleteMulti(["dm1", "dm2"]);
          const span = mockTracer.spans.at(-1)!;
          const text = span.attributes["db.query.text"];
          expect(text).toContain("delete_multi");
          expect(text).toContain("dm1");
          expect(text).toContain("dm2");
        });
      });
    });

    describe("peer.service attribute", () => {
      it("includes peer.service when otel_peer_service is configured", async () => {
        await memcachedPersistent({ otelPeerService: "my-cache" }, async (dc) => {
          await dc.set("ps_test", "value");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["peer.service"]).toBe("my-cache");
        });
      });

      it("omits peer.service by default", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("ps_test", "value");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["peer.service"]).toBeUndefined();
        });
      });
    });

    describe("get_with_metadata includes server attributes", () => {
      it("includes server.address and server.port", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("meta_test", "value");
          mockTracer.spans.length = 0;

          await dc.getWithMetadata("meta_test");

          const span = mockTracer.spans.at(-1)!;

          expect(span.name).toBe("get_with_metadata");
          expect(span.attributes["db.operation.name"]).toBe("get_with_metadata");
          expect(span.attributes["server.address"] ?? null).not.toBeNull();
          expect(span.attributes["server.port"] ?? null).not.toBeNull();
        });
      });
    });

    describe("fetch_with_lock includes server attributes", () => {
      it("includes server.address and server.port", async () => {
        await memcachedPersistent({}, async (dc) => {
          mockTracer.spans.length = 0;

          await dc.fetchWithLock("lock_test", { ttl: 300, lockTtl: 30 }, () => "computed");

          const span = mockTracer.spans[0];

          expect(span.name).toBe("fetch_with_lock");
          expect(span.attributes["db.operation.name"]).toBe("fetch_with_lock");
          expect(span.attributes["server.address"] ?? null).not.toBeNull();
          expect(span.attributes["server.port"] ?? null).not.toBeNull();
        });
      });
    });

    describe("stable semantic convention attribute names", () => {
      it("uses db.operation.name instead of db.operation", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.get("nonexistent");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["db.operation.name"]).toBe("get");
          expect(span.attributes["db.operation"]).toBeUndefined();
        });
      });

      it("uses db.system.name instead of db.system", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.get("nonexistent");

          const span = mockTracer.spans.at(-1)!;

          expect(span.attributes["db.system.name"]).toBe("memcached");
          expect(span.attributes["db.system"]).toBeUndefined();
        });
      });
    });
  });
});
