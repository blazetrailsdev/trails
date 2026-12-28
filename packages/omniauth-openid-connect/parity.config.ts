import type { PackageParityConfig } from "../parity/lib/config.js";

const RFC = "RFC 0452-omniauth-openid-connect-via-npm";
const covered = (by: string): string => `PERMANENT: covered by ${by}; the gem is not ported (${RFC} § 5).`;
const unused = (what: string): string => `PERMANENT: ${what}; the strategy never calls it (${RFC} § 5).`;

const rows = (pkg: string, reason: string, ...patterns: string[]) => patterns.map((pattern) => ({ pattern, package: pkg, reason }));

const CONNECT = "openid-connect";
const JWT = "json-jwt";
const OAUTH2 = "rack-oauth2";
const PROVIDER_SIDE = unused("OpenID Provider side, and trails is relying-party only");
const SPECS = covered("the adapter, with its own .trails.test.ts files");

export default {
  sources: [
    { name: "omniauth_openid_connect", version: "v0.8.2" },
    { name: "openid_connect", version: "v2.5.0" },
    { name: "json-jwt", version: "v1.17.2" },
    { name: "rack-oauth2", version: "v2.3.0" },
    { name: "swd", version: "v2.0.3" },
    { name: "webfinger", version: "v2.1.3" },
  ],
  units: [
    {
      name: "omniauth-openid-connect",
      tsRoot: "packages/omniauth-openid-connect/lib/omniauth",
      testRoot: "packages/omniauth-openid-connect/test/",
      testGlobs: ["packages/omniauth-openid-connect/test/lib/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [
    ...rows(CONNECT, covered("oauth4webapi's userInfoRequest and processUserInfoResponse, in openid-connect/access-token.ts"), "openid_connect/access_token.rb"),
    ...rows(CONNECT, covered("openid-connect/client.ts"), "openid_connect/client.rb"),
    ...rows(CONNECT, covered("oauth4webapi's discoveryRequest and processDiscoveryResponse, in openid-connect/config.ts"), "openid_connect/discovery/provider/config.rb", "openid_connect/discovery/provider/config/"),
    ...rows(CONNECT, covered("openid-connect/provider.ts"), "openid_connect/discovery/provider.rb"),
    ...rows(CONNECT, covered("openid-connect/exception.ts"), "openid_connect/discovery.rb", "openid_connect/exception.rb"),
    ...rows(CONNECT, covered("openid-connect/id-token.ts"), "openid_connect/response_object/id_token.rb"),
    ...rows(CONNECT, covered("openid-connect/user-info.ts"), "openid_connect/response_object/user_info.rb", "openid_connect/response_object/user_info/"),
    ...rows(CONNECT, covered("the attributes each adapter class reads"), "openid_connect/connect_object.rb", "openid_connect/response_object.rb"),
    ...rows(CONNECT, covered("openid-connect/http-client.ts"), "/openid_connect.rb"),
    ...rows(CONNECT, unused("mutual TLS, which fetch cannot do"), "openid_connect/access_token/mtls.rb"),
    ...rows(CONNECT, unused("dynamic registration"), "openid_connect/client/registrar.rb"),
    ...rows(CONNECT, unused("request objects"), "openid_connect/request_object.rb", "openid_connect/request_object/", "openid_connect/jwtnizable.rb"),
    ...rows(CONNECT, PROVIDER_SIDE, "rack/oauth2/server/"),
    ...rows(JWT, covered("@blazetrails/jwt, in json-jwt/jwt.ts"), "json/jose.rb", "json/jws.rb", "json/jwt.rb"),
    ...rows(JWT, covered("@blazetrails/jwt, in json-jwt/jwk.ts"), "json/jwk.rb", "json/jwk/jwkizable.rb", "json/jwk/set.rb"),
    ...rows(JWT, unused("encrypted tokens"), "json/jwe.rb"),
    ...rows(JWT, unused("the caching key-set fetcher"), "json/jwk/set/"),
    ...rows(
      OAUTH2,
      covered("oauth4webapi's genericTokenEndpointRequest, in rack-oauth2/client.ts"),
      "rack/oauth2/client.rb",
      "rack/oauth2/client/error.rb",
      "rack/oauth2/client/grant.rb",
      "rack/oauth2/client/grant/authorization_code.rb",
      "rack/oauth2/client/grant/client_credentials.rb",
      "rack/oauth2/urn.rb",
      "/rack/oauth2.rb",
    ),
    ...rows(OAUTH2, covered("rack-oauth2/util.ts"), "rack/oauth2/util.rb"),
    ...rows(OAUTH2, covered("openid-connect/access-token.ts"), "rack/oauth2/access_token.rb", "rack/oauth2/access_token/authenticator.rb", "rack/oauth2/access_token/bearer.rb"),
    ...rows(OAUTH2, unused("mutual TLS, which fetch cannot do"), "rack/oauth2/access_token/mtls.rb"),
    ...rows(OAUTH2, unused("a grant type"), "rack/oauth2/client/grant/jwt_bearer.rb", "rack/oauth2/client/grant/password.rb", "rack/oauth2/client/grant/refresh_token.rb", "rack/oauth2/client/grant/saml2_bearer.rb", "rack/oauth2/client/grant/token_exchange.rb"),
    ...rows(OAUTH2, PROVIDER_SIDE, "rack/oauth2/server.rb", "rack/oauth2/server/"),
    ...rows("swd", covered("oauth4webapi's discoveryRequest, in openid-connect/config.ts"), "/swd.rb", "swd/"),
    ...rows("webfinger", covered("openid-connect/provider.ts"), "/webfinger.rb", "webfinger/"),
    ...[CONNECT, JWT, OAUTH2, "swd", "webfinger"].map((pkg) => ({ testFile: "_spec", package: pkg, reason: SPECS })),
  ],
} satisfies PackageParityConfig;
