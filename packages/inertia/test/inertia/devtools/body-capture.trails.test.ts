import type { Request } from "@blazetrails/actionpack";
import { describe, expect, it } from "vitest";
import { BodyCapture } from "../../../lib/devtools/body-capture.js";
import "../../test-helper.js";

describe("InertiaRails::Devtools::BodyCapture", () => {
  const requestBody = (rawPost: string | Uint8Array) =>
    new BodyCapture(
      {
        requestMethod: "POST",
        isInertia: () => true,
        contentMimeType: { toSym: () => ":json" },
        rawPost,
      } as unknown as Request,
      { controller: null },
    ).requestBody();

  it("omits a raw body whose bytes are not valid UTF-8", () => {
    const invalid = Uint8Array.from([...new TextEncoder().encode('{"name":"'), 0xff, 0x22, 0x7d]);

    expect(requestBody(invalid)).toEqual({ status: "omitted", reason: "unserializable" });
    expect(requestBody('{"name":"\udcff"}')).toEqual({
      status: "omitted",
      reason: "unserializable",
    });
  });

  it("measures the raw body in bytes", () => {
    const value = "\u00e9".repeat(BodyCapture.RAW_BODY_LIMIT / 2);

    expect(requestBody(JSON.stringify({ value }))).toEqual({
      status: "omitted",
      reason: "too-large",
    });
  });
});
