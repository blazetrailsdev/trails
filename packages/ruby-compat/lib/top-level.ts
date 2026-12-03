/** @noRailsEquivalent PERMANENT */
export interface TopLevelConstants {
  ENV?: typeof import("./process-adapter.js").env;
  Net?: import("./net/protocol.js").NetModule;
  Object?: ObjectConstructor;
  Psych?: typeof import("./psych.js").Psych;
  URI?: typeof import("./uri/common.js").URI;
  TSREPL?: typeof import("./repl-adapter.js").TSREPL;
  ArgumentError?: typeof import("./argument-error.js").ArgumentError;
  RuntimeError?: typeof import("./runtime-error.js").RuntimeError;
}

/** @noRailsEquivalent PERMANENT */
export interface ConstantTable {} // eslint-disable-line @typescript-eslint/no-empty-object-type

/**
 * Ruby's top-level `Object`, whose constant table is
 * `RCLASS_CONST_TBL(rb_cObject)` (`vendor/ruby/v3.3.11/internal/class.h:95`). It
 * lives in a module with no runtime imports, so any module (`exception.ts`
 * among them) reads a seat at call time without joining a load-order cycle.
 * It has no prototype, so a name such as `constructor` is not a constant.
 *
 * @noRailsEquivalent PERMANENT
 */
export const TopLevel = Object.create(null) as TopLevelConstants;
