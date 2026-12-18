import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const actioncontroller: Record<string, AssertionReceipt[]> = {
  "actioncontroller:controller/caching_test.rb › CollectionCacheTest › preserves order when reading from cache plus rendering":
    [
      {
        kind: "assert_select",
        value: "s::root",
        as: null,
        reason:
          'controller/caching_test.rb:426 `assert_select ":root", html: "<body><p>david, 1\\n  david, 2\\n  david, 3\\n\\n</p></body>"` matches the HTML4 parser\'s tree (a `<p>` around the text, no `<head>`); trails parses HTML5 only (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only")',
      },
    ],
  "actioncontroller:controller/parameter_encoding_test.rb › ParameterEncodingTest › does not raise an error when passed a param declared as ASCII-8BIT that contains invalid bytes":
    [
      {
        kind: "assert_equal",
        value: "s:ASCII-8BIT",
        as: null,
        reason:
          'parameter_encoding_test.rb:64 `assert_equal "ASCII-8BIT", @response.body` — a JS string carries no encoding tag and ruby-compat has no binary String carrier for a param value: `forceEncoding` returns a string for a string and `rbObjEncoding` answers UTF-8 for every string (packages/ruby-compat/lib/string/force-encoding.ts)',
      },
    ],
  "actioncontroller:controller/parameter_encoding_test.rb › ParameterEncodingTest › properly encodes all ASCII_8BIT parameters into binary":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'parameter_encoding_test.rb:57 `assert_equal ["ASCII-8BIT"], JSON.parse(@response.body).uniq` — a JS string carries no encoding tag and ruby-compat has no binary String carrier for a param value: `forceEncoding` returns a string for a string and `rbObjEncoding` answers UTF-8 for every string (packages/ruby-compat/lib/string/force-encoding.ts)',
      },
    ],
  "actioncontroller:controller/parameter_encoding_test.rb › ParameterEncodingTest › properly transcodes declared parameters into specified encodings":
    [
      {
        kind: "assert_equal",
        value: "s:Shift_JIS",
        as: null,
        reason:
          'parameter_encoding_test.rb:49 `assert_equal "Shift_JIS", JSON.parse(@response.body)["baz"]` — a JS string carries no encoding tag and ruby-compat has no binary String carrier for a param value: `forceEncoding` returns a string for a string and `rbObjEncoding` answers UTF-8 for every string (packages/ruby-compat/lib/string/force-encoding.ts)',
      },
    ],
  "actioncontroller:controller/parameter_encoding_test.rb › ParameterEncodingTest › properly transcodes parameters of the action specified by skip_parameter_encoding to ASCII_8BIT":
    [
      {
        kind: "assert_equal",
        value: "s:ASCII-8BIT",
        as: null,
        reason:
          'parameter_encoding_test.rb:42 `assert_equal "ASCII-8BIT", @response.body` — a JS string carries no encoding tag and ruby-compat has no binary String carrier for a param value: `forceEncoding` returns a string for a string and `rbObjEncoding` answers UTF-8 for every string (packages/ruby-compat/lib/string/force-encoding.ts)',
      },
    ],
  "actioncontroller:controller/routing_test.rb › LegacyRouteSetTests › id encoding": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'controller/routing_test.rb:112 `assert_equal ::Encoding::UTF_8, hash["id"].encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
    },
  ],
};

export const actiondispatch: Record<string, AssertionReceipt[]> = {
  "actiondispatch:dispatch/session/cookie_store_test.rb › CookieStoreTest › close raises when data overflows":
    [
      {
        kind: "assert_equal",
        value: "s:_myapp_session cookie overflowed with size 5626 bytes",
        as: "assert_equal",
        reason:
          "dispatch/session/cookie_store_test.rb:193 counts MRI's Marshal bytes for the session Hash; trails' Marshal.dump marks a plain object with `@__trails_object`, and byte-identical MRI Marshal output is out of scope by operator ruling (2026-12-18)",
      },
    ],
  "actiondispatch:dispatch/mapper_test.rb › MapperTest › deprecated hash": [
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:240 `mapper.get` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:244 `mapper.post` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:248 `mapper.put` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:252 `mapper.patch` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:256 `mapper.delete` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:260 `mapper.options` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:264 `mapper.connect` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:268 `mapper.match` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:276 `mapper.scope` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:284 `mapper.resource` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:288 `mapper.resources` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
  ],
  "actiondispatch:dispatch/mapper_test.rb › MapperTest › deprecated hash honors format false": [
    {
      kind: "assert_deprecated",
      value: null,
      as: null,
      reason:
        'dispatch/mapper_test.rb:229 `assert_deprecated(ActionDispatch.deprecator)` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
    },
  ],
  "actiondispatch:dispatch/param_builder_test.rb › ParamBuilderTest › nested parameters": [
    {
      kind: "assert_instance_of",
      value: null,
      as: "assert_nil",
      reason:
        'dispatch/param_builder_test.rb:21 `result[:foo]` is a HashWithIndifferentAccess; trails params are a null-prototype plain object, so the port asserts the prototype is null (packages/actionpack/CLAUDE.md, "Request params are a null-prototype plain object")',
    },
  ],
  "actiondispatch:dispatch/param_builder_test.rb › ParamBuilderTest › simple query string": [
    {
      kind: "assert_instance_of",
      value: null,
      as: "assert_nil",
      reason:
        'dispatch/param_builder_test.rb:15 `result` is a HashWithIndifferentAccess; trails params are a null-prototype plain object, so the port asserts the prototype is null (packages/actionpack/CLAUDE.md, "Request params are a null-prototype plain object")',
    },
  ],
  "actiondispatch:dispatch/request/multipart_params_parsing_test.rb › MultipartParamsParsingTest › parses mixed files":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'dispatch/request/multipart_params_parsing_test.rb:139 `files.bytesize` — rack.input stays one byte per character, but tag_multipart_encoding `body.force_encoding(UTF_8)` (rack parser.rb:483) only re-tags in Ruby; with no tag to set, forceEncoding must decode, and invalid UTF-8 cannot survive as a JS string — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "actiondispatch:dispatch/request/multipart_params_parsing_test.rb › MultipartParamsParsingTest › parses utf8 filename with percent character":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'dispatch/request/multipart_params_parsing_test.rb:86 `file.original_filename` is a binary String decoded only by UploadedFile#initialize\'s encode! rescue arm — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "actiondispatch:dispatch/request/session_test.rb › Request › SessionTest › dig": [
    {
      kind: "assert_nil",
      value: null,
      as: null,
      reason:
        'dispatch/request/session_test.rb:135 `assert_nil session.dig("one", :two)` — misses because `:two` is a Symbol and the stored key a String; a Ruby Symbol is a JS string (CLAUDE.md, "A Ruby Symbol is a JS string, never a JS `Symbol`")',
    },
  ],
  "actiondispatch:dispatch/response_test.rb › ResponseTest › respond_to? accepts include_private": [
    {
      kind: "assert",
      value: null,
      as: null,
      reason:
        'dispatch/response_test.rb:381 `assert @response.respond_to?(:method_missing, true)` — a JS method entry carries no visibility, so no private `method_missing` exists to answer only at `include_private` (docs/porting/visibility.md, "Method visibility is compile-time only")',
    },
  ],
  "actiondispatch:dispatch/routing_test.rb › TestRoutingMapper › scope with deprecated except hash option":
    [
      {
        kind: "assert_deprecated",
        value: null,
        as: null,
        reason:
          'dispatch/routing_test.rb:890 `assert_deprecated(ActionDispatch.deprecator)` — a trailing object is both the deprecated Hash and the keywords (packages/actionpack/CLAUDE.md, "A trailing options object is the keywords")',
      },
    ],
  "actiondispatch:dispatch/routing_test.rb › TestUrlGenerationErrors › URL helpers raise message with mixed parameters when generation fails":
    [
      {
        kind: "assert_raises",
        value: null,
        as: null,
        reason:
          'dispatch/routing_test.rb:4966-4977 `{ id: nil, "id" => "url-tested" }`, in the call and in the expected message — a Ruby Symbol is a JS string, so a JS object cannot hold both `:id` and `"id"` (CLAUDE.md, "A Ruby Symbol is a JS string, never a JS `Symbol`"; packages/actionpack/CLAUDE.md, "A `null` positional keeps its url-helper slot")',
      },
      {
        kind: "assert_match",
        value: null,
        as: null,
        reason:
          'dispatch/routing_test.rb:4966-4977 `{ id: nil, "id" => "url-tested" }`, in the call and in the expected message — a Ruby Symbol is a JS string, so a JS object cannot hold both `:id` and `"id"` (CLAUDE.md, "A Ruby Symbol is a JS string, never a JS `Symbol`"; packages/actionpack/CLAUDE.md, "A `null` positional keeps its url-helper slot")',
      },
      {
        kind: "assert_match",
        value: null,
        as: null,
        reason:
          'dispatch/routing_test.rb:4966-4977 `{ id: nil, "id" => "url-tested" }`, in the call and in the expected message — a Ruby Symbol is a JS string, so a JS object cannot hold both `:id` and `"id"` (CLAUDE.md, "A Ruby Symbol is a JS string, never a JS `Symbol`"; packages/actionpack/CLAUDE.md, "A `null` positional keeps its url-helper slot")',
      },
    ],
  "actiondispatch:dispatch/system_testing/driver_test.rb › DriverTest › initializing the driver with a browser":
    [
      {
        kind: "assert_instance_of",
        value: null,
        as: "assert_equal",
        reason:
          'dispatch/system_testing/driver_test.rb:17 `@browser.options` is a Playwright `LaunchOptions` plain object with no browser-specific options class, so its `args` are asserted (packages/actionpack/CLAUDE.md, "System testing runs on Vitest")',
      },
    ],
  "actiondispatch:dispatch/system_testing/driver_test.rb › DriverTest › initializing the driver with a headless chrome":
    [
      {
        kind: "assert_instance_of",
        value: null,
        as: "assert_equal",
        reason:
          'dispatch/system_testing/driver_test.rb:26 `@browser.options` is a Playwright `LaunchOptions` plain object with no browser-specific options class, so its `args` are asserted (packages/actionpack/CLAUDE.md, "System testing runs on Vitest")',
      },
    ],
  "actiondispatch:dispatch/system_testing/driver_test.rb › DriverTest › initializing the driver with a headless firefox":
    [
      {
        kind: "assert_instance_of",
        value: null,
        as: "assert_equal",
        reason:
          'dispatch/system_testing/driver_test.rb:45 `@browser.options` is a Playwright `LaunchOptions` plain object with no browser-specific options class, so its `args` are asserted (packages/actionpack/CLAUDE.md, "System testing runs on Vitest")',
      },
    ],
  "actiondispatch:dispatch/test_response_test.rb › TestResponseTest › JSON response Array pattern matching":
    [
      {
        kind: "assert_pattern",
        value: null,
        as: "assert_match",
        reason:
          "dispatch/test_response_test.rb:50 `assert_pattern { x => pattern }` is Ruby rightward pattern matching, which has no JS syntax; the port matches the same pattern with `toMatchObject`",
      },
    ],
  "actiondispatch:dispatch/test_response_test.rb › TestResponseTest › JSON response Hash pattern matching":
    [
      {
        kind: "assert_pattern",
        value: null,
        as: "assert_match",
        reason:
          "dispatch/test_response_test.rb:45 `assert_pattern { x => pattern }` is Ruby rightward pattern matching, which has no JS syntax; the port matches the same pattern with `toMatchObject`",
      },
    ],
  "actiondispatch:dispatch/uploaded_file_test.rb › UploadedFileTest › filename is different object":
    [
      {
        kind: "assert_not_equal",
        value: null,
        as: "assert_equal",
        reason:
          'dispatch/uploaded_file_test.rb:23 `assert_not_equal file_str.object_id, uf.original_filename.object_id` — a JS string has no identity, so the port asserts the copied value (docs/porting/strings.md, "Ruby Strings are JS string primitives")',
      },
    ],
};
