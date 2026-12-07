import { Conversion, Naming } from "@blazetrails/activemodel";
import { isPresent } from "@blazetrails/activesupport";
import { extend, include, rbInspect, Struct } from "@blazetrails/ruby-compat";

export class Customer extends Struct.new("name", "id") {
  declare name: string;
  declare id: unknown;
  declare toText: Customer["toJs"];

  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  toJSON(): unknown {
    return this.toH();
  }

  toXml(options: { builder?: { name(name: string): unknown } } = {}): unknown {
    if (options.builder) {
      return options.builder.name(this.name);
    } else {
      return `<name>${this.name}</name>`;
    }
  }

  toJs(_options: Record<string, unknown> = {}): string {
    return `name: ${rbInspect(this.name)}`;
  }

  static {
    this.prototype.toText = this.prototype.toJs;
  }

  errors(): unknown[] {
    return [];
  }

  isPersisted(): boolean {
    return isPresent(this.id);
  }
}

class Question extends Struct.new("name", "id") {
  declare name: string;
  declare id: unknown;

  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  isPersisted(): boolean {
    return isPresent(this.id);
  }
}

class Store extends Question {}

export const Quiz = { name: "Quiz", Question, Store };
