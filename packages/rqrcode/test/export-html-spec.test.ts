import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { QRCode } from "../lib/rqrcode.js";
import { AS_HTML } from "./data.js";

describe("Export::HTML", () => {
  it("must respond_to html", () => {
    expect(new QRCode("html")).toRespondTo("asHtml");
  });

  it("must export to html", () => {
    expect(new QRCode("html").asHtml()).toEqual(AS_HTML);
  });
});
