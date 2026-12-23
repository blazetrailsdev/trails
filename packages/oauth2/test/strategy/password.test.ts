import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { beforeEach, describe, expect, it } from "vitest";
import { Connection } from "../../lib/connection.js";
import { OAuth2 } from "../../lib/oauth2.js";
import { testAdapter } from "../support/test-adapter.js";

describe("OAuth2::Strategy::Password", () => {
  let mode: string;
  let client: InstanceType<typeof OAuth2.Client>;
  let subject: InstanceType<typeof OAuth2.Strategy.Password>;

  beforeEach(() => {
    client = new OAuth2.Client("abc", "def", { site: "http://api.example.com" });
    client.connection = new Connection(client.site, client.options.connectionOpts, (b) => {
      b.request("urlEncoded");
      b.adapter(
        testAdapter((stub) =>
          stub.post("/oauth/token", () => {
            switch (mode) {
              case "formencoded":
                return [
                  200,
                  { "Content-Type": "application/x-www-form-urlencoded" },
                  "expires_in=600&access_token=salmon&refresh_token=trout",
                ];
              case "json":
                return [
                  200,
                  { "Content-Type": "application/json" },
                  '{"expires_in":600,"access_token":"salmon","refresh_token":"trout"}',
                ];
              default:
                throw new ArgumentError(`Bad @mode: ${mode}`);
            }
          }),
        ),
      );
    });
    subject = client.password();
  });

  describe("#authorize_url", () => {
    it("raises NotImplementedError", () => {
      expect(() => subject.authorizeUrl()).toThrow(NotImplementedError);
    });
  });

  for (const tokenMode of ["json", "formencoded"]) {
    describe(`#get_token (${tokenMode})`, () => {
      let access: InstanceType<typeof OAuth2.AccessToken>;

      beforeEach(async () => {
        mode = tokenMode;
        access = (await subject.getToken("username", "password"))!;
      });

      it("returns AccessToken with same Client", () => {
        expect(access.client).toBe(client);
      });

      it("returns AccessToken with #token", () => {
        expect(access.token).toBe("salmon");
      });

      it("returns AccessToken with #refresh_token", () => {
        expect(access.refreshToken).toBe("trout");
      });

      it("returns AccessToken with #expires_in", () => {
        expect(access.expiresIn).toBe(600);
      });

      it("returns AccessToken with #expires_at", () => {
        expect(access.expiresAt).not.toBeNull();
      });
    });
  }
});
