import type { PackageParityConfig } from "../parity/lib/config.js";

const COMPILER = 'PERMANENT: packages/ruby-compat/CLAUDE.md § "racc\'s grammar compiler is not ported (`bin/racc`, `Racc::Grammar`)".';

const COMPILER_FILES = ["grammarfileparser.rb", "grammar.rb", "state.rb", "iset.rb", "statetransitiontable.rb", "parserfilegenerator.rb", "logfilegenerator.rb", "sourcetext.rb", "debugflags.rb", "info.rb", "static.rb"];

export default {
  sources: [
    { name: "racc", version: "v1.8.1" },
    { name: "ruby", version: "v3.3.11" },
  ],
  units: [
    { name: "racc", tsRoot: "packages/ruby-compat/lib/racc", testRoot: "packages/ruby-compat/test/racc/", testGlobs: ["packages/ruby-compat/test/racc/**/*.test.ts"] },
    { name: "ruby-compat", tsRoot: "packages/ruby-compat/lib", testRoot: "packages/ruby-compat/test/", extraSurface: "tagged-only" },
  ],
  exempt: {
    rubyCompatCalls: { "ruby-compat": "PERMANENT" },
    callArgsNaming: { "ruby-compat": "PERMANENT" },
    armThrow: { racc: "CONVERGEABLE arm-throw-enroll-all" },
    paramNames: { racc: "CONVERGEABLE param-names-enroll-all" },
    extraSurface: { racc: "CONVERGEABLE extra-surface-enroll-all" },
    inlinedFromTags: { racc: "CONVERGEABLE inlined-from-tags-enroll-all" },
    testGates: "CONVERGEABLE test-gates-enroll-all",
    extraSurfaceAllowed: { "ruby-compat": "PERMANENT" },
  },
  unportedFiles: [
    ...COMPILER_FILES.map((file) => ({
      pattern: `/${file}`,
      package: "racc",
      reason: `Part of the racc grammar compiler. ${COMPILER}`,
    })),
    {
      testFile: "/test_chk_y.rb",
      package: "racc",
      reason: `Compiles test/assets/chk.y. ${COMPILER}`,
    },
    { testFile: "/test_grammar.rb", package: "racc", reason: `Builds a Racc::Grammar. ${COMPILER}` },
    {
      testFile: "/test_grammar_file_parser.rb",
      package: "racc",
      reason: `Drives Racc::GrammarFileParser. ${COMPILER}`,
    },
    {
      testFile: "/test_parser_text.rb",
      package: "racc",
      reason: `Evals Racc::PARSER_TEXT, the runtime source the generator embeds. ${COMPILER}`,
    },
    {
      testFile: "/test_racc_command.rb",
      package: "racc",
      reason: `Every test runs the racc command. ${COMPILER}`,
    },
    {
      testFile: "/test_scan_y.rb",
      package: "racc",
      reason: `Compiles test/assets/scan.y. ${COMPILER}`,
    },
  ],
} satisfies PackageParityConfig;
