import type { PackageParityConfig } from "../parity/lib/config.js";

const ALIAS_REASON = "RFC 0168-rack-cache-gem-port Non-goals: a deprecated alias file that only " + "warns and requires its renamed sibling; the sibling is the port.";

export default {
  sources: [{ name: "rack-cache", version: "v1.17.0" }],
  units: [{ name: "rack-cache", tsRoot: "packages/rack-cache/lib", testRoot: "packages/rack-cache/test/", privates: true, extraSurface: "rowless" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      package: "rack-cache",
      pattern: "/app_engine.rb",
      reason: "RFC 0168-rack-cache-gem-port Non-goals: `Rack::Cache::AppEngine` wraps JRuby's " + "Google App Engine memcache service (`app_engine.rb:5-13`), which has no Node runtime.",
    },
    { package: "rack-cache", pattern: "/appengine.rb", reason: ALIAS_REASON },
    { package: "rack-cache", pattern: "/cachecontrol.rb", reason: ALIAS_REASON },
    { package: "rack-cache", pattern: "/entitystore.rb", reason: ALIAS_REASON },
    { package: "rack-cache", pattern: "/metastore.rb", reason: ALIAS_REASON },
    { package: "rack-cache", pattern: "/rack-cache.rb", reason: ALIAS_REASON },
  ],
} satisfies PackageParityConfig;
