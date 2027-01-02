import { hashAref } from "@blazetrails/ruby-compat/hash";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { describe, it, expect } from "vitest";
import { BodyProxy } from "../lib/body-proxy.js";
import { ContentLength } from "../lib/content-length.js";
import { MockRequest } from "../lib/mock-request.js";
import { MockResponse } from "../lib/mock-response.js";
import { Response } from "../lib/response.js";

const bytes = Uint8Array.from([0x00, 0x80, 0xe2, 0xff, 0x41]);

it("appends a byte chunk to the body one character per byte", async () => {
  const response = await MockResponse.new(200, {}, [bytes, "ok"]);

  expect(response.body).toBe("\u0000\u0080âÿAok");
});

it("keeps what a streaming body wrote before it raised", async () => {
  const response = await MockResponse.new(200, {}, (stream: StringIO) => {
    stream.write("partial");
    throw new Error("raised");
  });

  expect(() => response.body).toThrow("raised");
  expect(response.body).toBe("partial");
});

it("Rack::ContentLength counts a byte chunk by its bytes", async () => {
  const app = new ContentLength(async () => [200, {}, [bytes, "—"]]);

  expect(hashAref((await app.call({}))[1], "content-length")).toBe("8");
});

describe("a body whose close is async", () => {
  const proxy = () => {
    const state = { closed: false };
    const body = new BodyProxy(
      { each: (block: (chunk: string) => void) => block("ok") },
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        state.closed = true;
      },
    );
    return { state, body };
  };

  it("has closed when MockResponse.new answers", async () => {
    const { state, body } = proxy();
    const response = await MockResponse.new(200, {}, body);

    expect([response.body, state.closed]).toEqual(["ok", true]);
  });

  it("has closed when MockRequest answers", async () => {
    const { state, body } = proxy();
    const response = await new MockRequest(async () => [200, {}, body]).get("/");

    expect([response.body, state.closed]).toEqual(["ok", true]);
  });

  it("is waited on through Response#close", async () => {
    const { state, body } = proxy();
    await new Response(body).close();

    expect(state.closed).toBe(true);
  });

  it.each([
    ["finish", 204, (response: Response) => response.finish()],
    ["write", 200, (response: Response) => response.write("more")],
  ])("raises from Response#%s, which cannot wait", (name, status, send) => {
    const { body } = proxy();

    expect(() => send(new Response(body, status))).toThrow(
      `Rack::Response#${name} cannot wait for a body whose each or close is async`,
    );
  });

  it("raises from MockResponse#body for a streaming body", async () => {
    const body = Object.assign((stream: StringIO) => void stream.write("ok"), {
      close: async () => {},
    });
    const response = await MockResponse.new(200, {}, body);

    expect(() => response.body).toThrow("Rack::MockResponse#body cannot wait");
    expect(response.body).toBe("ok");
  });
});
