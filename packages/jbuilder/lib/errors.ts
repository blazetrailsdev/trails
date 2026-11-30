import { NoMethodError, StandardError, rbInspect } from "@blazetrails/ruby-compat";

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
