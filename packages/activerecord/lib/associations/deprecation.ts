import { Notifications, toSentence } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  excSetBacktrace,
  type Location,
  rbFCaller,
  rbFCallerLocations,
} from "@blazetrails/ruby-compat/backtrace-location";
import { Version } from "@blazetrails/ruby-compat/gem/version";
import { rbModName, rtest } from "@blazetrails/ruby-compat/object";
import { RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";
import { LogSubscriber } from "../log-subscriber.js";
import { ActiveRecord, Associations } from "../namespaces.js";
import type { AssociationReflection, ThroughReflection } from "../reflection.js";
import { DeprecatedAssociationError } from "./errors.js";

export type Mode = "warn" | "raise" | "notify";

const EVENT = "deprecated_association.active_record";

const MODES: readonly Mode[] = ["warn", "raise", "notify"];

export class Deprecation {
  private static _mode: Mode;
  private static _backtrace: boolean;
  private static _backtraceSupportsArrayOfLocations: boolean | null = null;

  static get mode(): Mode {
    return this._mode;
  }

  static set mode(value: Mode) {
    if (!MODES.includes(value)) {
      throw new ArgumentError(
        `invalid deprecated associations mode :${value} (valid modes are ${toSentence(MODES.map((mode) => `:${mode}`))})`,
      );
    }

    this._mode = value;
  }

  static get backtrace(): boolean {
    return this._backtrace;
  }

  static set backtrace(value: unknown) {
    this._backtrace = rtest(value);
  }

  static guard(reflection: AssociationReflection | ThroughReflection, block: () => string): void {
    if (reflection.isDeprecated()) this.report(reflection, { context: block() });

    if (reflection.isThroughReflection()) {
      for (const deprecatedNestedReflection of (
        reflection as ThroughReflection
      ).deprecatedNestedReflections()) {
        const context = `referenced as nested association of the through ${rbModName(reflection.activeRecord)}#${reflection.name}`;
        this.report(deprecatedNestedReflection, { context });
      }
    }
  }

  static report(
    reflection: AssociationReflection | ThroughReflection,
    { context }: { context: string },
  ): void {
    reflection = this.userFacingReflection(reflection);

    let message = `The association ${rbModName(reflection.activeRecord)}#${reflection.name} is deprecated, ${context}`;
    message += ` (${this.backtraceCleaner().firstCleanFrame()})`;

    switch (this._mode) {
      case "warn":
        if (this._backtrace) message = [message, ...this.cleanFrames()].join("\n\t");
        ActiveRecord.Base.logger?.warn(message);
        break;
      case "raise": {
        const error = new DeprecatedAssociationError(message);
        if (this.isSetBacktraceSupportsArrayOfLocations()) {
          excSetBacktrace(
            error,
            this.cleanLocations().map((location) => location.toString()),
          );
        } else {
          excSetBacktrace(error, this.cleanFrames());
        }
        throw error;
      }
      default: {
        const payload: Record<string, unknown> = {
          reflection,
          message,
          location: this.backtraceCleaner().firstCleanLocation(),
        };
        if (this._backtrace) payload.backtrace = this.cleanLocations();
        Notifications.instrument(EVENT, payload);
      }
    }
  }

  /** @internal */
  private static backtraceCleaner(): typeof LogSubscriber.backtraceCleaner {
    return LogSubscriber.backtraceCleaner;
  }

  /** @internal */
  private static cleanFrames(): string[] {
    return this.backtraceCleaner().clean(rbFCaller());
  }

  /** @internal */
  private static cleanLocations(): Location[] {
    return this.backtraceCleaner().cleanLocations(rbFCallerLocations());
  }

  /** @internal */
  private static isSetBacktraceSupportsArrayOfLocations(): boolean {
    return (this._backtraceSupportsArrayOfLocations ||=
      new Version(RUBY_VERSION).compare(new Version("3.4.0"))! >= 0);
  }

  /** @internal */
  private static userFacingReflection(
    reflection: AssociationReflection | ThroughReflection,
  ): AssociationReflection | ThroughReflection {
    return reflection.activeRecord.reflectOnAssociation(reflection.name)!;
  }

  static {
    this.mode = "warn";
    this.backtrace = false;
  }
}

Associations.Deprecation = Deprecation;
