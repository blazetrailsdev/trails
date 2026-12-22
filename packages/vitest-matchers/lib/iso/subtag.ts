import type { SubtagOptions } from "./data.js";

export type Definitions = readonly (readonly [code: string, options: SubtagOptions])[];
type SubtagClass<T> = (new (code: string, options?: SubtagOptions) => T) & {
  readonly DEFINITIONS: Definitions;
};

export class Subtag {
  constructor(
    readonly code: string,
    readonly options: SubtagOptions = {},
  ) {}

  static find<T extends Subtag>(this: SubtagClass<T>, code: string): T | null {
    const definition = this.DEFINITIONS.find(([c]) => c === code);
    return definition === undefined ? null : new this(...definition);
  }
}
