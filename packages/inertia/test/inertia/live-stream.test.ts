import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { InertiaRails, LiveStream } from "../../lib/index.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { JSON } from "@blazetrails/ruby-compat/json";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { stubConst } from "../support/stub-const.js";

describe("InertiaRails::LiveStream", () => {
  describe(".names", () => {
    it("joins an array into one stream, like turbo_stream_from", () => {
      const record = { toGidParam: "gid://dummy/Exhibit/1" };
      expect(LiveStream.names([record, "guestbook"])).toEqual([
        "inertia:gid://dummy/Exhibit/1:guestbook",
      ]);
    });

    it("takes several streams from `streams:`, each element one stream", () => {
      const record = { toGidParam: "gid://dummy/Exhibit/1" };
      expect(LiveStream.names({ streams: [record, ["user", 7, "alerts"]] })).toEqual([
        "inertia:gid://dummy/Exhibit/1",
        "inertia:user:7:alerts",
      ]);
    });

    it("refuses values that name no stream", () => {
      const record = { toGidParam: "gid://dummy/Exhibit/1" };
      [
        null,
        [],
        [record, null],
        { other: 1 },
        { streams: ["feed"], other: 1 },
        { streams: [] },
        { streams: "feed" },
      ].forEach((live) =>
        expect(() => {
          LiveStream.names(live);
        }).toThrow(ArgumentError),
      );
    });
  });

  describe(".option", () => {
    it("refuses positional streams together with `streams:`", () => {
      expect(() => {
        LiveStream.option(["feed"], ["other"]);
      }).toThrow(/not both/);
    });
  });

  describe("signing", () => {
    it('verifies the names it signs, even when the encoding has url-safe characters and "--"', () => {
      const signed = LiveStream.signed("inertia:aϾ");
      expect(signed).toStartWith("ImluZXJ0aWE6Yc--Ig==--");
      expect(LiveStream.verified(signed)).toBe("inertia:aϾ");
    });

    it("rejects tampered, foreign, and missing names", () => {
      const signed = LiveStream.signed("inertia:feed");
      const [encoded, digest] = signed.split("--");
      const forged = `${Base64.urlsafeEncode64(JSON.dump("inertia:admin"))}--${digest}`;
      expect(LiveStream.verified(forged)).toBeNull();
      expect(LiveStream.verified(`${encoded}--${"0".repeat(64)}`)).toBeNull();
      expect(LiveStream.verified("inertia:feed")).toBeNull();
      expect(LiveStream.verified("!!--abc")).toBeNull();
      expect(LiveStream.verified(null)).toBeNull();
    });

    it("rejects signed names without the prefix, like Turbo streams signed with a shared AnyCable secret", () => {
      expect(LiveStream.verified(LiveStream.signed("gid://dummy/Exhibit/1"))).toBeNull();
    });

    describe("with AnyCable configured", () => {
      it("uses the Rails signing key by default even when AnyCable is loaded", () => {
        const config = { streamsSecret: "test-secret" };
        stubConst("AnyCable", { config: () => config });
        const anycableSigned =
          "ImluZXJ0aWE6Z2lkOi8vZHVtbXkvRXhoaWJpdC8xOmd1ZXN0Ym9vayI=--98132cc9189a734c1c5a89720d8367485ae15911d20394bbf047093daca6c8f1";
        expect(LiveStream.verified(anycableSigned)).toBeNull();
      });

      it("signs exactly like AnyCable when the app opts into direct subscriptions", () => {
        const config = { streamsSecret: "test-secret" };
        const AnyCable = stubConst("AnyCable", { config: () => config });
        vi.spyOn(InertiaRails.configuration(), "liveStreamsSecret", "get").mockReturnValue(
          AnyCable.config().streamsSecret,
        );
        const anycableSigned =
          "ImluZXJ0aWE6Z2lkOi8vZHVtbXkvRXhoaWJpdC8xOmd1ZXN0Ym9vayI=--98132cc9189a734c1c5a89720d8367485ae15911d20394bbf047093daca6c8f1";
        expect(LiveStream.signed("inertia:gid://dummy/Exhibit/1:guestbook")).toEqual(
          anycableSigned,
        );
        expect(LiveStream.verified(anycableSigned)).toBe("inertia:gid://dummy/Exhibit/1:guestbook");
      });
    });
  });
});
