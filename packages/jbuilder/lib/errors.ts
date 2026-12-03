import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class NullError extends NoMethodError {
  static build(key: unknown): NullError {
    const message = `Failed to add ${rbInspect(String(key))} property to null object`;
    return new this(message);
  }
}

export class ArrayError extends StandardError {
  static build(key: unknown): ArrayError {
    const message = `Failed to add ${rbInspect(String(key))} property to an array`;
    return new this(message);
  }
}

export class MergeError extends StandardError {
  static build(currentValue: unknown, updates: unknown): MergeError {
    const message = `Can't merge ${rbInspect(updates)} into ${rbInspect(currentValue)}`;
    return new this(message);
  }
}
