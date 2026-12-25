import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [
    { name: "rails", version: "v8.1.4.1" },
    { name: "rails-dom-testing", version: "v2.3.0" },
  ],
  units: [
    { name: "actionview", tsRoot: "packages/actionview/lib", testRoot: "packages/actionview/test/", privates: true, extraSurface: "tagged-only" },
    { name: "rails-dom-testing", tsRoot: "packages/actionview/lib/rails-dom-testing", testRoot: "packages/actionview/test/rails-dom-testing/assertions/", testGlobs: ["packages/actionview/test/rails-dom-testing/**/*.test.ts"], extraSurface: "rowless" },
  ],
  exempt: {
    hookDefinition: { actionview: "CONVERGEABLE hook-definitions-scored-in-the-rails-units" },
    armThrow: { "rails-dom-testing": "CONVERGEABLE arm-throw-enroll-all" },
    inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all",
    inlinedFromTags: { "rails-dom-testing": "CONVERGEABLE inlined-from-tags-enroll-all" },
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
  unportedFiles: [
    {
      pattern: "template/handlers/erb/erubi.rb",
      package: "actionview",
      reason:
        "`Handlers::ERB::Erubi` (erubi.rb:9-83) is the Erubi step, and packages/actionview/CLAUDE.md " +
        '§ "Templates are precompiled" rules that `compileJs` in `@blazetrails/tse-compiler` ' +
        "is that step. Its members answer them in `tse-compiler/lib/emit-js.ts`: `initialize`'s " +
        "`bufvar` / `preamble` / `postamble` / `escapefunc` are `EmitJsOptions` read by `emit`; " +
        "`add_text` is `emitNode`'s `text` arm (`safeAppend`); `add_expression` is its `expr` / " +
        "`rawExpr` arms and `emit`'s `blockExpr` arm (`BLOCK_EXPR`); `add_code` is the `code` " +
        "arm; `add_postamble` is `emit`'s `options.postamble`. `flush_newline_if_pending` has no " +
        "member: `emit`'s `push` pads to each node's source line, which is what Rails' pending " +
        "newlines keep, so the backtrace line matches the template's.",
    },
    {
      pattern: "render_parser/ripper_render_parser.rb",
      package: "actionview",
      reason: "`RenderParser::RipperRenderParser` (ripper_render_parser.rb) is the parser Rails falls back to " + "when the `prism` gem is missing (render_parser.rb:28-37). trails has one parser, " + "`PrismRenderParser`, which is `RenderParser::Default`. PERMANENT.",
    },
  ],
} satisfies PackageParityConfig;
