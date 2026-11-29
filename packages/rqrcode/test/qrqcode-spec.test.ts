import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { QRCode as CoreQRCode } from "@blazetrails/rqrcode-core";
import { QRCode } from "../lib/rqrcode.js";
import { AS_BASIC } from "./data.js";

describe("RQRCode", () => {
  it("must provide a custom to_s", () => {
    const qr = new QRCode("http://kyan.com", { size: 3 });
    expect(qr.toString().slice(0, 51)).toEqual(
      "xxxxxxx   x x  xxx    xxxxxxx\nx     x  xxxxx  x x  ",
    );
    expect(qr.toString({ dark: "q", light: "n" }).slice(0, 37)).toEqual(
      "qqqqqqqnnnqnqnnqqqnnnnqqqqqqq\nqnnnnnq",
    );
    expect(qr.toString({ dark: "@" }).slice(0, 22)).toEqual("@@@@@@@   @ @  @@@    ");
  });

  it("must expose the core qrcode", () => {
    expect(new QRCode("svg").qrcode).toBeExactInstanceOf(CoreQRCode);
  });

  it("should do a basic render", () => {
    const qr = new QRCode("http://kyan.com");
    let str = "";

    qr.qrcode.modules.forEach((row) => {
      row.forEach((col) => {
        str += col ? "X" : "O";
      });

      str += "\n";
    });

    expect(str).toEqual(AS_BASIC);
  });

  it('should do a basic render using old "modules" interface', () => {
    const qr = new QRCode("http://kyan.com");
    let str = "";

    qr.modules.forEach((row) => {
      row.forEach((col) => {
        str += col ? "X" : "O";
      });

      str += "\n";
    });

    expect(str).toEqual(AS_BASIC);
  });

  it("should pass options to rqrcode_core", () => {
    const options = {
      size: 5,
      mode: "alphanumeric",
    };

    const qr = new QRCode("QRCODE", options);

    expect(qr.qrcode.mode()).toEqual("modeAlphaNumk");
    expect(qr.qrcode.version).toEqual(options.size);
  });
});
