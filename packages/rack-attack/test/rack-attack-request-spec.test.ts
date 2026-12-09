import { itAllowsOkRequests } from "./spec-helper.js";
import { beforeEach, describe } from "vitest";

import { Attack, Request } from "../lib/index.js";

type RequestWithRemoteIp = Request & { remoteIp(): string | null };

describe("Rack::Attack", () => {
  describe("helpers", () => {
    beforeEach(() => {
      (Request.prototype as RequestWithRemoteIp).remoteIp = function (this: Request) {
        return this.ip;
      };

      Attack.safelist("valid IP", (req) => (req as RequestWithRemoteIp).remoteIp() === "127.0.0.1");
    });

    itAllowsOkRequests();
  });
});
