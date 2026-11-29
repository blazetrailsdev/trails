export type { LineDelta, TscPlugin, VirtualizeOutput } from "./plugin.js";
export {
  buildCompilerHost,
  type BuildCompilerHostOptions,
  type TrailsCompilerHost,
} from "./host.js";
export {
  createTrailsProgram,
  createPlainProgram,
  type CreateTrailsProgramOptions,
  type TrailsProgram,
} from "./program.js";
export {
  createTrailsSolutionBuilder,
  type PluginFactory,
  type TrailsBuildOptions,
  type TrailsSolutionBuilder,
} from "./build.js";
export { remapDiagnostics, remapLine } from "./remap.js";
export {
  transpileTse,
  tseHandlerScope,
  tseLookupTransformer,
  virtualizeHandler,
  virtualizeTse,
  virtualizeTseWithDeltas,
} from "./plugins/tse.js";
export { decodeLineMappings } from "@blazetrails/tse-compiler";
export {
  buildViews,
  chainLineMappings,
  type BuildViewsOptions,
  type BuildViewsResult,
} from "./build-views.js";
export { watchViews, type WatchHandle, type WatchViewsOptions } from "./watch-views.js";
export { init as lspPluginInit } from "./lsp-plugin.js";
export { buildTemplates } from "./build-templates.js";
export { runCli } from "./cli.js";
export { buildAutoload } from "./build-autoload.js";
export {
  buildOpenapi,
  openapiDocument,
  OpenapiFormatter,
  type OpenapiResult,
  type OpenapiRoute,
} from "./plugins/openapi.js";
