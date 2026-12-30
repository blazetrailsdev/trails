export { type TemplateHandler, type RenderContext, Handlers } from "./template/handlers.js";
export { Raw as RawHandler } from "./template/handlers/raw.js";
export {
  TSE as TseHandler,
  type TseTemplate,
  type TseImplementation,
} from "./template/handlers/tse.js";

export { Template } from "./template.js";
export { TopLevel } from "@blazetrails/activesupport";
export type { ConstantTable } from "@blazetrails/ruby-compat/object";
export type {
  ControllerDelegate,
  ControllerLike,
  ViewAssigns,
} from "./helpers/controller-helper.js";
export type { BacktraceLocation, Spot } from "./template/handlers/tse.js";

export { FileSystemResolver, PathParser, Resolver } from "./template/resolver.js";
export { UnboundTemplate } from "./unbound-template.js";

export { LookupContext, DetailsKey } from "./lookup-context.js";

export {
  MissingTemplate,
  StrictLocalsError,
  TemplateError,
  WrongEncodingError,
} from "./template/error.js";

export { PathRegistry } from "./path-registry.js";
export { ViewReloader } from "./cache-expiry.js";

export { Digestor } from "./digestor.js";
export type { DigestorOptions } from "./digestor.js";

export { Base } from "./base.js";

export type {
  RenderOptions as RenderingOptions,
  ViewContextClassMethods,
  RenderToBodyHost,
  ViewContextHost,
  ViewContextRoutes,
} from "./rendering.js";

export {
  _renderTemplate,
  _processFormat,
  _normalizeArgs,
  renderedFormat,
  Rendering,
  buildViewContextClass,
  renderToBody,
  isInheritViewContextClass,
  viewContext,
  viewRenderer,
  viewContextClass,
} from "./rendering.js";

export type {
  _prefixes,
  lookupContext,
  detailsForLookup,
  templateExists,
  isAnyTemplates,
} from "./view-paths.js";
export { ViewPaths } from "./view-paths.js";
export type { ViewPathsClass, ViewPathsInput } from "./view-paths.js";

export * from "./layouts.js";

export { Renderer, RenderedTemplate } from "./renderer.js";
export type { ViewContext, RenderOptions as RendererOptions } from "./renderer.js";
export { PartialIteration } from "./renderer/collection-renderer.js";
export { PartialRenderer } from "./renderer/partial-renderer.js";
export { CacheHelper } from "./helpers/cache-helper.js";

export { OutputBuffer, RawOutputBuffer, StreamingBuffer, RawStreamingBuffer } from "./buffers.js";

export { OutputFlow } from "./flows.js";
export { Context } from "./context.js";
export { convertToModel, modelNameFromRecordOrClass } from "./model-naming.js";
export { JOIN, NEW, domClass, domId, domTarget } from "./record-identifier.js";
export { Text } from "./template/text.js";
export { HTML } from "./template/html.js";
export { RawFile } from "./template/raw-file.js";
export { Renderable } from "./template/renderable.js";
export { Inline } from "./template/inline.js";
export { Html } from "./template/handlers/html.js";

export { PathSet, type PathSetResolver } from "./path-set.js";
export { TemplatePath } from "./template-path.js";
export {
  TemplateDetails,
  Requested as RequestedDetails,
  type DetailKey,
  type RequestedInit,
} from "./template-details.js";

export * from "./helpers/index.js";
export { FormBuilder } from "./helpers/form-helper.js";

export { deprecator, Deprecator } from "./deprecator.js";
export type { TemplateRegistry, TemplateLocals } from "./template-registry.js";

export type { DeriveLocalName, TseRenderContext, RenderOptions } from "./render-context.js";
export type NoExtraKeys<T> = T & { [K in Exclude<string, keyof T>]?: never };
export { RoutingUrlFor, type RoutingUrlForHost } from "./routing-url-for.js";
export { VERSION, gemVersion } from "./gem-version.js";
export { version } from "./version.js";

import "./constants.generated.js";
import "./template/sources.js";
