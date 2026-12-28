import { once } from "node:events";
import { createServer, type Server } from "node:net";
import type { AddressInfo } from "node:net";
import { JWK as JWTJWK, JWT as JSONWebToken } from "@blazetrails/jwt";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useProvider } from "../../../omniauth-oauth2/test/support/provider.js";
import { AttrMissing } from "../../lib/attr-required.js";
import { Client } from "../../lib/openid-connect/client.js";
import {
  BadRequest,
  Exception,
  Forbidden,
  HttpError,
  Unauthorized,
} from "../../lib/openid-connect/exception.js";
import { rsaKey, sign } from "../strategy-test-case.js";

type Params = Record<string, unknown>;

const SECRET = "s/e+c r*~";
const attributes: Params = {
  identifier: "my-client_1",
  secret: SECRET,
  redirectUri: "https://app.test/cb?a=1",
  scheme: "https",
  host: "op.test",
  port: 443,
  authorizationEndpoint: "/authorize",
  tokenEndpoint: "/token",
};
const REDIRECT = "redirect_uri=https%3A%2F%2Fapp.test%2Fcb%3Fa%3D1";

afterEach(() => {
  vi.restoreAllMocks();
});

const rejection = async (promise: Promise<unknown>): Promise<Error> => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e as Error,
  );
  if (error == null) throw new Error("nothing was raised");
  return error;
};

describe("OpenIDConnect::Client#authorization_uri", () => {
  const uri = (params: Params, overrides: Params = {}) =>
    new Client({ ...attributes, ...overrides }).authorizationUri(params);

  it("sorts the parameters, drops blank ones, encodes a space as %20 and adds openid", () => {
    expect(
      uri({
        response_type: "code",
        scope: ["email"],
        login_hint: "a b+c@x.y",
        prompt: null,
        state: "é&",
        acr_values: "",
        ui_locales: "en fr",
      }),
    ).toBe(
      `https://op.test/authorize?client_id=my-client_1&login_hint=a%20b%2Bc%40x.y&${REDIRECT}&response_type=code&scope=email%20openid&state=%C3%A9%26&ui_locales=en%20fr`,
    );
  });

  it("keeps an existing query and encodes nested values", () => {
    expect(
      uri(
        {
          scope: "profile openid",
          prompt: ["login", "consent"],
          resource: ["b", "a"],
          claims: { id_token: { x: 1 } },
        },
        { authorizationEndpoint: "https://op.test/a?tenant=x" },
      ),
    ).toBe(
      `https://op.test/a?tenant=x&claims%5Bid_token%5D%5Bx%5D=1&client_id=my-client_1&prompt=login%20consent&${REDIRECT}&resource%5B%5D=b&resource%5B%5D=a&response_type=code&scope=profile%20openid`,
    );
  });

  it("uses the configured scheme, host and port", () => {
    const query = `client_id=my-client_1&${REDIRECT}&response_type=code&scope=openid`;
    expect(uri({}, { port: 8443 })).toBe(`https://op.test:8443/authorize?${query}`);
    expect(uri({ scope: [] }, { scheme: "http", port: 3000 })).toBe(
      `http://op.test:3000/authorize?${query}`,
    );
  });

  it("raises without a host or an identifier", () => {
    expect(() => uri({}, { host: null })).toThrow("No Host Info");
    expect(() => uri({}, { identifier: null })).toThrow(AttrMissing);
  });
});

describe("OpenIDConnect::Client#access_token!", () => {
  const TOKEN = { access_token: "tok", token_type: "Bearer", expires_in: 3600 };
  const provider = useProvider({
    tokenPath: "/token",
    token: { body: TOKEN },
    userInfo: { "/userinfo": { body: { sub: "1", name: "Ada" } } },
  });
  const client = (overrides: Params = {}) => {
    const { hostname, port } = new URL(provider.site);
    return new Client({
      ...attributes,
      scheme: "http",
      host: hostname,
      port,
      ...overrides,
    });
  };
  const authorized = (overrides: Params = {}) => {
    const c = client(overrides);
    c.authorizationCode = "the-code";
    return c;
  };
  const sent = async (clientAuthMethod: unknown, overrides: Params = {}) => {
    await authorized(overrides).accessTokenBang({ clientAuthMethod });
    return provider.requestsTo("/token").at(-1)!;
  };
  const basic = (credentials: string) => `Basic ${Buffer.from(credentials).toString("base64")}`;

  it("exchanges the authorization code", async () => {
    const token = await authorized().accessTokenBang({
      scope: ["openid", "email"],
      code_verifier: "v",
    });
    expect(token).toMatchObject({ accessToken: "tok", expiresIn: 3600, refreshToken: null });
    const [request] = provider.requestsTo("/token");
    expect(request.method).toBe("POST");
    expect(request.form).toEqual({
      grant_type: "authorization_code",
      code: "the-code",
      redirect_uri: "https://app.test/cb?a=1",
      scope: "openid email",
      code_verifier: "v",
    });
  });

  it("asks for client credentials when there is no code", async () => {
    await client().accessTokenBang();
    expect(provider.requestsTo("/token")[0].form).toEqual({ grant_type: "client_credentials" });
  });

  it("raises for a blank code", () => {
    expect(() => {
      client().authorizationCode = null;
    }).toThrow("'code' required.");
  });

  it("authenticates with basic, form encoded or not", async () => {
    expect((await sent(null)).headers.authorization).toBe(basic("my-client_1:s%2Fe%2Bc+r*%7E"));
    expect((await sent("basic_without_www_form_urlencode")).headers.authorization).toBe(
      basic(`my-client_1:${SECRET}`),
    );
    expect((await sent("basic", { secret: null })).headers.authorization).toBe(
      basic("my-client_1:"),
    );
  });

  it("puts the credentials in the body for any other method", async () => {
    const request = await sent("client_secret_post");
    expect(request.headers.authorization).toBeUndefined();
    expect(request.form).toMatchObject({ client_id: "my-client_1", client_secret: SECRET });
    expect((await sent("client_secret_post", { secret: null })).form).not.toHaveProperty(
      "client_secret",
    );
  });

  it("signs a jwt_bearer assertion with the secret or the private key", async () => {
    const ec = OpenSSL.PKey.EC.generate("secp384r1");
    for (const [overrides, key, algorithm] of [
      [{}, SECRET, "HS256"],
      [{ privateKey: rsaKey(0) }, rsaKey(0), "RS256"],
      [{ privateKey: ec }, ec, "ES384"],
      [{ privateKey: JWTJWK.new(rsaKey(0), { kid: "k1" }) }, rsaKey(0), "RS256"],
    ] as const) {
      const request = await sent("jwt_bearer", overrides);
      expect(request.form.client_assertion_type).toBe(
        "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      );
      expect(request.form).not.toHaveProperty("client_secret");
      const [payload] = JSONWebToken.decode(request.form.client_assertion, key, true, {
        algorithm,
      }) as [Params, Params];
      expect(payload).toMatchObject({
        iss: "my-client_1",
        sub: "my-client_1",
        aud: `${provider.site}/token`,
        jti: expect.stringMatching(/^[0-9a-f]{32}$/),
      });
      expect((payload.exp as number) - (payload.iat as number)).toBe(180);
    }
    await expect(sent("jwt_bearer", { privateKey: "a string" })).rejects.toThrow("privateKey");
  });

  it("keeps the configured port in the jwt_bearer audience, as the gem does", async () => {
    const c = client({ scheme: "https", host: "op.test", port: 443 }) as unknown as {
      authorizationServer(): Params;
    };
    expect(c.authorizationServer().token_endpoint).toBe("https://op.test:443/token");
  });

  it("raises for what fetch cannot do, naming it", async () => {
    for (const method of ["mtls", "mtls_basic", "saml2_bearer"]) {
      await expect(sent(method)).rejects.toThrow(`"${method}" is not supported`);
    }
    expect(() => client({ certificate: "x" })).toThrow("clientOptions.certificate");
    expect(provider.requests).toEqual([]);
  });

  it("accepts status 201 and null members", async () => {
    provider.token = {
      status: 201,
      body: { ...TOKEN, expires_in: null, refresh_token: null, scope: null, id_token: null },
    };
    expect(await authorized().accessTokenBang()).toMatchObject({
      accessToken: "tok",
      expiresIn: null,
      idToken: null,
    });
  });

  it("keeps refresh_token and expires_in as the provider sent them", async () => {
    for (const [sent, kept] of [
      [
        { refresh_token: "", expires_in: "" },
        { refreshToken: "", expiresIn: "" },
      ],
      [
        { refresh_token: 1, expires_in: "3600" },
        { refreshToken: 1, expiresIn: "3600" },
      ],
    ]) {
      provider.token = { body: { ...TOKEN, ...sent } };
      expect(await authorized().accessTokenBang()).toMatchObject(kept);
    }
  });

  it("rejects a scope that is not a string", async () => {
    provider.token = { body: { ...TOKEN, scope: ["openid"] } };
    await expect(authorized().accessTokenBang()).rejects.toThrow("Invalid token response");
  });

  it("returns a forged ID token unjudged", async () => {
    for (const id_token of ["forged", sign({ iss: "x" }, rsaKey(1), "RS256")]) {
      provider.token = { body: { ...TOKEN, id_token } };
      expect((await authorized().accessTokenBang()).idToken).toBe(id_token);
    }
  });

  it("rejects a token type other than bearer, and a response that is not a token", async () => {
    for (const token_type of ["mac", null, "DPoP"]) {
      provider.token = { body: { ...TOKEN, token_type } };
      await expect(authorized().accessTokenBang()).rejects.toThrow("Unexpected Token Type");
    }
    for (const body of ["<html>", "[]", { ...TOKEN, access_token: null }]) {
      provider.token = { body };
      await expect(authorized().accessTokenBang()).rejects.toThrow(Exception);
    }
  });

  it("raises Client::Error with the provider's error", async () => {
    const body = { error: "invalid_grant", error_description: "gone" };
    provider.token = { status: 400, body };
    const error = await rejection(authorized().accessTokenBang());
    expect(error).toBeInstanceOf(Client.Error);
    expect(error).toMatchObject({
      status: 400,
      response: body,
      message: "invalid_grant :: gone",
    });
  });

  it("raises Client::Error with the body's error when WWW-Authenticate is sent", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { error: "invalid_client" },
        { status: 401, headers: { "WWW-Authenticate": 'Basic realm="op", error="other"' } },
      ),
    );
    expect(await rejection(authorized().accessTokenBang())).toMatchObject({
      status: 401,
      response: { error: "invalid_client" },
    });
  });

  it("raises Client::Error with Unknown for a body that is not JSON", async () => {
    provider.token = { status: 502, contentType: "text/html", body: "<html>" };
    expect(await rejection(authorized().accessTokenBang())).toMatchObject({
      status: 502,
      response: { error: "Unknown" },
    });
  });

  it("raises Timeout::Error for a timeout", async () => {
    for (const failure of [
      new DOMException("timed out", "TimeoutError"),
      new TypeError("fetch failed", { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } }),
      new TypeError("fetch failed", { cause: { code: "ETIMEDOUT" } }),
    ]) {
      vi.spyOn(globalThis, "fetch").mockRejectedValue(failure);
      await expect(authorized().accessTokenBang()).rejects.toThrow(Timeout.Error);
    }
  });

  it("raises Timeout::Error when the body never ends", async () => {
    const server: Server = createServer((socket) => {
      socket.on("error", () => {});
      socket.write(
        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 9\r\n\r\n{",
      );
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("late", "TimeoutError")), 200);
      return controller.signal;
    });
    try {
      const port = (server.address() as AddressInfo).port;
      await expect(authorized({ port }).accessTokenBang()).rejects.toThrow(Timeout.Error);
    } finally {
      server.close();
    }
  });

  it("raises SocketError for a refused connection and an unknown host", async () => {
    const refused = authorized();
    await provider.close();
    await expect(refused.accessTokenBang()).rejects.toThrow(SocketError);
    await expect(authorized({ host: "nowhere.invalid" }).accessTokenBang()).rejects.toThrow(
      SocketError,
    );
  });

  it("names no secret, code or token in an error", async () => {
    const replies = [
      { status: 400, body: { error: "invalid_grant" } },
      { status: 500, contentType: "text/plain", body: "echo: the-code s/e+c r*~ the-token" },
      { body: { access_token: "the-token", token_type: "mac" } },
      { body: { access_token: ["the-token"], token_type: "bearer" } },
      { body: "echo the-token" },
    ];
    for (const reply of replies) {
      provider.token = reply;
      const error = await rejection(authorized().accessTokenBang());
      expect(`${error.message} ${String(error.cause)}`).not.toMatch(/the-code|the-token|s\/e/);
    }
  });

  describe("AccessToken#userinfo!", () => {
    const idToken = (sub: string) =>
      sign({ iss: "x", sub, aud: "c", exp: 1, iat: 1 }, rsaKey(0), "RS256");
    const userinfo = async (id_token: string | null = null) => {
      provider.token = { body: { ...TOKEN, id_token } };
      return await (await authorized().accessTokenBang()).userinfoBang();
    };
    const reply = (body: string | object, status = 200, contentType = "application/json") => {
      provider.userInfo["/userinfo"] = { status, contentType, body };
    };

    it("returns the claims, with or without an ID token", async () => {
      expect((await userinfo()).name).toBe("Ada");
      expect(provider.requestsTo("/userinfo")[0].headers).toMatchObject({
        accept: "application/json",
        authorization: "Bearer tok",
      });
      expect((await userinfo(idToken("1"))).rawAttributes).toEqual({ sub: "1", name: "Ada" });
    });

    it("rejects another user's claims", async () => {
      await expect(userinfo(idToken("2"))).rejects.toThrow(Exception);
    });

    it("rejects claims without a sub", async () => {
      reply({ name: "Ada" });
      await expect(userinfo()).rejects.toThrow(Exception);
      await expect(userinfo(idToken("1"))).rejects.toThrow(Exception);
    });

    it("rejects a response of type application/jwt", async () => {
      const jwt = sign({ sub: "1", name: "Mallory" }, rsaKey(1), "RS256");
      reply(jwt, 200, "application/jwt");
      await expect(userinfo()).rejects.toThrow("not a JSON object");
      await expect(userinfo(idToken("1"))).rejects.toThrow("not a JSON object");
    });

    it("raises the gem's errors for a failure status", async () => {
      for (const [status, klass, message] of [
        [400, BadRequest, "API Access Failed"],
        [401, Unauthorized, "Access Token Invalid or Expired"],
        [403, Forbidden, "Insufficient Scope"],
        [500, HttpError, "Unknown HttpError"],
      ] as const) {
        reply({}, status);
        const error = await rejection(userinfo());
        expect(error).toBeInstanceOf(klass);
        expect(error.message).toBe(message);
      }
    });
  });
});
