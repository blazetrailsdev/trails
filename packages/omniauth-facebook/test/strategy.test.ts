import { OAuth2 } from "@blazetrails/oauth2";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  Facebook,
  NoAuthorizationCodeError,
  UnknownSignatureAlgorithmError,
} from "../lib/omniauth-facebook.js";
import { StrategyTestCase, useTestMode } from "./helper.js";
import { oAuth2StrategyTests } from "./support/shared-examples.js";
import { signedRequest } from "./support/signed-request-helpers.js";

type Params = Record<string, unknown>;

const VERSION = Facebook.DEFAULT_FACEBOOK_API_VERSION;

let test: StrategyTestCase;
const strategy = (): Facebook => test.strategy();
const now = (): number => Math.floor(Date.now() / 1000);

function stubRawInfo(rawInfo: Params): void {
  vi.spyOn(strategy(), "rawInfo").mockImplementation(async () => rawInfo);
}

useTestMode();

beforeEach(() => {
  test = new StrategyTestCase();
});

describe("StrategyTest", () => {
  oAuth2StrategyTests(() => test);
});

describe("ClientTest", () => {
  it("has correct Facebook site", () => {
    expect(strategy().client().site).toEqual(
      `https://graph.facebook.com/${test.facebookApiVersion}`,
    );
  });

  it("has correct authorize url", () => {
    expect(strategy().client().options.authorizeUrl).toEqual(
      `https://www.facebook.com/${test.facebookApiVersion}/dialog/oauth`,
    );
  });

  it("has correct token url with versioning", () => {
    test.options = { clientOptions: { site: "https://graph.facebook.net/v2.2" } };
    expect(strategy().client().options.tokenUrl).toEqual("oauth/access_token");
    expect(strategy().client().tokenUrl()).toEqual(
      "https://graph.facebook.net/v2.2/oauth/access_token",
    );
  });
});

describe("CallbackUrlTest", () => {
  it("returns the default callback url (omitting querystring)", () => {
    const urlBase = "http://auth.request.com";
    const scriptName = "/script_name";
    test.request.url = `${urlBase}/some/page`;
    vi.spyOn(strategy(), "scriptName").mockReturnValue(scriptName);
    vi.spyOn(strategy(), "queryString").mockReturnValue("?foo=bar");
    expect(strategy().callbackUrl()).toEqual(`${urlBase}${scriptName}/auth/facebook/callback`);
  });

  it("returns path from callback_path option (omitting querystring)", () => {
    test.options = { callbackPath: "/auth/FB/done" };
    const urlBase = "http://auth.request.com";
    test.request.url = `${urlBase}/page/path`;
    vi.spyOn(strategy(), "scriptName").mockReturnValue("");
    vi.spyOn(strategy(), "queryString").mockReturnValue("?foo=bar");
    expect(strategy().callbackUrl()).toEqual(`${urlBase}/auth/FB/done`);
  });

  it("returns url from callback_url option", () => {
    const url = "https://auth.myapp.com/auth/fb/callback";
    test.options = { callbackUrl: url };
    expect(strategy().callbackUrl()).toEqual(url);
  });
});

describe("AuthorizeParamsTest", () => {
  it("includes default scope for email", async () => {
    expect((await strategy().authorizeParams()) instanceof Hash).toBeTruthy();
    expect((await strategy().authorizeParams()).get("scope")).toEqual("email");
  });

  it("includes display parameter from request when present", async () => {
    test.request.params = { display: "touch" };
    expect((await strategy().authorizeParams()) instanceof Hash).toBeTruthy();
    expect((await strategy().authorizeParams()).get("display")).toEqual("touch");
  });

  it("includes config_id parameter from request when present", async () => {
    test.request.params = { config_id: "000111222" };
    expect((await strategy().authorizeParams()) instanceof Hash).toBeTruthy();
    expect((await strategy().authorizeParams()).get("config_id")).toEqual("000111222");
  });

  it("includes auth_type parameter from request when present", async () => {
    test.request.params = { auth_type: "reauthenticate" };
    expect((await strategy().authorizeParams()) instanceof Hash).toBeTruthy();
    expect((await strategy().authorizeParams()).get("auth_type")).toEqual("reauthenticate");
  });

  it("overrides default scope with parameter passed from request", async () => {
    test.request.params = { scope: "email" };
    expect((await strategy().authorizeParams()) instanceof Hash).toBeTruthy();
    expect((await strategy().authorizeParams()).get("scope")).toEqual("email");
  });
});

describe("AccessTokenOptionsTest", () => {
  it("has correct param name by default", () => {
    expect(strategy().accessTokenOptions().paramName).toEqual("access_token");
  });

  it("has correct header format by default", () => {
    expect(strategy().accessTokenOptions().headerFormat).toEqual("OAuth %s");
  });
});

describe("UidTest", () => {
  beforeEach(() => {
    stubRawInfo({ id: "123" });
  });

  it("returns the id from raw_info", async () => {
    expect(await strategy().uid()).toEqual("123");
  });
});

describe("InfoTest", () => {
  const rawInfo = { name: "Fred Smith", id: "321" };

  it("returns the secure facebook avatar url when `secure_image_url` option is set to true", async () => {
    test.options = { secureImageUrl: true };
    stubRawInfo(rawInfo);
    expect((await strategy().info())["image"]).toEqual(
      `https://graph.facebook.com/${VERSION}/321/picture`,
    );
  });

  it("returns the non-ssl facebook avatar url when `secure_image_url` option is set to false", async () => {
    test.options = { secureImageUrl: false };
    stubRawInfo(rawInfo);
    expect((await strategy().info())["image"]).toEqual(
      `http://graph.facebook.com/${VERSION}/321/picture`,
    );
  });

  it("returns the secure facebook avatar url when `secure_image_url` option is omitted", async () => {
    stubRawInfo(rawInfo);
    expect((await strategy().info())["image"]).toEqual(
      `https://graph.facebook.com/${VERSION}/321/picture`,
    );
  });

  it("returns the image_url based of the client site", async () => {
    test.options = {
      secureImageUrl: true,
      clientOptions: { site: "https://blah.facebook.com/v2.2" },
    };
    stubRawInfo(rawInfo);
    expect((await strategy().info())["image"]).toEqual(
      `https://blah.facebook.com/v2.2/321/picture`,
    );
  });

  it("returns the image with size specified in the `image_size` option", async () => {
    test.options = { imageSize: "normal" };
    stubRawInfo(rawInfo);
    expect((await strategy().info())["image"]).toEqual(
      `https://graph.facebook.com/${VERSION}/321/picture?type=normal`,
    );
  });

  it("returns the image with size specified as a symbol in the `image_size` option", async () => {
    test.options = { imageSize: "normal" };
    stubRawInfo(rawInfo);
    expect((await strategy().info())["image"]).toEqual(
      `https://graph.facebook.com/${VERSION}/321/picture?type=normal`,
    );
  });

  it("returns the image with width and height specified in the `image_size` option", async () => {
    test.options = { imageSize: { width: 123, height: 987 } };
    stubRawInfo(rawInfo);
    expect((await strategy().info())["image"]).toMatch("width=123");
    expect((await strategy().info())["image"]).toMatch("height=987");
    expect((await strategy().info())["image"]).toMatch(
      `https://graph.facebook.com/${VERSION}/321/picture`,
    );
  });
});

describe("InfoTestOptionalDataPresent", () => {
  let rawInfo: Params;

  beforeEach(() => {
    rawInfo = { name: "Fred Smith" };
    stubRawInfo(rawInfo);
  });

  it("returns the name", async () => {
    expect((await strategy().info())["name"]).toEqual("Fred Smith");
  });

  it("returns the email", async () => {
    rawInfo["email"] = "fred@smith.com";
    expect((await strategy().info())["email"]).toEqual("fred@smith.com");
  });

  it("returns the username as nickname", async () => {
    rawInfo["username"] = "fredsmith";
    expect((await strategy().info())["nickname"]).toEqual("fredsmith");
  });

  it("returns the first name", async () => {
    rawInfo["first_name"] = "Fred";
    expect((await strategy().info())["firstName"]).toEqual("Fred");
  });

  it("returns the last name", async () => {
    rawInfo["last_name"] = "Smith";
    expect((await strategy().info())["lastName"]).toEqual("Smith");
  });

  it("returns the location name as location", async () => {
    rawInfo["location"] = { id: "104022926303756", name: "Palo Alto, California" };
    expect((await strategy().info())["location"]).toEqual("Palo Alto, California");
  });

  it("returns bio as description", async () => {
    rawInfo["bio"] = "I am great";
    expect((await strategy().info())["description"]).toEqual("I am great");
  });

  it("returns the facebook avatar url", async () => {
    rawInfo["id"] = "321";
    expect((await strategy().info())["image"]).toEqual(
      `https://graph.facebook.com/${VERSION}/321/picture`,
    );
  });

  it("returns the Facebook link as the Facebook url", async () => {
    rawInfo["link"] = "http://www.facebook.com/fredsmith";
    expect((await strategy().info())["urls"]).toBeInstanceOf(Object);
    expect(((await strategy().info())["urls"] as Params)["Facebook"]).toEqual(
      "http://www.facebook.com/fredsmith",
    );
  });

  it("returns website url", async () => {
    rawInfo["website"] = "https://my-wonderful-site.com";
    expect((await strategy().info())["urls"]).toBeInstanceOf(Object);
    expect(((await strategy().info())["urls"] as Params)["Website"]).toEqual(
      "https://my-wonderful-site.com",
    );
  });

  it("return both Facebook link and website urls", async () => {
    rawInfo["link"] = "http://www.facebook.com/fredsmith";
    rawInfo["website"] = "https://my-wonderful-site.com";
    expect((await strategy().info())["urls"]).toBeInstanceOf(Object);
    expect(((await strategy().info())["urls"] as Params)["Facebook"]).toEqual(
      "http://www.facebook.com/fredsmith",
    );
    expect(((await strategy().info())["urls"] as Params)["Website"]).toEqual(
      "https://my-wonderful-site.com",
    );
  });

  it("returns the positive verified status", async () => {
    rawInfo["verified"] = true;
    expect((await strategy().info())["verified"]).toBeTruthy();
  });

  it("returns the negative verified status", async () => {
    rawInfo["verified"] = false;
    expect((await strategy().info())["verified"]).toBeFalsy();
  });
});

describe("InfoTestOptionalDataNotPresent", () => {
  beforeEach(() => {
    stubRawInfo({ name: "Fred Smith" });
  });

  it("has no email key", async () => {
    expect(await strategy().info()).not.toHaveProperty("email");
  });

  it("has no nickname key", async () => {
    expect(await strategy().info()).not.toHaveProperty("nickname");
  });

  it("has no first name key", async () => {
    expect(await strategy().info()).not.toHaveProperty("firstName");
  });

  it("has no last name key", async () => {
    expect(await strategy().info()).not.toHaveProperty("lastName");
  });

  it("has no location key", async () => {
    expect(await strategy().info()).not.toHaveProperty("location");
  });

  it("has no description key", async () => {
    expect(await strategy().info()).not.toHaveProperty("description");
  });

  it("has no urls", async () => {
    expect(await strategy().info()).not.toHaveProperty("urls");
  });

  it("has no verified key", async () => {
    expect(await strategy().info()).not.toHaveProperty("verified");
  });
});

describe("RawInfoTest", () => {
  let options: Params;
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    options = { appsecret_proof: "appsecret_proof", fields: "name,email" };
    get = vi.fn(async () => ({ parsed: () => null }));
  });

  function stubAccessToken(): void {
    vi.spyOn(
      strategy() as unknown as { appsecretProof(): string },
      "appsecretProof",
    ).mockReturnValue("appsecret_proof");
    strategy().accessToken = { get } as never;
  }

  it(`performs a GET to https://graph.facebook.com/${VERSION}/me`, async () => {
    test.options = options;
    stubAccessToken();
    await strategy().rawInfo();
    expect(get).toHaveBeenCalledWith("me", { params: options });
  });

  it(`performs a GET to https://graph.facebook.com/${VERSION}/me with locale`, async () => {
    options.locale = "cs_CZ";
    test.options = options;
    stubAccessToken();
    await strategy().rawInfo();
    expect(get).toHaveBeenCalledWith("me", { params: options });
  });

  it(`performs a GET to https://graph.facebook.com/${VERSION}/me with info_fields`, async () => {
    options.infoFields = "about";
    test.options = options;
    stubAccessToken();
    await strategy().rawInfo();
    expect(get).toHaveBeenCalledWith("me", {
      params: { appsecret_proof: "appsecret_proof", fields: "about" },
    });
  });

  it(`performs a GET to https://graph.facebook.com/${VERSION}/me with default info_fields`, async () => {
    test.options = options;
    stubAccessToken();
    await strategy().rawInfo();
    expect(get).toHaveBeenCalledWith("me", {
      params: { appsecret_proof: "appsecret_proof", fields: "name,email" },
    });
  });

  it("returns a Hash", async () => {
    stubAccessToken();
    const rawResponse = {
      body: '{ "ohai": "thar" }',
      status: 200,
      headers: { "Content-Type": "application/json" },
    };
    get.mockResolvedValue(new OAuth2.Response(rawResponse));
    expect(await strategy().rawInfo()).toBeInstanceOf(Hash);
    expect((await strategy().rawInfo())["ohai"]).toEqual("thar");
  });

  it("returns an empty hash when the response is false", async () => {
    stubAccessToken();
    get.mockResolvedValue({ parsed: () => false });
    expect(await strategy().rawInfo()).toBeInstanceOf(Object);
    expect(await strategy().rawInfo()).toEqual({});
  });

  it("should not include raw_info in extras hash when skip_info is specified", async () => {
    test.options = { skipInfo: true };
    stubRawInfo({ foo: "bar" });
    expect(await strategy().extra()).not.toHaveProperty("rawInfo");
  });
});

describe("CredentialsTest", () => {
  let accessToken: Params;

  beforeEach(() => {
    accessToken = { token: null, isExpires: () => null, expiresAt: null, refreshToken: null };
    strategy().accessToken = accessToken as never;
  });

  it("returns a Hash", async () => {
    expect(await strategy().credentials()).toBeInstanceOf(Object);
  });

  it("returns the token", async () => {
    accessToken.token = "123";
    expect((await strategy().credentials())["token"]).toEqual("123");
  });

  it("returns the expiry status", async () => {
    accessToken.isExpires = () => true;
    expect((await strategy().credentials())["expires"]).toBeTruthy();

    accessToken.isExpires = () => false;
    expect((await strategy().credentials())["expires"]).toBeFalsy();
  });

  it("returns the refresh token and expiry time when expiring", async () => {
    const tenMinsFromNow = now() + 600;
    accessToken.isExpires = () => true;
    accessToken.refreshToken = "321";
    accessToken.expiresAt = tenMinsFromNow;
    expect((await strategy().credentials())["refreshToken"]).toEqual("321");
    expect((await strategy().credentials())["expiresAt"]).toEqual(tenMinsFromNow);
  });

  it("does not return the refresh token when test is nil and expiring", async () => {
    accessToken.isExpires = () => true;
    accessToken.refreshToken = null;
    expect((await strategy().credentials())["refreshToken"] ?? null).toBeNull();
    expect(await strategy().credentials()).not.toHaveProperty("refreshToken");
  });

  // PERMANENT-SKIP: fails in Ruby too on the pinned omniauth-oauth2 1.10.2, which returns the refresh token whether or not the access token expires (oauth2.rb:58).
  it.skip("does not return the refresh token when not expiring", async () => {
    accessToken.isExpires = () => false;
    accessToken.refreshToken = "XXX";
    expect((await strategy().credentials())["refreshToken"] ?? null).toBeNull();
    expect(await strategy().credentials()).not.toHaveProperty("refreshToken");
  });
});

describe("ExtraTest", () => {
  const rawInfo = { name: "Fred Smith" };

  beforeEach(() => {
    stubRawInfo(rawInfo);
  });

  it("returns a Hash", async () => {
    expect(await strategy().extra()).toBeInstanceOf(Object);
  });

  it("contains raw info", async () => {
    expect(await strategy().extra()).toEqual({ rawInfo });
  });
});

describe("SignedRequestTests", () => {
  const cookiePayload = (algorithm: string, code: string | null): Params => ({
    algorithm,
    code,
    issued_at: now(),
    user_id: "123456",
  });

  function stubCookie(payload: Params): void {
    test.request.cookies = {
      [`fbsr_${test.clientId}`]: signedRequest(payload, test.clientSecret),
    };
  }

  describe("CookieAndParamNotPresentTest", () => {
    it("is nil", () => {
      expect(strategy()["signedRequestFromCookie"]()).toBeNull();
    });

    it("throws an error on calling build_access_token", async () => {
      await expect(strategy()["withAuthorizationCodeBang"](async () => {})).rejects.toThrow(
        NoAuthorizationCodeError,
      );
    });
  });

  describe("CookiePresentTest", () => {
    let payload: Params;

    beforeEach(() => {
      payload = cookiePayload("HMAC-SHA256", "m4c0d3z");
      stubCookie(payload);
    });

    it("parses the access code out from the cookie", () => {
      expect(strategy()["signedRequestFromCookie"]()).toEqual(payload);
    });

    it("throws an error if the algorithm is unknown", () => {
      stubCookie(cookiePayload("UNKNOWN-ALGO", "m4c0d3z"));
      let error: unknown;
      expect(() => {
        try {
          strategy()["signedRequestFromCookie"]();
        } catch (e) {
          error = e;
          throw e;
        }
      }).toThrow(UnknownSignatureAlgorithmError);
      expect((error as Error).message).toEqual("unknown algorithm: UNKNOWN-ALGO");
    });
  });

  describe("EmptySignedRequestTest", () => {
    beforeEach(() => {
      test.request.params = { signed_request: "" };
    });

    it("empty param", () => {
      expect(strategy()["signedRequestFromCookie"]()).toBeNull();
    });
  });

  describe("MissingCodeInParamsRequestTest", () => {
    beforeEach(() => {
      test.request.params = {};
    });

    it("calls fail! when a code is not included in the params", async () => {
      const failBang = vi.spyOn(strategy(), "failBang").mockResolvedValue(null);
      await strategy().callbackPhase();
      expect(failBang).toHaveBeenCalledExactlyOnceWith(
        "no-authorization-code",
        expect.any(NoAuthorizationCodeError),
      );
    });
  });

  describe("MissingCodeInCookieRequestTest", () => {
    beforeEach(() => {
      stubCookie(cookiePayload("HMAC-SHA256", null));
    });

    it("calls fail! when a code is not included in the cookie", async () => {
      const failBang = vi.spyOn(strategy(), "failBang").mockResolvedValue(null);
      await strategy().callbackPhase();
      expect(failBang).toHaveBeenCalledExactlyOnceWith(
        "no-authorization-code",
        expect.any(NoAuthorizationCodeError),
      );
    });
  });

  describe("UnknownAlgorithmInCookieRequestTest", () => {
    beforeEach(() => {
      stubCookie(cookiePayload("UNKNOWN-ALGO", null));
    });

    it("calls fail! when an algorithm is unknown", async () => {
      const failBang = vi.spyOn(strategy(), "failBang").mockResolvedValue(null);
      await strategy().callbackPhase();
      expect(failBang).toHaveBeenCalledExactlyOnceWith(
        "unknown-signature-algorithm",
        expect.any(UnknownSignatureAlgorithmError),
      );
    });
  });
});
