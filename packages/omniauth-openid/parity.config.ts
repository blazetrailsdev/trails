import type { PackageParityConfig } from "../parity/lib/config.js";

const covered = (exports: string): string => `PERMANENT: covered by npm openid ${exports}; ruby-openid is not ported (RFC 0399-omniauth-openid-via-npm § 3).`;

const CONSUMER = covered("RelyingParty#authenticate, RelyingParty#verifyAssertion, discover, with the signed-field check added in rack/openid.ts");
const DISCOVERY = covered("discover");
const ASSOCIATION = covered("associate, with its Diffie-Hellman MAC key derived in rack/openid.ts");
const EXTENSIONS = covered("SimpleRegistration, AttributeExchange, PAPE, OAuthHybrid, UserInterface");
const STORE = covered("saveAssociation, loadAssociation, removeAssociation");
const SUPPORT = covered("RelyingParty realm handling, URL normalization and its axios HTTP fetch");
const SERVER = "PERMANENT: OpenID Provider side; trails is relying-party only and npm openid has no OP (RFC § 3).";
const BACKEND_STORE = "PERMANENT: replaced by the Rack::OpenID store adapter (RFC § 4).";

const rubyOpenid = (reason: string, ...patterns: string[]) => patterns.map((pattern) => ({ pattern, package: "ruby-openid", reason }));

export default {
  sources: [
    { name: "omniauth-openid", version: "v2.0.2" },
    { name: "rack-openid", version: "v1.4.2" },
    { name: "ruby-openid", version: "v2.9.2" },
  ],
  units: [
    {
      name: "omniauth-openid",
      tsRoot: "packages/omniauth-openid/lib/omniauth",
      testRoot: "packages/omniauth-openid/test/",
      testGlobs: ["packages/omniauth-openid/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "rack-openid",
      tsRoot: "packages/omniauth-openid/lib/rack",
      testRoot: "packages/omniauth-openid/test/rack/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    ...rubyOpenid(CONSUMER, "openid/consumer.rb", "openid/consumer/"),
    ...rubyOpenid(DISCOVERY, "openid/yadis/"),
    ...rubyOpenid(ASSOCIATION, "openid/association.rb", "openid/dh.rb", "openid/cryptutil.rb", "openid/kvform.rb", "openid/kvpost.rb", "openid/message.rb", "hmac/"),
    ...rubyOpenid(EXTENSIONS, "openid/extension.rb", "openid/extensions/"),
    ...rubyOpenid(STORE, "openid/store/interface.rb", "openid/store/memory.rb", "openid/store/nonce.rb"),
    ...rubyOpenid(SUPPORT, "openid/trustroot.rb", "openid/urinorm.rb", "openid/util.rb", "openid/fetchers.rb", "openid/protocolerror.rb", "openid/version.rb", "/openid.rb", "/ruby-openid.rb"),
    ...rubyOpenid(SERVER, "openid/server.rb"),
    ...rubyOpenid(BACKEND_STORE, "openid/store/filesystem.rb", "openid/store/memcache.rb"),
    { testFile: "/test_", package: "ruby-openid", reason: covered("and its own test suite") },
  ],
} satisfies PackageParityConfig;
