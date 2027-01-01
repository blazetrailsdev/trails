export { tokenize, TseSyntaxError, type Token, type TokenKind } from "./lexer.js";
export { parse, type TseAst, type TseNode } from "./parser.js";
export {
  compileJs,
  emitSteps,
  ARROW_BLOCK_RE,
  BLOCK_CLOSE_RE,
  BLOCK_MARK,
  CATCH_MARK,
  CONTEXT,
  unmarkBlocks,
  awaitFlowReads,
  awaitedValue,
  INSERTIONS,
  isInGenerator,
  layoutSection,
  FINALLY_MARK,
  FUNCTION_BLOCK_RE,
  netBraceDepth,
  withoutTrailingComments,
  type Awaits,
  type EmitJsOptions,
  type EmitStep,
  type EmitResult,
} from "./emit-js.js";
export { parseFilename, type ParsedFilename } from "./parse-filename.js";
export { parseLocalsSignature, LocalsSignatureError, type LocalEntry } from "./parse-locals.js";
export {
  generateSourceMap,
  decodeLineMappings,
  type RawSourceMap,
  type LineMapping,
} from "./source-map.js";
