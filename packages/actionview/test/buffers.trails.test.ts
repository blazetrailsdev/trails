import { describe, expect, it } from "vitest";
import { htmlSafe, isHtmlSafe, SafeBuffer } from "@blazetrails/activesupport";
import {
  OutputBuffer,
  RawOutputBuffer,
  RawStreamingBuffer,
  StreamingBuffer,
} from "../lib/buffers.js";

describe("OutputBuffer", () => {
  it("initializes from a string", () => {
    const buf = new OutputBuffer("hello");
    expect(buf.toStr()).toBe("hello");
    expect(buf.length).toBe(5);
  });

  it("initializes from a SafeBuffer", () => {
    const buf = new OutputBuffer(htmlSafe("<b>hi</b>"));
    expect(buf.toStr()).toBe("<b>hi</b>");
  });

  it("calls toString on values via concat (number example from Rails docs)", () => {
    const buf = new OutputBuffer("hello");
    buf.append(5);
    expect(buf.toStr()).toBe("hello5");
  });

  it("escapes unsafe strings on concat", () => {
    const buf = new OutputBuffer();
    buf.append("<script>");
    expect(buf.toStr()).toBe("&lt;script&gt;");
  });

  it("does not escape SafeBuffer values on concat", () => {
    const buf = new OutputBuffer();
    buf.append(htmlSafe("<b>bold</b>"));
    expect(buf.toStr()).toBe("<b>bold</b>");
  });

  it("skips nil/undefined on concat", () => {
    const buf = new OutputBuffer("x");
    buf.append(null);
    buf.append(undefined);
    expect(buf.toStr()).toBe("x");
  });

  it("safeConcat bypasses escaping", () => {
    const buf = new OutputBuffer();
    buf.safeAppend("<b>unsafe</b>");
    expect(buf.toStr()).toBe("<b>unsafe</b>");
  });

  it("safeConcat throws on nil (Rails parity)", () => {
    expect(() => new OutputBuffer().safeAppend(null)).toThrow(TypeError);
    expect(() => new OutputBuffer().safeAppend(undefined)).toThrow(TypeError);
  });

  it("keeps a write that outlives its capture block out of the page", async () => {
    const buf = new OutputBuffer("page:");
    let late!: Promise<void>;
    await buf.capture(() => {
      late = new Promise<void>((resolve) => setTimeout(resolve, 5)).then(() => {
        buf.append("LEAK");
      });
    });
    await late;
    expect(buf.toStr()).toBe("page:");
  });

  it("append is the primary method name (emitter parity)", () => {
    const buf = new OutputBuffer();
    buf.append("hello");
    buf.append(htmlSafe(" <b>world</b>"));
    expect(buf.toStr()).toBe("hello <b>world</b>");
  });

  it("safeAppend is the primary method name (emitter parity)", () => {
    const buf = new OutputBuffer();
    buf.safeAppend("<b>safe</b>");
    expect(buf.toStr()).toBe("<b>safe</b>");
  });

  it("concat/safeConcat are deprecated aliases for append/safeAppend", () => {
    const buf = new OutputBuffer();
    buf.concat("<x>");
    expect(buf.toStr()).toBe("&lt;x&gt;");
    buf.safeConcat("<y>");
    expect(buf.toStr()).toBe("&lt;x&gt;<y>");
  });

  it("htmlSafe getter returns true (duck-typed parity with SafeBuffer)", () => {
    expect(new OutputBuffer().htmlSafe).toBe(true);
  });

  it("isHtmlSafe recognizes OutputBuffer via duck-typed htmlSafe getter", () => {
    expect(isHtmlSafe(new OutputBuffer("hello"))).toBe(true);
  });

  it("safeBuffer.concat(safeBuffer) instanceof SafeBuffer preserves html-safety", () => {
    const a = htmlSafe("foo");
    const b = htmlSafe("bar");
    const result = a.concat(b);
    expect(result).toBeInstanceOf(SafeBuffer);
    expect(result.htmlSafe).toBe(true);
    expect(result.toString()).toBe("foobar");
  });

  it("safeExprAppend skips nil and appends raw otherwise", () => {
    const buf = new OutputBuffer("x");
    buf.safeExprAppend(null);
    buf.safeExprAppend(undefined);
    expect(buf.toStr()).toBe("x");
    buf.safeExprAppend("<b>");
    expect(buf.toStr()).toBe("x<b>");
  });

  it("safeExprAppend appends the value's to_s", () => {
    const buf = new OutputBuffer();
    buf.safeExprAppend(new Number(8.0));
    buf.safeExprAppend(" ");
    buf.safeExprAppend(8.12);
    buf.safeExprAppend(" ");
    buf.safeExprAppend([1, "a"]);
    expect(buf.toStr()).toBe('8.0 8.12 [1, "a"]');
  });

  it("rawBuffer getter exposes underlying string", () => {
    const buf = new OutputBuffer("hello");
    expect(buf.rawBuffer).toBe("hello");
  });

  it("toString returns a SafeBuffer", () => {
    const buf = new OutputBuffer("hi");
    const s = buf.toString();
    expect(s).toBeInstanceOf(SafeBuffer);
    expect(s.htmlSafe).toBe(true);
    expect(s.toString()).toBe("hi");
  });

  it("isHtmlSafe always returns true", () => {
    expect(isHtmlSafe(new OutputBuffer())).toBe(true);
  });

  it("isEmpty/isBlank reflect underlying buffer", () => {
    expect(new OutputBuffer().isEmpty()).toBe(true);
    expect(new OutputBuffer("   ").isBlank()).toBe(true);
    expect(new OutputBuffer("x").isBlank()).toBe(false);
  });

  it("capture swaps the buffer and restores it", async () => {
    const buf = new OutputBuffer("before-");
    const captured = await buf.capture(() => {
      buf.append("inside");
    });
    expect(captured.toString()).toBe("inside");
    expect(captured.htmlSafe).toBe(true);
    expect(buf.toStr()).toBe("before-");
  });

  it("capture restores the buffer when the callback throws", async () => {
    const buf = new OutputBuffer("kept");
    await expect(
      buf.capture(() => {
        buf.append("lost");
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(buf.toStr()).toBe("kept");
  });

  it("raises instead of stringifying a thenable on every append path", () => {
    const buf = new OutputBuffer("kept");
    const pending = Promise.resolve("late");
    expect(() => buf.append(pending)).toThrow(TypeError);
    expect(() => buf.safeExprAppend(pending)).toThrow(TypeError);
    expect(() => buf.safeAppend(pending)).toThrow(TypeError);
    expect(() => buf.raw().append(pending)).toThrow(TypeError);
    expect(buf.toStr()).toBe("kept");

    const chunks: string[] = [];
    const streaming = new StreamingBuffer((chunk) => chunks.push(chunk));
    expect(() => streaming.append(pending)).toThrow(TypeError);
    expect(() => streaming.safeAppend(pending)).toThrow(TypeError);
    expect(() => streaming.raw().append(pending)).toThrow(TypeError);
    expect(chunks).toEqual([]);
  });

  it("equals compares raw contents and type", () => {
    expect(new OutputBuffer("a").equals(new OutputBuffer("a"))).toBe(true);
    expect(new OutputBuffer("a").equals(new OutputBuffer("b"))).toBe(false);
    expect(new OutputBuffer("a").equals("a")).toBe(false);
  });
});

describe("OutputBuffer#capture across awaits", () => {
  it("keeps a pending async capture's writes out of a sibling write", async () => {
    const buf = new OutputBuffer("[");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const pending = buf.capture(async () => {
      buf.append("a");
      await gate;
      buf.append("b");
    });
    buf.append("x");
    release();
    expect((await pending).toString()).toBe("ab");
    buf.append("]");
    expect(buf.toStr()).toBe("[x]");
  });

  it("keeps two concurrent captures apart", async () => {
    const buf = new OutputBuffer();
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
    const [one, two] = await Promise.all([
      buf.capture(async () => {
        buf.append("1");
        await tick();
        buf.append("1");
      }),
      buf.capture(async () => {
        buf.append("2");
        await tick();
        buf.append("2");
      }),
    ]);
    expect([one.toString(), two.toString()]).toEqual(["11", "22"]);
    expect(buf.toStr()).toBe("");
  });

  it("captures a nested capture's write into its own block only", async () => {
    const buf = new OutputBuffer();
    const outer = await buf.capture(async () => {
      buf.append("o");
      const inner = await buf.capture(async () => {
        await Promise.resolve();
        buf.append("i");
      });
      buf.append(inner);
    });
    expect(outer.toString()).toBe("oi");
  });
});

describe("RawOutputBuffer", () => {
  it("appends to the wrapped buffer without escaping", () => {
    const buf = new OutputBuffer();
    const raw = buf.raw();
    expect(raw).toBeInstanceOf(RawOutputBuffer);
    raw.append("<unsafe>");
    expect(buf.toStr()).toBe("<unsafe>");
  });

  it("skips nil values", () => {
    const buf = new OutputBuffer("x");
    buf.raw().append(null);
    expect(buf.toStr()).toBe("x");
  });

  it("raw() returns self", () => {
    const raw = new OutputBuffer().raw();
    expect(raw.raw()).toBe(raw);
  });
});

describe("StreamingBuffer", () => {
  it("restores the page sink after concurrent captures", async () => {
    const chunks: string[] = [];
    const buf = new StreamingBuffer((v) => chunks.push(v));
    const [one, two] = await Promise.all([
      buf.capture(() => buf.safeAppend("1")),
      buf.capture(() => buf.safeAppend("2")),
    ]);
    buf.safeAppend("after");
    expect([one.toString(), two.toString()]).toEqual(["1", "2"]);
    expect(chunks).toEqual(["after"]);
  });

  it("streams concat through the block, escaping unsafe values", () => {
    const chunks: string[] = [];
    const buf = new StreamingBuffer((v) => chunks.push(v));
    buf.append("<unsafe>");
    buf.append(htmlSafe("<safe>"));
    expect(chunks).toEqual(["&lt;unsafe&gt;", "<safe>"]);
  });

  it("safeConcat bypasses escaping", () => {
    const chunks: string[] = [];
    new StreamingBuffer((v) => chunks.push(v)).safeAppend("<x>");
    expect(chunks).toEqual(["<x>"]);
  });

  it("concat passes nil through as empty string (Rails parity)", () => {
    const chunks: string[] = [];
    new StreamingBuffer((v) => chunks.push(v)).append(null);
    expect(chunks).toEqual([""]);
  });

  it("safeConcat passes nil through as empty string (Rails parity)", () => {
    const chunks: string[] = [];
    const buf = new StreamingBuffer((v) => chunks.push(v));
    buf.safeAppend(null);
    buf.safeAppend(undefined);
    expect(chunks).toEqual(["", ""]);
  });

  it("concat/safeConcat accept an OutputBuffer without throwing", () => {
    const chunks: string[] = [];
    const buf = new StreamingBuffer((v) => chunks.push(v));
    const ob = new OutputBuffer("<x>");
    buf.append(ob);
    buf.safeAppend(ob);
    expect(chunks).toEqual(["<x>", "<x>"]);
  });

  it("capture swaps the sink and restores it", async () => {
    const chunks: string[] = [];
    const buf = new StreamingBuffer((v) => chunks.push(v));
    const captured = await buf.capture(() => buf.safeAppend("inside"));
    expect(captured).toBeInstanceOf(SafeBuffer);
    expect(captured.toString()).toBe("inside");
    expect(chunks).toEqual([]);
    buf.safeAppend("after");
    expect(chunks).toEqual(["after"]);
  });

  it("htmlSafe getter reports safe (emitter parity)", () => {
    const buf = new StreamingBuffer(() => {});
    expect(buf.htmlSafe).toBe(true);
    expect(isHtmlSafe(buf)).toBe(true);
  });

  it("exposes block via reader", () => {
    const block = () => {};
    expect(new StreamingBuffer(block).block).toBe(block);
  });
});

describe("RawStreamingBuffer", () => {
  it("writes through without escaping", () => {
    const chunks: string[] = [];
    const buf = new StreamingBuffer((v) => chunks.push(v));
    const raw = buf.raw();
    expect(raw).toBeInstanceOf(RawStreamingBuffer);
    raw.append("<unsafe>");
    expect(chunks).toEqual(["<unsafe>"]);
  });

  it("skips nil values", () => {
    const chunks: string[] = [];
    new StreamingBuffer((v) => chunks.push(v)).raw().append(null);
    expect(chunks).toEqual([]);
  });

  it("raw() returns self", () => {
    const raw = new StreamingBuffer(() => {}).raw();
    expect(raw.raw()).toBe(raw);
  });
});

describe("a raw buffer writes a value's to_s", () => {
  it.each([
    [Symbol.for("a"), "a"],
    [65, "65"],
  ])("%s", (value, expected) => {
    const buf = new OutputBuffer();
    buf.raw().append(value);
    expect(buf.toStr()).toBe(expected);
    const chunks: string[] = [];
    new StreamingBuffer((v) => chunks.push(v)).raw().append(value);
    expect(chunks).toEqual([expected]);
  });
});
