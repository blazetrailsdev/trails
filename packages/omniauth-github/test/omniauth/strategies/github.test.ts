import { beforeEach, describe, expect, it, vi } from "vitest";
import { GitHub } from "../../../lib/omniauth-github.js";
import "../../helper.js";

type Params = Record<string, unknown>;

describe("OmniAuth::Strategies::GitHub", () => {
  const parsedResponse = {};
  const response = { parsed: () => parsedResponse };

  const enterpriseSite = "https://some.other.site.com/api/v3";
  const enterpriseAuthorizeUrl = "https://some.other.site.com/login/oauth/authorize";
  const enterpriseTokenUrl = "https://some.other.site.com/login/oauth/access_token";
  const enterprise = () =>
    new GitHub("GITHUB_KEY", "GITHUB_SECRET", {
      clientOptions: {
        site: enterpriseSite,
        authorizeUrl: enterpriseAuthorizeUrl,
        tokenUrl: enterpriseTokenUrl,
      },
    });

  let accessToken: { options: Params; aref: () => string; get: ReturnType<typeof vi.fn> };
  let subject: GitHub;

  beforeEach(() => {
    accessToken = { options: {}, aref: () => "user", get: vi.fn(async () => response) };
    subject = new GitHub({});
    subject.accessToken = accessToken as never;
  });

  const clientOptions = (strategy: GitHub) => strategy.options.clientOptions as Params;

  describe("client options", () => {
    it("should have correct site", () => {
      expect(clientOptions(subject).site).toEqual("https://api.github.com");
    });

    it("should have correct authorize url", () => {
      expect(clientOptions(subject).authorizeUrl).toEqual(
        "https://github.com/login/oauth/authorize",
      );
    });

    it("should have correct token url", () => {
      expect(clientOptions(subject).tokenUrl).toEqual(
        "https://github.com/login/oauth/access_token",
      );
    });

    describe("should be overrideable", () => {
      it("for site", () => {
        expect(clientOptions(enterprise()).site).toEqual(enterpriseSite);
      });

      it("for authorize url", () => {
        expect(clientOptions(enterprise()).authorizeUrl).toEqual(enterpriseAuthorizeUrl);
      });

      it("for token url", () => {
        expect(clientOptions(enterprise()).tokenUrl).toEqual(enterpriseTokenUrl);
      });
    });
  });

  describe("#email_access_allowed?", () => {
    it("should not allow email if scope is nil", () => {
      expect(subject.options.get("scope")).toBeNull();
      expect(subject.isEmailAccessAllowed()).toBeFalsy();
    });

    it("should allow email if scope is user", () => {
      subject.options.scope = "user";
      expect(subject.isEmailAccessAllowed()).toBeTruthy();
    });

    it("should allow email if scope is a bunch of stuff including user", () => {
      subject.options.scope = "public_repo,user,repo,delete_repo,gist";
      expect(subject.isEmailAccessAllowed()).toBeTruthy();
    });

    it("should not allow email if scope does not grant email access", () => {
      subject.options.scope = "repo,user:follow";
      expect(subject.isEmailAccessAllowed()).toBeFalsy();
    });

    it("should assume email access not allowed if scope is something currently not documented", () => {
      subject.options.scope = "currently_not_documented";
      expect(subject.isEmailAccessAllowed()).toBeFalsy();
    });
  });

  describe("#email", () => {
    it("should return email from raw_info if available", async () => {
      vi.spyOn(subject, "rawInfo").mockResolvedValue({ email: "you@example.com" });
      expect(await subject.email()).toEqual("you@example.com");
    });

    it("should return nil if there is no raw_info and email access is not allowed", async () => {
      vi.spyOn(subject, "rawInfo").mockResolvedValue({});
      expect(await subject.email()).toBeNull();
    });

    it("should not return the primary email if there is no raw_info and email access is allowed", async () => {
      const emails = [
        { email: "secondary@example.com", primary: false },
        { email: "primary@example.com", primary: true },
      ];
      vi.spyOn(subject, "rawInfo").mockResolvedValue({});
      subject.options.scope = "user";
      vi.spyOn(subject, "emails").mockResolvedValue(emails);
      expect(await subject.email()).toBeNull();
    });

    it("should not return the first email if there is no raw_info and email access is allowed", async () => {
      const emails = [
        { email: "first@example.com", primary: false },
        { email: "second@example.com", primary: false },
      ];
      vi.spyOn(subject, "rawInfo").mockResolvedValue({});
      subject.options.scope = "user";
      vi.spyOn(subject, "emails").mockResolvedValue(emails);
      expect(await subject.email()).toBeNull();
    });
  });

  describe("#raw_info", () => {
    it("should use relative paths", async () => {
      const rawInfo = await subject.rawInfo();
      expect(accessToken.get).toHaveBeenCalledExactlyOnceWith("user");
      expect(rawInfo).toBe(parsedResponse);
    });

    it("should use the header auth mode", async () => {
      await subject.rawInfo();
      expect(accessToken.get).toHaveBeenCalledExactlyOnceWith("user");
      expect(accessToken.options.mode).toEqual("header");
    });
  });

  describe("#emails", () => {
    it("should use relative paths", async () => {
      subject.options.scope = "user";
      const emails = await subject.emails();
      expect(accessToken.get).toHaveBeenCalledExactlyOnceWith("user/emails", {
        headers: { Accept: "application/vnd.github.v3" },
      });
      expect(emails).toBe(parsedResponse);
    });

    it("should use the header auth mode", async () => {
      subject.options.scope = "user";
      await subject.emails();
      expect(accessToken.get).toHaveBeenCalledExactlyOnceWith("user/emails", {
        headers: { Accept: "application/vnd.github.v3" },
      });
      expect(accessToken.options.mode).toEqual("header");
    });
  });

  describe("#info.email", () => {
    it("should use any available email", async () => {
      vi.spyOn(subject, "rawInfo").mockResolvedValue({});
      vi.spyOn(subject, "email").mockResolvedValue("you@example.com");
      expect(((await subject.info()) as Params).email).toEqual("you@example.com");
    });
  });

  describe("#info.urls", () => {
    it("should use html_url from raw_info", async () => {
      vi.spyOn(subject, "rawInfo").mockResolvedValue({
        login: "me",
        html_url: "http://enterprise/me",
      });
      expect(((await subject.info()) as { urls: Params }).urls.GitHub).toEqual(
        "http://enterprise/me",
      );
    });
  });

  describe("#extra.scope", () => {
    it("returns the scope on the returned access_token", () => {
      expect(subject.scope()).toEqual("user");
    });
  });

  describe("#callback_url", () => {
    it("is a combination of host, script name, and callback path", () => {
      vi.spyOn(subject, "fullHost").mockReturnValue("https://example.com");
      vi.spyOn(subject, "scriptName").mockReturnValue("/sub_uri");

      expect(subject.callbackUrl()).toEqual("https://example.com/sub_uri/auth/github/callback");
    });
  });
});
