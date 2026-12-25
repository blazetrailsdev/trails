import type { PackageParityConfig } from "../parity/lib/config.js";

const WIRE_LAYER = 'PERMANENT: docs/porting/out-of-scope.md § "dalli\'s wire layer is memjs".';

const FILES = ["/socket.rb", "/protocol/meta.rb", "/protocol/connection_manager.rb", "/protocol/request_formatter.rb", "/protocol/response_processor.rb", "/protocol/response_buffer.rb", "/pipelined_getter.rb", "/pipelined_setter.rb", "/pipelined_deleter.rb"];

const TESTS = [
  "/test_socket.rb",
  "/protocol/test_connection_manager.rb",
  "/protocol/test_request_formatter.rb",
  "/protocol/test_request_formatter_properties.rb",
  "/protocol/test_response_buffer.rb",
  "/protocol/test_response_processor.rb",
  "/protocol/test_response_processor_fuzz.rb",
  "/test_pipelined_getter.rb",
  "/test_pipelined_setter.rb",
  "/test_pipelined_deleter.rb",
];

export default {
  sources: [{ name: "dalli", version: "v5.5.0" }],
  units: [{ name: "dalli", tsRoot: "packages/dalli/lib", testRoot: "packages/dalli/test/", privates: true, extraSurface: "rowless" }],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [...FILES.map((pattern) => ({ pattern, package: "dalli", reason: WIRE_LAYER })), ...TESTS.map((testFile) => ({ testFile, package: "dalli", reason: WIRE_LAYER }))],
  conventions: {
    scopedSkipGroups: [
      {
        reason: WIRE_LAYER,
        names: [
          "flushed_write",
          "sock",
          "pipeline_response_setup",
          "pipeline_next_responses",
          "pipeline_abort",
          "pipeline_timed_out!",
          "pipeline_complete?",
          "held_replies?",
          "verify_pipelined_state",
          "pipelined_get",
          "pipelined_get_interleaved",
          "drain_pipeline_responses",
          "response_buffer",
          "expect_reply_keys",
          "unexpected_reply_key?",
          "reply_key_form",
          "abandon_pipeline",
          "finish_pipeline",
          "reconnect_on_pipeline_complete!",
          "raise_pipeline_closed",
          "clear_pipeline",
          "tombstone_kwargs",
        ],
        rubyFiles: ["protocol/base.rb"],
        packages: ["dalli"],
      },
      {
        reason: WIRE_LAYER,
        names: ["pipelined_getter", "pipelined_setter", "pipelined_deleter"],
        rubyFiles: ["client.rb"],
        packages: ["dalli"],
      },
    ],
  },
} satisfies PackageParityConfig;
