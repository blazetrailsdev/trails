export {
  createTrailsSolutionBuilder,
  ExitStatus,
  remapLine,
  type LineDelta,
  type PluginFactory,
  type TrailsBuildOptions,
  type TrailsSolutionBuilder,
  type TscDiagnostic,
  type TscPlugin,
  type VirtualizeOutput,
} from "@blazetrails/tsc-core";
export {
  chainLineMappings,
  templateStack,
  transpileTse,
  tseHandlerScope,
  tseLookupTransformer,
  virtualizeHandler,
  virtualizeTse,
  virtualizeTseWithDeltas,
} from "./plugins/tse.js";
export { decodeLineMappings } from "@blazetrails/tse-compiler";
export { buildViews, type BuildViewsOptions, type BuildViewsResult } from "./build-views.js";
export { watchViews, type WatchHandle, type WatchViewsOptions } from "./watch-views.js";
export { init as lspPluginInit } from "./lsp-plugin.js";
export { buildTemplates } from "./build-templates.js";
export { runCli } from "./cli.js";
export { buildAutoload, watchAutoload, watchSources } from "./build-autoload.js";
export {
  buildOpenapi,
  openapiDocument,
  OpenapiFormatter,
  type OpenapiResult,
  type OpenapiRoute,
} from "./plugins/openapi.js";
