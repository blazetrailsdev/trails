import { describe, it } from "vitest";
import { assertEqual, assertMatch } from "@blazetrails/activesupport/testing/assertions";
import { SSE } from "../../../lib/action-controller/metal/live.js";
import "../../support/abstract-unit.js";

describe("SSEPerformWriteTest", () => {
  class FakeStream {
    readonly writes: string[] = [];

    write(chunk: string): unknown {
      return this.writes.push(chunk);
    }

    close(): void {}
  }

  it("single underlying write with options and object payload", async () => {
    const stream = new FakeStream();
    const sse = new SSE(stream, { event: "base", retry: 100 });

    await sse.write({ name: "John" }, { id: 123, event: "override", retry: 500 });

    assertEqual(1, stream.writes.length, "Expected exactly one underlying write call");
    const payload = stream.writes[0];

    assertMatch(/event: override/, payload);
    assertMatch(/retry: 500/, payload);
    assertMatch(/id: 123/, payload);
    assertMatch(/data: {"name":"John"}/, payload);
    assertMatch(/\n\n$/, payload, "Payload should terminate with a blank line per SSE spec");
  });

  it("single underlying write with preencoded string", async () => {
    const stream = new FakeStream();
    const sse = new SSE(stream);

    await sse.write('{"a":1}');

    assertEqual(1, stream.writes.length);
    assertMatch(/data: {"a":1}/, stream.writes[0]);
  });

  it("single underlying write with multiline string", async () => {
    const stream = new FakeStream();
    const sse = new SSE(stream);

    await sse.write("line1\nline2", { event: "multi" });

    assertEqual(1, stream.writes.length);
    const payload = stream.writes[0];
    assertMatch(/event: multi/, payload);
    assertMatch(/data: line1/, payload);
    assertMatch(/data: line2/, payload);
  });

  it("number of underlying writes matches number of sse writes", async () => {
    const stream = new FakeStream();
    const sse = new SSE(stream);

    await sse.write({ a: 1 });
    await sse.write({ b: 2, id: 10 });
    await sse.write({ c: 3 }, { event: "evt", retry: 2500 });

    assertEqual(3, stream.writes.length, "Each SSE#write should map to exactly one stream.write");
  });
});
