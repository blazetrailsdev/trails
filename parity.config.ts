import {
  checkPackageSources,
  defineParityConfig,
  loadPackageParityConfigs,
  mergePackageConventions,
  packageMarks,
} from "@blazetrails/parity/config";
import {
  INHERITANCE_SKIP_CLASSES,
  PHRASE_RENAMES,
  PROTOCOL_DEFINITION_NAMES,
  RUBY_FILE_TS_OVERRIDE_GROUPS,
  SCOPED_SKIP_GROUPS,
  SKIP_GROUPS,
  TOKEN_RENAMES,
  TS_CLASS_RENAMES,
} from "./parity/conventions.js";
import { SOURCES } from "./vendor/sources.js";

const packageConfigs = await loadPackageParityConfigs(import.meta.dirname);
checkPackageSources(SOURCES, packageConfigs);

export default defineParityConfig({
  sources: SOURCES,
  eslintManifestDir: "packages/parity/eslint",
  packages: packageConfigs.flatMap((c) => c.units),
  marks: packageMarks(packageConfigs),
  conventions: mergePackageConventions(
    {
      pathSegmentAliases: { yarn: "pnpm", railtie: "trailtie", railties: "trailties" },
      rubyFileTsOverrideGroups: RUBY_FILE_TS_OVERRIDE_GROUPS,
      tokenRenames: TOKEN_RENAMES,
      tsClassRenames: TS_CLASS_RENAMES,
      phraseRenames: PHRASE_RENAMES,
      rubyOnlyClasses: [],
      inheritanceSkipClasses: INHERITANCE_SKIP_CLASSES,
      arityOverrideGroups: [],
      protocolDefinitionNames: PROTOCOL_DEFINITION_NAMES,
      skipGroups: SKIP_GROUPS,
      scopedSkipGroups: SCOPED_SKIP_GROUPS,
    },
    packageConfigs,
  ),
  // prettier-ignore
  enrollment: {
    protocolDefinition: ["abstractcontroller", "actioncontroller", "actiondispatch", "actionview", "activemodel", "activerecord", "activerecord-test-support", "activesupport", "arel", "bcrypt", "did-you-mean", "globalid", "i18n", "mysql2", "pg", "rack", "rack-session", "rack-test", "ruby-compat", "sqlite3", "thor", "trailties", "warden", "actionpackversion", "actioncable", "activejob", "actionmailer", "activestorage", "actionmailbox", "actiontext", "rack-cors", "rack-attack", "rack-proxy", "rack-protection", "rack-cache", "rackup", "msgpack", "marcel", "builder", "mini-magick", "image-processing", "rake", "zeitwerk", "date", "rails-dom-testing", "rails-html-sanitizer", "loofah", "crass", "autolink", "erubi", "solid-cache", "solid-queue", "solid-cable", "raabro", "et-orbi", "chronic", "mini-mime", "net-smtp", "listen", "turbo-rails", "stimulus-rails", "vite-assets", "vite-trails", "rqrcode-core", "rqrcode", "web-push", "jbuilder", "geared-pagination", "lexxy", "useragent", "fugit", "mail", "racc", "controller-testing", "responders", "orm-adapter", "addressable", "jwt", "devise", "libxml-ruby", "chunky-png", "tzinfo", "pagy", "connection-pool", "redis", "dalli"],
    protocolCall: ["abstractcontroller", "actioncontroller", "actiondispatch", "actionview", "activemodel", "activerecord", "activerecord-test-support", "activesupport", "arel", "bcrypt", "did-you-mean", "globalid", "i18n", "mysql2", "pg", "rack", "rack-session", "rack-test", "ruby-compat", "sqlite3", "thor", "trailties", "warden", "actionpackversion", "actioncable", "activejob", "actionmailer", "activestorage", "actionmailbox", "actiontext", "rack-cors", "rack-attack", "rack-proxy", "rack-protection", "rack-cache", "rackup", "msgpack", "marcel", "builder", "mini-magick", "image-processing", "rake", "zeitwerk", "date", "rails-dom-testing", "rails-html-sanitizer", "loofah", "crass", "autolink", "erubi", "solid-cache", "solid-queue", "solid-cable", "raabro", "et-orbi", "chronic", "mini-mime", "net-smtp", "listen", "turbo-rails", "stimulus-rails", "vite-assets", "vite-trails", "rqrcode-core", "rqrcode", "web-push", "jbuilder", "geared-pagination", "lexxy", "useragent", "fugit", "mail", "racc", "controller-testing", "responders", "orm-adapter", "addressable", "jwt", "devise", "libxml-ruby", "chunky-png", "tzinfo", "pagy", "connection-pool", "redis", "dalli"],
    rubyCompatCalls: ["abstractcontroller", "actioncontroller", "actioncable", "actiondispatch", "actionpackversion", "actionview", "activejob", "actionmailer", "actionmailbox", "actiontext", "activestorage", "activemodel", "activerecord", "activerecord-test-support", "activesupport", "arel", "bcrypt", "builder", "chronic", "crass", "date", "did-you-mean", "erubi", "et-orbi", "raabro", "zeitwerk", "fugit", "globalid", "i18n", "image-processing", "libxml-ruby", "loofah", "mail", "marcel", "mini-magick", "listen", "jwt", "web-push", "geared-pagination", "addressable", "autolink", "chunky-png", "rqrcode-core", "jbuilder", "rqrcode", "mini-mime", "net-smtp", "msgpack", "mysql2", "nokogiri", "pg", "racc", "rack", "rack-cache", "rack-cors", "rack-attack", "rack-proxy", "rack-protection", "rack-session", "rack-test", "rackup", "rails-dom-testing", "rails-html-sanitizer", "rake", "solid-cable", "solid-cache", "solid-queue", "sqlite3", "stimulus-rails", "thor", "trailties", "turbo-rails", "tzinfo", "vite-assets", "vite-trails", "warden", "lexxy", "useragent", "controller-testing", "responders", "orm-adapter", "devise", "chat", "platform-agent", "surfguard", "pagy", "connection-pool", "redis", "dalli"],
    namingShape: ["activerecord", "actionpack", "actionview", "activemodel", "activesupport", "trailties", "ruby-compat", "warden", "autolink", "arel", "actioncable", "activejob", "actionmailer", "activestorage", "actionmailbox", "actiontext", "rack", "rack-session", "rack-cors", "rack-attack", "rack-proxy", "rack-protection", "rack-test", "rack-cache", "rackup", "did-you-mean", "globalid", "bcrypt", "msgpack", "mysql2", "pg", "sqlite3", "marcel", "builder", "mini-magick", "image-processing", "rake", "thor", "zeitwerk", "date", "nokogiri", "libxml-ruby", "i18n", "solid-cache", "tzinfo", "solid-queue", "solid-cable", "raabro", "et-orbi", "fugit", "chronic", "mail", "mini-mime", "net-smtp", "listen", "vite-assets", "vite-trails", "rqrcode-core", "chunky-png", "rqrcode", "jwt", "web-push", "jbuilder", "addressable", "geared-pagination", "html-sanitizer", "tse-compiler", "turbo", "stimulus", "lexxy", "useragent", "controller-testing", "responders", "orm-adapter", "devise", "pagy", "connection-pool", "redis", "dalli"],
    callArgsNaming: ["abstractcontroller", "actioncable", "actioncontroller", "activemodel", "activesupport", "activerecord", "activerecord-test-support", "arel", "bcrypt", "builder", "chronic", "did-you-mean", "et-orbi", "raabro", "zeitwerk", "fugit", "globalid", "i18n", "marcel", "mini-magick", "rack", "rack-session", "rack-test", "rails-dom-testing", "warden", "lexxy", "actiondispatch", "rack-proxy", "rack-protection", "rack-cache", "nokogiri", "racc", "crass", "activestorage", "vite-assets", "turbo-rails", "tzinfo", "sqlite3", "jbuilder", "rqrcode-core", "chunky-png", "jwt", "web-push", "addressable", "mail", "net-smtp", "actionmailer", "activejob", "solid-queue", "solid-cache", "solid-cable", "actiontext", "thor", "rake", "useragent", "controller-testing", "responders", "orm-adapter", "trailties", "devise", "rack-attack", "pagy", "connection-pool", "redis", "dalli"],
  },
});
