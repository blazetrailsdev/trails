import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { QRCode } from "../lib/rqrcode.js";
import { AS_ANSI } from "./data.js";

describe("Export::ANSI", () => {
  it("must respond_to ansi", () => {
    expect(new QRCode("x")).toRespondTo("asAnsi");
  });

  it("must export to ansi", () => {
    expect(new QRCode("ansi").asAnsi()).toEqual(AS_ANSI);
  });
});
