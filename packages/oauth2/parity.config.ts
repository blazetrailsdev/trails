import type { PackageParityConfig } from "../parity/lib/config.js";

const FILES: Record<string, [string, string[]][]> = {
  oauth2: [
    ["oauth2-access-token", ["oauth2/access_token.rb", "oauth2/access_token_spec.rb"]],
    ["oauth2-client-and-response", ["oauth2/authenticator.rb", "oauth2/client.rb", "oauth2/authenticator_spec.rb", "oauth2/client_spec.rb"]],
    ["oauth2-response", ["oauth2/response.rb", "oauth2/response_spec.rb", "oauth2/error_spec.rb", "examples/google_spec.rb"]],
    ["oauth2-debug-logging", ["oauth2/sanitized_log_formatter.rb", "oauth2/sanitized_log_formatter_spec.rb"]],
    ["oauth2-token-requests-and-auth-code", ["strategy/base.rb", "strategy/auth_code.rb", "strategy/base_spec.rb", "strategy/auth_code_spec.rb"]],
    ["oauth2-remaining-grants", ["assertion", "client_credentials", "implicit", "password"].flatMap((name) => [`strategy/${name}.rb`, `strategy/${name}_spec.rb`])],
    ["oauth2-auth-sanitizer-logger", ["oauth2/auth_sanitizer_spec.rb", "auth/sanitizer/thing_filter_spec.rb"]],
  ],
  "snaky-hash": [["oauth2-snaky-hash-serializer", ["extensions.rb", "serializer.rb", "extensions_spec.rb", "serializer_spec.rb", "snake_spec.rb"]]],
  "auth-sanitizer": [["oauth2-auth-sanitizer-logger", ["sanitized_logger.rb", "value_sanitizer.rb", "filtered_attributes_spec.rb", "sanitized_logger_spec.rb", "thing_filter_spec.rb", "auth/sanitizer_spec.rb"]]],
};

export default {
  sources: [
    { name: "oauth2", version: "v2.1.0" },
    { name: "snaky_hash", version: "v2.0.9" },
    { name: "auth-sanitizer", version: "v0.2.7" },
  ],
  units: [
    { name: "oauth2", tsRoot: "packages/oauth2/lib", testRoot: "packages/oauth2/test/", testGlobs: ["packages/oauth2/test/{,strategy/,examples/}*.test.ts"], privates: true },
    { name: "snaky-hash", tsRoot: "packages/oauth2/lib/snaky-hash", testRoot: "packages/oauth2/test/snaky-hash/", testGlobs: ["packages/oauth2/test/snaky-hash/**/*.test.ts"], privates: true },
    { name: "auth-sanitizer", tsRoot: "packages/oauth2/lib/auth-sanitizer", testRoot: "packages/oauth2/test/auth-sanitizer/", testGlobs: ["packages/oauth2/test/auth-sanitizer/**/*.test.ts"], privates: true },
  ],
  unportedFiles: [
    ...Object.entries(FILES).flatMap(([pkg, rows]) => rows.flatMap(([story, files]) => files.map((file) => ({ ...(file.endsWith("_spec.rb") ? { testFile: file } : { pattern: file }), package: pkg, reason: `CONVERGEABLE ${story}` })))),
    { pattern: "loader.rb", testFile: "loader_spec.rb", package: "auth-sanitizer", reason: "PERMANENT: loads an isolated copy of the constant tree; ES modules are already isolated (RFC 0413 § 1)." },
  ],
} satisfies PackageParityConfig;
