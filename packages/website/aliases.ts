import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Workspace package entry points, shared by `vite.config.ts` and
 * `vitest.config.ts` so the two cannot drift — a package aliased for the app
 * build but not for the test run fails to resolve only under vitest.
 */
export const packageEntries: Array<[string, string]> = [
  ["@blazetrails/activesupport", "../activesupport/lib/index.ts"],
  ["@blazetrails/ruby-compat", "../ruby-compat/lib/index.ts"],
  ["@blazetrails/arel", "../arel/lib/index.ts"],
  ["@blazetrails/activemodel", "../activemodel/lib/index.ts"],
  ["@blazetrails/activerecord/migration", "../activerecord/lib/migration.ts"],
  ["@blazetrails/activerecord/base", "../activerecord/lib/base.ts"],
  ["@blazetrails/activerecord/schema", "../activerecord/lib/schema.ts"],
  [
    "@blazetrails/activerecord/connection-adapters/sqlite3-adapter",
    "../activerecord/lib/connection-adapters/sqlite3-adapter.ts",
  ],
  ["@blazetrails/activerecord/connection-adapters", "../activerecord/lib/connection-adapters.ts"],
  ["@blazetrails/activerecord", "../activerecord/lib/index.ts"],
  ["@blazetrails/rack", "../rack/lib/index.ts"],
  [
    "@blazetrails/actionview/rails-dom-testing/assertions",
    "../actionview/lib/rails-dom-testing/assertions.ts",
  ],
  [
    "@blazetrails/actionview/rails-dom-testing/testing",
    "../actionview/lib/rails-dom-testing/testing.ts",
  ],
  ["@blazetrails/actionview", "../actionview/lib/index.ts"],
  ["@blazetrails/tse-compiler", "../tse-compiler/lib/index.ts"],
  ["@blazetrails/actionpack", "../actionpack/lib/index.ts"],
  ["@blazetrails/trailties/all", "../trailties/lib/all.ts"],
  ["@blazetrails/trailties/generators", "../trailties/lib/generators/index.ts"],
  ["@blazetrails/globalid/signed-global-id", "../globalid/lib/signed-global-id.ts"],
  ["@blazetrails/globalid", "../globalid/lib/index.ts"],
  ["@blazetrails/actioncable", "../actioncable/lib/index.ts"],
  ["@blazetrails/solid-queue", "../solid-queue/lib/index.ts"],
  ["@blazetrails/solid-cable", "../solid-cable/lib/index.ts"],
  ["@blazetrails/actionmailbox", "../actionmailbox/lib/index.ts"],
  ["@blazetrails/actiontext", "../actiontext/lib/index.ts"],
  ["@blazetrails/activestorage", "../activestorage/lib/index.ts"],
  ["@blazetrails/bcrypt", "../bcrypt/lib/index.ts"],
  ["@blazetrails/date", "../date/lib/index.ts"],
  ["@blazetrails/did-you-mean", "../did-you-mean/lib/index.ts"],
  ["@blazetrails/i18n", "../i18n/lib/index.ts"],
  ["@blazetrails/builder", "../builder/lib/builder.ts"],
  ["@blazetrails/marcel", "../marcel/lib/marcel.ts"],
  ["@blazetrails/web-push", "../web-push/lib/web-push.ts"],
  ["@blazetrails/jwt", "../jwt/lib/jwt.ts"],
  ["@blazetrails/surfguard", "../../examples/chat/packages/surfguard/lib/surfguard.ts"],
  ["@blazetrails/geared-pagination", "../geared-pagination/lib/index.ts"],
  ["@blazetrails/pagy", "../pagy/lib/index.ts"],
  ["@blazetrails/inertia", "../inertia/lib/index.ts"],
  ["@blazetrails/kaminari", "../kaminari/lib/index.ts"],
  ["@blazetrails/orm-adapter", "../orm-adapter/lib/index.ts"],
  ["@blazetrails/devise", "../devise/lib/index.ts"],
  ["@blazetrails/devise-i18n", "../devise-i18n/lib/devise-i18n.ts"],
  ["@blazetrails/trails-i18n", "../trails-i18n/lib/index.ts"],
  ["@blazetrails/devise-invitable", "../devise-invitable/lib/index.ts"],
  ["@blazetrails/devise-passwordless", "../devise-passwordless/lib/passwordless.ts"],
  ["@blazetrails/devise-security", "../devise-security/lib/index.ts"],
  ["@blazetrails/devise-two-factor", "../devise-two-factor/lib/devise-two-factor.ts"],
  ["@blazetrails/devise-webauthn", "../devise-webauthn/lib/webauthn.ts"],
  ["@blazetrails/ember-cli-trails/assets", "../ember-cli-trails/lib/assets/index.ts"],
  ["@blazetrails/ember-cli-trails", "../ember-cli-trails/lib/index.ts"],
  ["@blazetrails/aasm", "../aasm/lib/aasm.ts"],
  ["@blazetrails/discard", "../discard/lib/discard.ts"],
  ["@blazetrails/paper-trail", "../paper-trail/lib/index.ts"],
  ["@blazetrails/strong-migrations", "../strong-migrations/lib/index.ts"],
  ["@blazetrails/email-validator", "../email-validator/lib/trails-email-validator.ts"],
  ["@blazetrails/addressable", "../addressable/lib/uri.ts"],
  ["@blazetrails/autolink", "../autolink/lib/helpers.ts"],
  ["@blazetrails/jbuilder", "../jbuilder/lib/jbuilder.ts"],
  ["@blazetrails/lexxy", "../lexxy/lib/lexxy.ts"],
  ["@blazetrails/hashie", "../hashie/lib/hashie.ts"],
  ["@blazetrails/oauth2", "../oauth2/lib/oauth2.ts"],
  ["@blazetrails/omniauth", "../omniauth/lib/index.ts"],
  [
    "@blazetrails/omniauth-rails-csrf-protection",
    "../omniauth-rails-csrf-protection/lib/trails-csrf-protection.ts",
  ],
  ["@blazetrails/omniauth-openid", "../omniauth-openid/lib/omniauth-openid.ts"],
  [
    "@blazetrails/omniauth-openid-connect",
    "../omniauth-openid-connect/lib/omniauth-openid-connect.ts",
  ],
  ["@blazetrails/omniauth-saml", "../omniauth-saml/lib/omniauth-saml.ts"],
  ["@blazetrails/omniauth-auth0", "../omniauth-auth0/lib/omniauth-auth0.ts"],
  ["@blazetrails/omniauth-gitlab", "../omniauth-gitlab/lib/omniauth-gitlab.ts"],
  ["@blazetrails/omniauth-entra-id", "../omniauth-entra-id/lib/omniauth-entra-id.ts"],
  [
    "@blazetrails/omniauth-google-oauth2",
    "../omniauth-google-oauth2/lib/omniauth-google-oauth2.ts",
  ],
  ["@blazetrails/omniauth-oauth2", "../omniauth-oauth2/lib/omniauth-oauth2.ts"],
  ["@blazetrails/omniauth-facebook", "../omniauth-facebook/lib/omniauth-facebook.ts"],
  ["@blazetrails/omniauth-github", "../omniauth-github/lib/omniauth-github.ts"],
  ["@blazetrails/pundit", "../pundit/lib/pundit.ts"],
  ["@blazetrails/rotp", "../rotp/lib/rotp.ts"],
  ["@blazetrails/flipper", "../flipper/lib/flipper.ts"],
  ["@blazetrails/state-machines", "../state-machines/lib/state-machines.ts"],
  [
    "@blazetrails/state-machines-activemodel",
    "../state-machines-activemodel/lib/state-machines-activemodel.ts",
  ],
  [
    "@blazetrails/state-machines-activerecord",
    "../state-machines-activerecord/lib/state-machines-activerecord.ts",
  ],
  ["@blazetrails/state-machines-audit-trail", "../state-machines-audit-trail/lib/audit-trail.ts"],
  [
    "@blazetrails/state-machines-diagram",
    "../state-machines-diagram/lib/state-machines-diagram.ts",
  ],
  [
    "@blazetrails/state-machines-graphviz",
    "../state-machines-graphviz/lib/state-machines-graphviz.ts",
  ],
  ["@blazetrails/sanitize", "../sanitize/lib/sanitize.ts"],
  ["@blazetrails/useragent", "../useragent/lib/user-agent.ts"],
  ["@blazetrails/chunky-png", "../chunky-png/lib/chunky-png.ts"],
  ["@blazetrails/rqrcode-core", "../rqrcode-core/lib/rqrcode-core.ts"],
  ["@blazetrails/rqrcode", "../rqrcode/lib/rqrcode.ts"],
  ["@blazetrails/dotenv", "../dotenv/lib/index.ts"],
  ["@blazetrails/lograge", "../lograge/lib/index.ts"],
  [
    "@blazetrails/letter-opener/letter-opener-web",
    "../letter-opener/lib/letter-opener-web/index.ts",
  ],
  ["@blazetrails/letter-opener", "../letter-opener/lib/index.ts"],
  [
    "@blazetrails/platform-agent",
    "../../examples/chat/packages/platform-agent/lib/platform-agent.ts",
  ],
  ["@blazetrails/chronic", "../chronic/lib/chronic.ts"],
  ["@blazetrails/redis-client", "../redis-client/lib/index.ts"],
  ["@blazetrails/dalli", "../dalli/lib/index.ts"],
  ["@blazetrails/tzinfo", "../tzinfo/lib/index.ts"],
  ["@blazetrails/et-orbi", "../et-orbi/lib/et-orbi.ts"],
  ["@blazetrails/raabro", "../raabro/lib/raabro.ts"],
  ["@blazetrails/connection-pool", "../connection-pool/lib/index.ts"],
  ["@blazetrails/cbor", "../cbor/lib/index.ts"],
  ["@blazetrails/android-key-attestation", "../android-key-attestation/lib/index.ts"],
  ["@blazetrails/tpm-key-attestation/bin-data", "../tpm-key-attestation/lib/bin-data.ts"],
  [
    "@blazetrails/tpm-key-attestation/openssl/signature-algorithm",
    "../tpm-key-attestation/lib/openssl/signature-algorithm.ts",
  ],
  ["@blazetrails/tpm-key-attestation", "../tpm-key-attestation/lib/index.ts"],
  ["@blazetrails/webauthn/fake-client", "../webauthn/lib/fake-client.ts"],
  ["@blazetrails/webauthn/u2f-migrator", "../webauthn/lib/u2f-migrator.ts"],
  ["@blazetrails/webauthn", "../webauthn/lib/index.ts"],
  ["@blazetrails/msgpack", "../msgpack/lib/index.ts"],
  ["@blazetrails/sqlite3/engine/better-sqlite3", "../sqlite3/lib/engine/better-sqlite3.ts"],
  ["@blazetrails/sqlite3/engine/libsql", "../sqlite3/lib/engine/libsql.ts"],
  ["@blazetrails/sqlite3/engine/bun-sqlite", "../sqlite3/lib/engine/bun-sqlite.ts"],
  ["@blazetrails/sqlite3/engine/node-sqlite", "../sqlite3/lib/engine/node-sqlite.ts"],
  ["@blazetrails/sqlite3/engine/expo-sqlite", "../sqlite3/lib/engine/expo-sqlite.ts"],
  ["@blazetrails/sqlite3", "../sqlite3/lib/index.ts"],
  ["@blazetrails/nokogiri", "../nokogiri/lib/index.ts"],
];

/**
 * Subpath prefixes, applied ahead of the bare package entries above so a
 * deep import (`@blazetrails/activesupport/temporal`) is not rewritten into
 * `…/src/index.ts/temporal`. The app build externalizes those subpaths
 * instead, so these are only used by vitest.
 */
export const subpathPrefixes: Array<[string, string]> = [
  ["@blazetrails/activesupport/", "../activesupport/lib/"],
  ["@blazetrails/ruby-compat/", "../ruby-compat/lib/"],
  ["@blazetrails/arel/test", "../arel/test"],
];

export function resolveEntries(entries: Array<[string, string]>): Array<[string, string]> {
  return entries.map(([name, entry]) => [
    name,
    path.resolve(__dirname, entry) + (entry.endsWith("/") ? "/" : ""),
  ]);
}
