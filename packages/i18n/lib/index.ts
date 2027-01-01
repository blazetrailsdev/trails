import { TopLevel } from "@blazetrails/ruby-compat/object";
export { Config } from "./config.js";
export { VERSION } from "./version.js";
export type { ExceptionHandlerLike, MissingInterpolationArgumentHandler } from "./config.js";
export {
  ArgumentError,
  Disabled,
  ExceptionHandler,
  InvalidLocale,
  InvalidFilenames,
  InvalidLocaleData,
  InvalidPluralizationData,
  MissingInterpolationArgument,
  MissingTranslation,
  MissingTranslationData,
  ReservedInterpolationKey,
  UnknownFileType,
  UnsupportedMethod,
} from "./exceptions.js";
export type { MissingTranslationOptions } from "./exceptions.js";
export {
  DEFAULT_INTERPOLATION_PATTERNS,
  interpolate,
  interpolateHash,
} from "./interpolate/ruby.js";
export {
  EMPTY_HASH,
  RESERVED_KEYS,
  availableLocales,
  availableLocalesInitialized,
  backend,
  config,
  defaultLocale,
  defaultSeparator,
  eagerLoadBang,
  enforceAvailableLocales,
  enforceAvailableLocalesBang,
  exceptionHandler,
  exists,
  interpolationKeys,
  l,
  loadPath,
  locale,
  localeAvailable,
  localize,
  newDoubleNestedCache,
  normalizeKeys,
  reloadBang,
  reserveKey,
  reservedKeysPattern,
  setConfig,
  setAvailableLocales,
  setBackend,
  setDefaultLocale,
  setDefaultSeparator,
  setEnforceAvailableLocales,
  setExceptionHandler,
  setLoadPath,
  setLocale,
  t,
  tBang,
  translate,
  translateBang,
  transliterate,
  withLocale,
} from "./i18n.js";
export { Locale } from "./locale.js";
export type { TranslateKey, TranslationKey } from "./i18n.js";
export {
  Base,
  registerFileReader,
  registerLocaleModule,
  preloadTranslationFiles,
} from "./backend/base.js";
export type { FileReader, LocalizeOptions, TranslateOptions } from "./backend/base.js";
export { Chain } from "./backend/chain.js";
export { FLATTEN_SEPARATOR, Flatten, SEPARATOR_ESCAPE_CHAR } from "./backend/flatten.js";
export { Gettext } from "./gettext.js";
import "./gettext/helpers.js";
export { KeyValue, SubtreeProxy } from "./backend/key-value.js";
export type { Store } from "./backend/key-value.js";
export { Simple } from "./backend/simple.js";
export { LazyLoadable, LocaleExtractor } from "./backend/lazy-loadable.js";
export * as Backend from "./backend.js";
export { Pluralization } from "./backend/pluralization.js";
export { Middleware } from "./middleware.js";
export { Fallbacks, fallbacks, setFallbacks } from "./backend/fallbacks.js";
export type { FallbacksLike } from "./backend/fallbacks.js";
export { Fallbacks as LocaleFallbacks, Tag } from "./locale.js";
export type { FallbackMappings } from "./locale.js";
export { deepMerge, deepMergeBang, deepSymbolizeKeys, except } from "./utils.js";
export type { TranslationData } from "./utils.js";
export * as Utils from "./utils.js";

import "./constants.generated.js";

import * as I18n from "./index.js";

TopLevel.I18n = I18n;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    I18n?: typeof import("./index.js");
  }
}
