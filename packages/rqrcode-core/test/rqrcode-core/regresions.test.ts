import { describe, it } from "vitest";
import { QRCode } from "../../lib/rqrcode-core.js";

describe("RegresionTests", () => {
  it("code length overflow bug", () => {
    new QRCode("s".repeat(220));
    new QRCode("s".repeat(195));
  });
});
