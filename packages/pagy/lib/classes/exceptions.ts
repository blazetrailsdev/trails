import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class OptionError extends ArgumentError {
  readonly pagy: unknown;
  readonly option: string;
  readonly value: unknown;

  constructor(pagy: unknown, option: string, description: string, value: unknown) {
    super(`expected :${option} ${description}; got ${rbInspect(value)}`);
    this.pagy = pagy;
    this.option = option;
    this.value = value;
  }
}

export class RangeError extends OptionError {}

export class TrailsI18nLoadError extends LoadError {}

export class InternalError extends StandardError {}
