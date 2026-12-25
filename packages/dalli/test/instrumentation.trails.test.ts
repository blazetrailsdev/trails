import "./helper.js";
import { SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dalli, DalliError } from "../lib/dalli.js";
import { Client } from "../lib/client.js";
import { Instrumentation } from "../lib/instrumentation.js";
import { VERSION } from "../lib/version.js";
import { fakeMemcached, rawHit } from "./utils/memcached-mock.js";

describe("Dalli::Instrumentation over @opentelemetry/api", () => {
  const exporter = new InMemorySpanExporter();

  beforeEach(async () => {
    await Dalli.loadPath["@opentelemetry/api"]();
    const spanProcessors = [new SimpleSpanProcessor(exporter)];
    trace.setGlobalTracerProvider(new BasicTracerProvider({ spanProcessors }));
    Instrumentation._tracer = undefined;
  });

  afterEach(() => {
    trace.disable();
    exporter.reset();
    Instrumentation._tracer = undefined;
  });

  it("exports a client span once the block's promise settles", async () => {
    let resolve = (_: string) => {};
    const promise = new Promise<string>((res) => (resolve = res));
    const result = Instrumentation.trace("get", { "db.operation.name": "get" }, () => promise);
    expect(exporter.getFinishedSpans()).toEqual([]);
    resolve("value");
    expect(await result).toBe("value");

    const [span] = exporter.getFinishedSpans();
    expect(span.name).toBe("get");
    expect(span.kind).toBe(SpanKind.CLIENT);
    expect(span.attributes).toEqual({ "db.system.name": "memcached", "db.operation.name": "get" });
    expect(span.instrumentationScope).toMatchObject({ name: "dalli", version: VERSION });
  });

  it("records what the block raises and marks the span as an error", async () => {
    const raise = () => {
      throw new DalliError("boom");
    };
    expect(() => Instrumentation.trace("get", {}, raise)).toThrow("boom");
    await expect(Instrumentation.traceWithResult("get", {}, async () => raise())).rejects.toThrow(
      "boom",
    );

    const spans = exporter.getFinishedSpans();
    expect(spans).toHaveLength(2);
    const message = "Unhandled exception of type: Dalli::DalliError";
    for (const { status, events } of spans) {
      expect(status).toEqual({ code: SpanStatusCode.ERROR, message });
      expect(events.map(({ name }) => name)).toEqual(["exception"]);
    }
  });

  it("traces a client's get_multi with its hits, and nothing once disabled", async () => {
    const { address } = await fakeMemcached((socket, request) => {
      if (request.key !== "c") socket.write(rawHit(request, "1"));
    });
    const dc = new Client(address);

    await dc.getMulti("a", "b", "c");
    expect(exporter.getFinishedSpans()[0].attributes).toMatchObject({
      "db.memcached.hit_count": 2,
      "db.memcached.miss_count": 1,
    });

    exporter.reset();
    Instrumentation.disableBang();
    await dc.getMulti("a", "b", "c");
    expect(exporter.getFinishedSpans()).toEqual([]);
    await dc.close();
  });
});
