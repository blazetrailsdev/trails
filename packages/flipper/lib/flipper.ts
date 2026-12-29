import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Actor } from "./actor.js";
import {
  DuplicateGroup,
  Error,
  GateNotFound,
  InvalidConfigurationValue,
  InvalidNamedInstanceName,
  NamedInstanceNotFound,
  ReservedKeyError,
} from "./errors.js";
import { Expression } from "./expression.js";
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
import { Now } from "./expressions/now.js";
import { Number } from "./expressions/number.js";
import { PercentageOfActors as PercentageOfActorsExpression } from "./expressions/percentage-of-actors.js";
import { Percentage as PercentageExpression } from "./expressions/percentage.js";
import { Property } from "./expressions/property.js";
import { Random } from "./expressions/random.js";
import { SemVer } from "./expressions/sem-ver.js";
import { String } from "./expressions/string.js";
import { Time } from "./expressions/time.js";
import { FeatureCheckContext } from "./feature-check-context.js";
import { GateValues } from "./gate-values.js";
import { Gate } from "./gate.js";
import { Actor as ActorGate } from "./gates/actor.js";
import { Boolean as BooleanGate } from "./gates/boolean.js";
import { Expression as ExpressionGate } from "./gates/expression.js";
import { Group as GroupGate } from "./gates/group.js";
import { PercentageOfActors as PercentageOfActorsGate } from "./gates/percentage-of-actors.js";
import { PercentageOfTime as PercentageOfTimeGate } from "./gates/percentage-of-time.js";
import { Groups } from "./groups.js";
import { Identifier } from "./identifier.js";
import { Memory } from "./instrumenters/memory.js";
import { Noop } from "./instrumenters/noop.js";
import { METADATA } from "./metadata.js";
import { Registry } from "./registry.js";
import { SemVer as FlipperSemVer } from "./sem-ver.js";
import { Gzip } from "./serializers/gzip.js";
import { Json } from "./serializers/json.js";
import { SyncVersion } from "./sync-version.js";
import { Type } from "./type.js";
import { Typecast } from "./typecast.js";
import { Actor as ActorType } from "./types/actor.js";
import { Boolean as BooleanType } from "./types/boolean.js";
import { Group } from "./types/group.js";
import { PercentageOfActors } from "./types/percentage-of-actors.js";
import { PercentageOfTime } from "./types/percentage-of-time.js";
import { Percentage } from "./types/percentage.js";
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

  static readonly Expression: typeof Expression = Expression;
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
    Now,
    Number,
    PercentageOfActors: PercentageOfActorsExpression,
    Percentage: PercentageExpression,
    Property,
    Random,
    SemVer,
    String,
    Time,
  };
  /** @noRailsEquivalent PERMANENT */
  static readonly Gates = {
    Actor: ActorGate,
    Boolean: BooleanGate,
    Expression: ExpressionGate,
    Group: GroupGate,
    PercentageOfActors: PercentageOfActorsGate,
    PercentageOfTime: PercentageOfTimeGate,
  };
  /** @noRailsEquivalent PERMANENT */
  static readonly Instrumenters = { Memory, Noop };
  /** @noRailsEquivalent PERMANENT */
  static readonly Serializers = { Gzip, Json };

  /** @noRailsEquivalent PERMANENT */
  static readonly Types = {
    Actor: ActorType,
    Boolean: BooleanType,
    Group,
    Percentage,
    PercentageOfActors,
    PercentageOfTime,
  };

  static readonly Actor: typeof Actor = Actor;
  static readonly FeatureCheckContext: typeof FeatureCheckContext = FeatureCheckContext;
  static readonly Gate: typeof Gate = Gate;
  static readonly GateValues: typeof GateValues = GateValues;
  static readonly Groups: typeof Groups = Groups;
  static readonly Identifier: typeof Identifier = Identifier;
  static readonly Registry: typeof Registry = Registry;
  static readonly SemVer: typeof FlipperSemVer = FlipperSemVer;
  static readonly SyncVersion: typeof SyncVersion = SyncVersion;
  static readonly Type: typeof Type = Type;
  static readonly Typecast: typeof Typecast = Typecast;

  static isDeprecatedRubyVersion = isDeprecatedRubyVersion;
}
constSet(TopLevel, "Flipper", Flipper);

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Flipper?: typeof Flipper;
  }
}
