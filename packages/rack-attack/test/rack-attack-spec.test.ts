import { get, itAllowsOkRequests, lastRequest, lastResponse } from "./spec-helper.js";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, FallbackPathNormalizer, PathNormalizer } from "../lib/index.js";

describe("Rack::Attack", () => {
  itAllowsOkRequests();

  describe("normalizing paths", () => {
    beforeEach(() => {
      Attack.blocklist("banned_path", (req) => req.path === "/foo");
    });

    it.skipIf(PathNormalizer === FallbackPathNormalizer)(
      "blocks requests with trailing slash",
      async () => {
        await get("/foo/");
        expect(lastResponse().status).toEqual(403);
      },
    );
  });

  describe("blocklist", () => {
    let badIp: string;

    beforeEach(() => {
      badIp = "1.2.3.4";
      Attack.blocklist(`ip ${badIp}`, (req) => req.ip === badIp);
    });

    it("has a blocklist", () => {
      expect(Object.hasOwn(Attack.blocklists, `ip ${badIp}`)).toEqual(true);
    });

    describe("a bad request", () => {
      beforeEach(async () => {
        await get("/", {}, { REMOTE_ADDR: badIp });
      });

      it("should return a blocklist response", () => {
        expect(lastResponse().status).toEqual(403);
        expect(lastResponse().body).toEqual("Forbidden\n");
      });

      it("should tag the env", () => {
        expect(lastRequest().env["rack.attack.matched"]).toEqual(`ip ${badIp}`);
        expect(lastRequest().env["rack.attack.match_type"]).toEqual("blocklist");
      });

      itAllowsOkRequests();
    });

    describe("and safelist", () => {
      let goodUa: string;

      beforeEach(() => {
        goodUa = "GoodUA";
        Attack.safelist("good ua", (req) => req.userAgent === goodUa);
      });

      it("has a safelist", () => {
        Object.hasOwn(Attack.safelists, "good ua");
      });

      describe("with a request match both safelist & blocklist", () => {
        beforeEach(async () => {
          await get("/", {}, { REMOTE_ADDR: badIp, HTTP_USER_AGENT: goodUa });
        });

        it("should allow safelists before blocklists", () => {
          expect(lastResponse().status).toEqual(200);
        });

        it("should tag the env", () => {
          expect(lastRequest().env["rack.attack.matched"]).toEqual("good ua");
          expect(lastRequest().env["rack.attack.match_type"]).toEqual("safelist");
        });
      });
    });

    describe("#blocklisted_responder", () => {
      it("should exist", () => {
        expect(Attack.blocklistedResponder).toRespondTo("call");
      });
    });

    describe("#throttled_responder", () => {
      it("should exist", () => {
        expect(Attack.throttledResponder).toRespondTo("call");
      });
    });
  });

  describe("enabled", () => {
    it("should be enabled by default", () => {
      expect(Attack.enabled).toEqual(true);
    });

    it("should directly pass request when disabled", async () => {
      const badIp = "1.2.3.4";
      Attack.blocklist(`ip ${badIp}`, (req) => req.ip === badIp);

      await get("/", {}, { REMOTE_ADDR: badIp });
      expect(lastResponse().status).toEqual(403);

      const prevEnabled = Attack.enabled;
      try {
        Attack.enabled = false;
        await get("/", {}, { REMOTE_ADDR: badIp });
        expect(lastResponse().status).toEqual(200);
      } finally {
        Attack.enabled = prevEnabled;
      }
    });
  });
});
