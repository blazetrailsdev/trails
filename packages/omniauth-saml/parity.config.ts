import type { PackageParityConfig } from "../parity/lib/config.js";

const covered = (exports: string): string => `PERMANENT: covered by npm @node-saml/node-saml ${exports}; ruby-saml is not ported (RFC 0453-omniauth-saml-via-npm § 3).`;

const REQUESTS = covered("getAuthorizeUrlAsync, getLogoutUrlAsync, getLogoutResponseUrlAsync behind lib/ruby-saml");
const SIGNATURES = covered("validatePostResponseAsync, which checks the signature lib/ruby-saml/response.ts reads the assertion of");
const RECEIVED = covered("validatePostResponseAsync, with the checks it does not make in lib/ruby-saml");
const SUPPORT = covered("SamlConfig behind lib/ruby-saml/settings.ts");
const UNUSED = "PERMANENT: the strategy never calls it; ruby-saml is not ported (RFC 0453-omniauth-saml-via-npm § 3).";

const rubySaml = (reason: string, ...patterns: string[]) => patterns.map((pattern) => ({ pattern, package: "ruby-saml", reason }));

export default {
  sources: [
    { name: "omniauth-saml", version: "v2.2.5" },
    { name: "ruby-saml", version: "v1.18.1" },
  ],
  units: [
    {
      name: "omniauth-saml",
      tsRoot: "packages/omniauth-saml/lib/omniauth",
      testRoot: "packages/omniauth-saml/test/",
      testGlobs: ["packages/omniauth-saml/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [
    ...rubySaml(REQUESTS, "ruby-saml/authrequest.rb", "ruby-saml/logoutrequest.rb", "ruby-saml/slo_logoutresponse.rb"),
    ...rubySaml(SIGNATURES, "/xml_security.rb"),
    ...rubySaml(RECEIVED, "ruby-saml/response.rb", "ruby-saml/logoutresponse.rb", "ruby-saml/slo_logoutrequest.rb", "ruby-saml/saml_message.rb", "ruby-saml/attributes.rb"),
    ...rubySaml(SUPPORT, "ruby-saml/settings.rb", "ruby-saml/attribute_service.rb", "ruby-saml/metadata.rb", "ruby-saml/utils.rb", "ruby-saml/error_handling.rb", "ruby-saml/validation_error.rb", "ruby-saml/setting_error.rb", "ruby-saml/version.rb", "onelogin/ruby-saml.rb", "/ruby-saml.rb"),
    ...rubySaml(UNUSED, "ruby-saml/idp_metadata_parser.rb", "ruby-saml/http_error.rb", "ruby-saml/logging.rb"),
    { testFile: "_test.rb", package: "ruby-saml", reason: covered("and its own test suite") },
  ],
} satisfies PackageParityConfig;
