import { get, lastResponse } from "./spec-helper.js";
import { describe, expect, it } from "vitest";

describe("Minitest::Spec", () => {
  it("must allow ok requests", async () => {
    await get("/", {}, { REMOTE_ADDR: "127.0.0.1" });

    expect(lastResponse().status).toEqual(200);
    expect(lastResponse().body).toEqual("Hello World");
  });
});
