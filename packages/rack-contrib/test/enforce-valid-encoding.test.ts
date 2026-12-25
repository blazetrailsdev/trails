import { Lint, MockRequest, Utils } from "@blazetrails/rack";
import { bytes } from "@blazetrails/ruby-compat/string/bytes";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { isValidEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { beforeEach, describe, expect, it } from "vitest";
import { EnforceValidEncoding } from "../lib/contrib/enforce-valid-encoding.js";

const VALID_PATH = "h%C3%A4ll%C3%B2";
const INVALID_PATH = "/%D1%A1%D4%F1%D7%A2%B2%E1%D3%C3%BB%A7%C3%FB";

describe("Rack::EnforceValidEncoding", () => {
  let app: Lint;

  beforeEach(() => {
    app = new Lint(
      new EnforceValidEncoding(async (_env) => [
        200,
        { "content-type": "text/plain" },
        ["Hello World"],
      ]),
    );
  });

  describe("contstant assertions", () => {
    it("INVALID_PATH should not be a valid UTF-8 string when decoded", () => {
      expect(isValidEncoding(Uint8Array.from(bytes(Utils.unescape(INVALID_PATH))), "UTF-8")).toBe(
        false,
      );
    });

    it("VALID_PATH should be valid when decoded", () => {
      expect(isValidEncoding(Uint8Array.from(bytes(Utils.unescape(VALID_PATH))), "UTF-8")).toBe(
        true,
      );
    });
  });

  it("should accept a request with a correctly encoded path", async () => {
    const response = await new MockRequest(app).get(VALID_PATH);
    expect(response.body).toBe("Hello World");
    expect(response.status).toBe(200);
  });

  it("should reject a request with a poorly encoded path", async () => {
    const response = await new MockRequest(app).get(INVALID_PATH);
    expect(response.status).toBe(400);
  });

  it("should accept a request with a correctly encoded query string", async () => {
    const response = await new MockRequest(app).get("/", { QUERY_STRING: VALID_PATH });
    expect(response.body).toBe("Hello World");
    expect(response.status).toBe(200);
  });

  it("should reject a request with a poorly encoded query string", async () => {
    const response = await new MockRequest(app).get("/", { QUERY_STRING: INVALID_PATH });
    expect(response.status).toBe(400);
  });

  it("should reject a request containing malformed multibyte characters", async () => {
    const response = await new MockRequest(app).get("/", {
      QUERY_STRING: Uint8Array.from(bytes(Utils.unescape(INVALID_PATH, Encoding.ASCII_8BIT))),
    });
    expect(response.status).toBe(400);
  });
});
