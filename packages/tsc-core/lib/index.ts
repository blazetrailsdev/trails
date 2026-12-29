export type { LineDelta, TscPlugin, VirtualizeOutput } from "./plugin.js";
export { remapLine } from "./remap.js";
export { tseLines, tsePosition, type TseLines } from "./tse-position.js";
export { ExitStatus, type TscDiagnostic, type TscDiagnosticPosition } from "./diagnostic.js";
export {
  createTrailsSolutionBuilder,
  type PluginFactory,
  type TrailsBuildOptions,
  type TrailsSolutionBuilder,
} from "./build.js";
export {
  createVirtualizedProgram,
  remapProgramDiagnostics,
  type VirtualizedProgramOptions,
} from "./program.js";
