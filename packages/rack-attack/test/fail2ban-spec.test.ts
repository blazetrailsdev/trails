import { get, lastResponse } from "./spec-helper.js";
import { MemoryStore } from "@blazetrails/activesupport";
import { freezeTime } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, Fail2Ban, type Cache } from "../lib/index.js";
import type { Store } from "../lib/attack/cache.js";

describe("Rack::Attack.Fail2Ban", () => {
  let cache: Cache;
  let findtime: number;
  let bantime: number;
  let f2bOptions: { bantime: number; findtime: number; maxretry: number };

  const read = (key: string) => (cache.store as Required<Store>).read(key);
  const countKey = () =>
    `rack::attack:${Math.floor(Time.now().toI() / findtime)}:fail2ban:count:1.2.3.4`;

  beforeEach(async () => {
    freezeTime();
    cache = await Attack.cache();
    findtime = 60;
    bantime = 60;
    await (await Attack.cache()).setStore(new MemoryStore());
    f2bOptions = { bantime, findtime, maxretry: 2 };

    Attack.blocklist("pentest", (req) =>
      Fail2Ban.filter(req.ip, f2bOptions, () => /OMGHAX/.test(req.queryString)),
    );
  });

  describe("discriminator has not been banned", () => {
    describe("making ok request", () => {
      it("succeeds", async () => {
        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

        expect(lastResponse().status).toEqual(200);
      });
    });

    describe("making failing request", () => {
      describe("when not at maxretry", () => {
        beforeEach(async () => {
          await get("/?foo=OMGHAX", {}, { REMOTE_ADDR: "1.2.3.4" });
        });

        it("fails", () => {
          expect(lastResponse().status).toEqual(403);
        });

        it("increases fail count", async () => {
          const key = countKey();

          expect(await read(key)).toEqual(1);
        });

        it("is not banned", async () => {
          const key = "rack::attack:fail2ban:1.2.3.4";
          expect(await read(key)).toBeNull();
        });
      });

      describe("when at maxretry", () => {
        beforeEach(async () => {
          await get("/?test=OMGHAX", {}, { REMOTE_ADDR: "1.2.3.4" });
          await get("/?foo=OMGHAX", {}, { REMOTE_ADDR: "1.2.3.4" });
        });

        it("fails", () => {
          expect(lastResponse().status).toEqual(403);
        });

        it("increases fail count", async () => {
          const key = countKey();
          expect(await read(key)).toEqual(2);
        });

        it("is banned", async () => {
          const key = "rack::attack:fail2ban:ban:1.2.3.4";
          expect(await read(key)).toEqual(1);
        });
      });

      describe("reset after success", () => {
        beforeEach(async () => {
          await get("/?test=OMGHAX", {}, { REMOTE_ADDR: "1.2.3.4" });
          await Fail2Ban.reset("1.2.3.4", f2bOptions);
          await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
        });

        it("succeeds", () => {
          expect(lastResponse().status).toEqual(200);
        });

        it("resets fail count", async () => {
          const key = countKey();
          expect(await read(key)).toBeNull();
        });

        it("IP is not banned", async () => {
          expect(await Fail2Ban.isBanned("1.2.3.4")).toEqual(false);
        });
      });
    });
  });

  describe("discriminator has been banned", () => {
    beforeEach(async () => {
      await get("/?test=OMGHAX", {}, { REMOTE_ADDR: "1.2.3.4" });
      await get("/?foo=OMGHAX", {}, { REMOTE_ADDR: "1.2.3.4" });
    });

    describe("making request for other discriminator", () => {
      it("succeeds", async () => {
        await get("/", {}, { REMOTE_ADDR: "2.2.3.4" });

        expect(lastResponse().status).toEqual(200);
      });
    });

    describe("making ok request", () => {
      beforeEach(async () => {
        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      });

      it("fails", () => {
        expect(lastResponse().status).toEqual(403);
      });

      it("does not increase fail count", async () => {
        const key = countKey();
        expect(await read(key)).toEqual(2);
      });

      it("is still banned", async () => {
        const key = "rack::attack:fail2ban:ban:1.2.3.4";
        expect(await read(key)).toEqual(1);
      });
    });

    describe("making failing request", () => {
      beforeEach(async () => {
        await get("/?foo=OMGHAX", {}, { REMOTE_ADDR: "1.2.3.4" });
      });

      it("fails", () => {
        expect(lastResponse().status).toEqual(403);
      });

      it("does not increase fail count", async () => {
        const key = countKey();
        expect(await read(key)).toEqual(2);
      });

      it("is still banned", async () => {
        const key = "rack::attack:fail2ban:ban:1.2.3.4";
        expect(await read(key)).toEqual(1);
      });
    });
  });
});
