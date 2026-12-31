import { describe, expect, it } from "vitest";
import { RackBody, Response } from "../../../lib/action-dispatch/http/response.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { bytes } from "@blazetrails/ruby-compat/string/bytes";

describe("ActionDispatch::Response#location", () => {
  it("is nil when no Location header is set, as Rack's get_header answers", async () => {
    const response = await Response.new();
    expect(response.location).toBeUndefined();
    response.location = "http://example.com/";
    expect(response.location).toBe("http://example.com/");
  });
});

describe("ActionDispatch::Response#body=", () => {
  it("keeps a binary String as one body part", async () => {
    const bytes = Buffer.from([0x89, 0x00, 0xff, 0xc3, 0x28]);
    const response = await Response.new();
    await response.setBody(bytes);
    expect(response.bodyParts()).toEqual([bytes]);
  });
});

describe("ActionDispatch::Response::Buffer#body", () => {
  it("appends a binary String chunk byte for byte", async () => {
    const response = await Response.new();
    await response.setBody(Buffer.from([0x89, 0x50, 0xff, 0xc3, 0x28]));
    expect(bytes(response.body as string)).toEqual([0x89, 0x50, 0xff, 0xc3, 0x28]);
  });
});

describe("ActionDispatch::Response::Buffer#to_ary", () => {
  it("answers the Array buffer itself", async () => {
    const response = await Response.new(200, {}, ["a", "b"]);
    expect((response.toA()[2] as RackBody).toAry()).toEqual(["a", "b"]);
  });
});

describe("ActionDispatch::Response::RackBody#call", () => {
  it("forwards a hijacked stream unchanged, as Rails' call(*arguments, &block) does", async () => {
    const response = await Response.new();
    const received: unknown[][] = [];
    response.stream = {
      toPath: () => "",
      call: (...args: unknown[]) => received.push(args),
    } as typeof response.stream;
    const stream = { write() {} };
    (response.toA()[2] as RackBody).call(stream);
    expect(received).toEqual([[stream]]);
  });
});

describe("ActionDispatch::Response::RackBody#each", () => {
  it("passes its block through to Response#each", async () => {
    const response = await Response.new(200, {}, ["a", "b"]);
    const parts: unknown[] = [];
    (response.toA()[2] as RackBody).each((part: unknown) => parts.push(part));
    expect(parts).toEqual(["a", "b"]);
    expect(response.isSent).toBe(true);
  });
});

describe("ActionDispatch::Response::Buffer#write", () => {
  it("dups a Uint8Array chunk so a later mutation of the caller's buffer is not seen", async () => {
    const response = await Response.create();
    response.request = Request.empty();
    const stream = response.stream as { write(s: Uint8Array): number; close(): void };
    const chunk = new TextEncoder().encode("Ho");
    expect(stream.write(chunk)).toBe(2);
    chunk.set(new TextEncoder().encode("Xx"));
    stream.close();
    expect(response.body).toBe("Ho");
  });
});
