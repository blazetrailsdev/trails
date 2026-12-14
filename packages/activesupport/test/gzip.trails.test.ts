import { b } from "@blazetrails/ruby-compat/string/b";
import { describe, it, expect } from "vitest";
import { Gzip, Stream } from "../lib/gzip.js";

describe("GzipTest", () => {
  it("stream supports write, read, and rewind", () => {
    const stream = new Stream();
    stream.write("hello ");
    stream.write("world");
    stream.rewind();

    expect(stream.read()).toEqual(b("hello world"));
    expect(stream.string()).toEqual(b("hello world"));
  });

  it("decompress answers UTF-8 text", () => {
    expect(Gzip.decompress(Gzip.compress("Mäßig ✓"))).toBe("Mäßig ✓");
  });

  it("stream close rewinds instead of closing", () => {
    const stream = new Stream();
    stream.write("compress me!");
    stream.close();

    expect(stream.isClosed()).toBe(false);
    expect(stream.read()).toEqual(b("compress me!"));
  });
});
