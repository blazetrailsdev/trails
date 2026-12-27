import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { include, type Included, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { CommandError } from "../../../errors.js";
import {
  type Field,
  type FieldOptions,
  GeoField,
  GeoShapeField,
  NumericField,
  TagField,
  TextField,
  VectorField,
} from "./field.js";

export interface Schema extends Included<typeof Enumerable>, Iterable<Field> {}

export class Schema {
  static build(block: (this: SchemaDefinition) => unknown): Schema {
    const definition = new SchemaDefinition();
    try {
      block.call(definition);
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      throw new CommandError(e.message);
    }
    return new this(definition.fields);
  }

  readonly fields: Field[];

  constructor(fields: Field[] = []) {
    this.fields = fields;
  }

  field(name: string): Field | null {
    name = String(name);
    return this.fields.find((f) => f.name === name || f.aliasName === name) ?? null;
  }

  each(block: (field: Field) => unknown): Field[] {
    this.fields.forEach((field) => block(field));
    return this.fields;
  }

  toArgs(): unknown[] {
    return ["SCHEMA", ...this.fields.flatMap((field) => field.toArgs())];
  }
}

include(Schema, Enumerable);

export class SchemaDefinition {
  readonly fields: Field[];

  constructor() {
    this.fields = [];
  }

  textField(name: string, options: FieldOptions = {}): Field[] {
    const validOptions = [
      "weight",
      "sortable",
      "noIndex",
      "as",
      "phonetic",
      "noStem",
      "indexEmpty",
      "indexMissing",
      "withsuffixtrie",
    ];
    const invalidOptions = Object.keys(options).filter((key) => !validOptions.includes(key));
    if (invalidOptions.length > 0) {
      throw new ArgumentError(`Invalid options for text field: ${invalidOptions.join(", ")}`);
    }

    this.fields.push(new TextField(name, null, options));
    return this.fields;
  }

  numericField(name: string, options: FieldOptions = {}): Field[] {
    this.fields.push(new NumericField(name, null, options));
    return this.fields;
  }

  tagField(name: string, options: FieldOptions = {}): Field[] {
    const validOptions = [
      "sortable",
      "noIndex",
      "as",
      "separator",
      "caseSensitive",
      "indexEmpty",
      "indexMissing",
      "withsuffixtrie",
    ];
    const invalidOptions = Object.keys(options).filter((key) => !validOptions.includes(key));
    if (invalidOptions.length > 0) {
      throw new ArgumentError(`Invalid options for tag field: ${invalidOptions.join(", ")}`);
    }

    this.fields.push(new TagField(name, null, options));
    return this.fields;
  }

  geoField(name: string, options: FieldOptions = {}): Field[] {
    this.fields.push(new GeoField(name, null, options));
    return this.fields;
  }

  /** @inventedArm if — PERMANENT */
  geoshapeField(
    name: string,
    coordSystem: string | FieldOptions | null = null,
    options: FieldOptions = {},
  ): Field[] {
    if (rbObjIsKindOf(coordSystem, Hash)) {
      options = coordSystem as FieldOptions;
      coordSystem = null;
    }
    this.fields.push(new GeoShapeField(name, coordSystem as string | null, options));
    return this.fields;
  }

  vectorField(
    name: string,
    algorithm: string,
    attributes: Record<string, unknown> | ((this: VectorFieldDefinition) => unknown) = {},
    block: ((this: VectorFieldDefinition) => unknown) | null = null,
  ): Field[] {
    if (typeof attributes === "function") {
      block = attributes;
      attributes = {};
    }
    attributes = { ...attributes };
    const fieldOptions: FieldOptions = {};
    if ("as" in attributes) {
      fieldOptions.as = attributes.as as string;
      delete attributes.as;
    }
    if ("sortable" in attributes) {
      fieldOptions.sortable = attributes.sortable as boolean;
      delete attributes.sortable;
    }
    if ("noIndex" in attributes) {
      fieldOptions.noIndex = attributes.noIndex as boolean;
      delete attributes.noIndex;
    }

    const field = new VectorField(name, algorithm, attributes, fieldOptions);
    if (block) block.call(new VectorFieldDefinition(field));
    this.fields.push(field);
    return this.fields;
  }
}

export class VectorFieldDefinition {
  /** @internal */
  private _field: VectorField;

  constructor(field: VectorField) {
    this._field = field;
  }

  type(value: unknown): string {
    return this._field.addAttribute("type", value);
  }

  dim(value: unknown): string {
    return this._field.addAttribute("dim", value);
  }

  distanceMetric(value: unknown): string {
    return this._field.addAttribute("distance_metric", value);
  }
}
