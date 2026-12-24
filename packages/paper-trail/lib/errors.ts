import { format } from "@blazetrails/ruby-compat/kernel-format";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export class InvalidOption extends Error {}

export class UnsupportedSchema extends Error {}

export class UnsupportedColumnType extends UnsupportedSchema {
  constructor({
    method,
    expected,
    actual,
  }: {
    method: string;
    expected: string;
    actual: string | null | undefined;
  }) {
    super(format("%s expected %s column, got %s", method, expected, actual));
  }
}
