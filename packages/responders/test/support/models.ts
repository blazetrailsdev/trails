import { Conversion, Naming, type ModelName } from "@blazetrails/activemodel";
import { ActiveSupportJSON, isPresent } from "@blazetrails/activesupport";
import { constSet, extend, include, rbInspect, Struct, TopLevel } from "@blazetrails/ruby-compat";

export class Customer extends Struct.new("name", "id") {
  declare name: string;
  declare id: unknown;
  declare toText: Customer["toJs"];

  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  toJSON(..._args: unknown[]): string {
    return ActiveSupportJSON.encode(this.toH());
  }

  toXml(
    options: { builder?: { tagBang(name: string, content?: unknown): unknown } } = {},
  ): unknown {
    if (options.builder) {
      return options.builder.tagBang("name", this.name);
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

  get errors(): unknown[] {
    return [];
  }

  isPersisted(): boolean {
    return isPresent(this.id);
  }
}

class Question extends Struct.new("name", "id") {
  declare static modelName: ModelName;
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

export const Quiz = { name: "Quiz" } as {
  name: string;
  Question: typeof Question;
  Store: typeof Store;
};
constSet(TopLevel, "Quiz", Quiz);
constSet(Quiz, "Question", Question);
constSet(Quiz, "Store", Store);
