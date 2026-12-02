import { describe, expect, it } from "vitest";
import { StringIO } from "@blazetrails/ruby-compat";
import { Buffer } from "../lib/index.js";

describe("MessagePack::Buffer", () => {
  it("to_a returns its chunks and ensure_readable feeds from its io", () => {
    const b = new Buffer().append("a".repeat(600 * 1024)).append("short");
    expect(b.toA().map((chunk) => chunk.length)).toEqual([600 * 1024, 5]);
    const fed = new Buffer(new StringIO("short"));
    expect([fed.ensureReadable(5), fed.toA().length]).toEqual([true, 1]);
  });

  it("ensure_writable flushes to its io when the tail is short and writes nothing", () => {
    const io = new StringIO();
    const flushed = new Buffer(io);
    flushed.write("abc");
    flushed.ensureWritable(8192);
    expect([io.string(), flushed.size()]).toEqual(["abc", 0]);

    const kept = new Buffer();
    kept.write("abc");
    kept.ensureWritable(1);
    kept.ensureWritable(8192);
    kept.write("d");
    expect(new TextDecoder().decode(kept.toStr())).toBe("abcd");
  });
});
