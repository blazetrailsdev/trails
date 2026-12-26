import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import {
  DuplicateGroup,
  Error,
  GateNotFound,
  InvalidConfigurationValue,
  InvalidNamedInstanceName,
  NamedInstanceNotFound,
  ReservedKeyError,
} from "./errors.js";
import { All } from "./expressions/all.js";
import { Any } from "./expressions/any.js";
import { Boolean } from "./expressions/boolean.js";
import { Comparable } from "./expressions/comparable.js";
import { Equal } from "./expressions/equal.js";
import { FeatureEnabled } from "./expressions/feature-enabled.js";
import { GreaterThanOrEqualTo } from "./expressions/greater-than-or-equal-to.js";
import { GreaterThan } from "./expressions/greater-than.js";
import { LessThanOrEqualTo } from "./expressions/less-than-or-equal-to.js";
import { LessThan } from "./expressions/less-than.js";
import { NotEqual } from "./expressions/not-equal.js";
import { Number } from "./expressions/number.js";
import { Property } from "./expressions/property.js";
import { SemVer } from "./expressions/sem-ver.js";
import { String } from "./expressions/string.js";
import { Memory } from "./instrumenters/memory.js";
import { Noop } from "./instrumenters/noop.js";
import { METADATA } from "./metadata.js";
import { Registry } from "./registry.js";
import { SemVer as FlipperSemVer } from "./sem-ver.js";
import { Gzip } from "./serializers/gzip.js";
import { Json } from "./serializers/json.js";
import { SyncVersion } from "./sync-version.js";
import { Typecast } from "./typecast.js";
import {
  isDeprecatedRubyVersion,
  NEXT_REQUIRED_RAILS_VERSION,
  NEXT_REQUIRED_RUBY_VERSION,
  REQUIRED_RAILS_VERSION,
  REQUIRED_RUBY_VERSION,
  VERSION,
} from "./version.js";

export class Flipper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: typeof VERSION = VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly REQUIRED_RUBY_VERSION: typeof REQUIRED_RUBY_VERSION = REQUIRED_RUBY_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly NEXT_REQUIRED_RUBY_VERSION: typeof NEXT_REQUIRED_RUBY_VERSION =
    NEXT_REQUIRED_RUBY_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly REQUIRED_RAILS_VERSION: typeof REQUIRED_RAILS_VERSION = REQUIRED_RAILS_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly NEXT_REQUIRED_RAILS_VERSION: typeof NEXT_REQUIRED_RAILS_VERSION =
    NEXT_REQUIRED_RAILS_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly METADATA: typeof METADATA = METADATA;

  static readonly Error: typeof Error = Error;
  static readonly GateNotFound: typeof GateNotFound = GateNotFound;
  static readonly ReservedKeyError: typeof ReservedKeyError = ReservedKeyError;
  static readonly DuplicateGroup: typeof DuplicateGroup = DuplicateGroup;
  static readonly NamedInstanceNotFound: typeof NamedInstanceNotFound = NamedInstanceNotFound;
  static readonly InvalidNamedInstanceName: typeof InvalidNamedInstanceName =
    InvalidNamedInstanceName;
  static readonly InvalidConfigurationValue: typeof InvalidConfigurationValue =
    InvalidConfigurationValue;

  /** @noRailsEquivalent PERMANENT */
  static readonly Expressions = {
    All,
    Any,
    Boolean,
    Comparable,
    Equal,
    FeatureEnabled,
    GreaterThanOrEqualTo,
    GreaterThan,
    LessThanOrEqualTo,
    LessThan,
    NotEqual,
    Number,
    Property,
    SemVer,
    String,
  };
  /** @noRailsEquivalent PERMANENT */
  static readonly Instrumenters = { Memory, Noop };
  /** @noRailsEquivalent PERMANENT */
  static readonly Serializers = { Gzip, Json };

  static readonly Registry: typeof Registry = Registry;
  static readonly SemVer: typeof FlipperSemVer = FlipperSemVer;
  static readonly SyncVersion: typeof SyncVersion = SyncVersion;
  static readonly Typecast: typeof Typecast = Typecast;

  static isDeprecatedRubyVersion = isDeprecatedRubyVersion;
}
constSet(TopLevel, "Flipper", Flipper);

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Flipper?: typeof Flipper;
  }
}
