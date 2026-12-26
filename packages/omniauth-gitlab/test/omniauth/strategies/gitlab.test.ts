import type { Options } from "@blazetrails/omniauth/strategy.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GitLab } from "../../../lib/omniauth-gitlab.js";
import "../../helper.js";

describe("OmniAuth::Strategies::GitLab", () => {
  const enterpriseSite = "https://some.other.site.com";

  let accessToken: { get: ReturnType<typeof vi.fn> };
  let gitlabService: GitLab;
  let enterprise: GitLab;
  let subject: GitLab;

  beforeEach(() => {
    accessToken = { get: vi.fn() };
    gitlabService = new GitLab({});
    enterprise = new GitLab("GITLAB_KEY", "GITLAB_SECRET", {
      clientOptions: { site: enterpriseSite },
      redirectUrl: "http://localhost:9292/callback_url",
    });
    subject = gitlabService;
    subject.accessToken = accessToken as unknown as GitLab["accessToken"];
  });

  describe("client options", () => {
    describe("with defaults", () => {
      describe("site", () => {
        it("is expected to eq 'https://gitlab.com'", () => {
          expect((gitlabService.options.clientOptions as Options).site).toEqual(
            "https://gitlab.com",
          );
        });
      });
    });

    describe("with override", () => {
      describe("site", () => {
        it("is expected to eq enterprise_site", () => {
          expect((enterprise.options.clientOptions as Options).site).toEqual(enterpriseSite);
        });
      });
    });
  });

  describe("redirect_url", () => {
    describe("with defaults", () => {
      describe("redirect_url", () => {
        it("is expected to be_nil", () => {
          expect(gitlabService.options.redirectUrl).toBeNull();
        });
      });
    });

    describe("with customs", () => {
      describe("redirect_url", () => {
        it("is expected to eq 'http://localhost:9292/callback_url'", () => {
          expect(enterprise.options.redirectUrl).toEqual("http://localhost:9292/callback_url");
        });
      });
    });
  });

  describe("#raw_info", () => {
    it("sent request to current user endpoint", async () => {
      const parsedResponse = { id: 42 };
      accessToken.get.mockResolvedValue({ parsed: () => parsedResponse });
      expect(await subject.rawInfo()).toEqual(parsedResponse);
      expect(accessToken.get).toHaveBeenCalledWith("api/v4/user");
    });
  });

  describe("#callback_url", () => {
    const baseUrl = "https://example.com";

    describe("no script name present", () => {
      it("has the correct default callback path", () => {
        vi.spyOn(subject, "fullHost").mockReturnValue(baseUrl);
        vi.spyOn(subject, "scriptName").mockReturnValue("");
        vi.spyOn(subject, "queryString").mockReturnValue("");
        expect(subject.callbackUrl()).toEqual(baseUrl + "/auth/gitlab/callback");
      });
    });

    describe("script name", () => {
      it("should set the callback path with script_name", () => {
        vi.spyOn(subject, "fullHost").mockReturnValue(baseUrl);
        vi.spyOn(subject, "scriptName").mockReturnValue("/v1");
        vi.spyOn(subject, "queryString").mockReturnValue("");
        expect(subject.callbackUrl()).toEqual(baseUrl + "/v1/auth/gitlab/callback");
      });
    });
  });
});
