import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Concern, extend, isPresent, reverseMergeBang } from "@blazetrails/activesupport";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { lookup } from "./type.js";

type Schema = Record<string, unknown>;

interface SchematizedJsonRecord {
  attribute(name: string): unknown;
  _writeAttribute(name: string, value: unknown): void;
  [name: string]: unknown;
}

interface SchematizedJsonHost {
  prototype: object;
  beforeSave?: (fn: (record: SchematizedJsonRecord) => unknown) => void;
}

/** @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it */
export function hasJson(this: SchematizedJsonHost, attr: string, schema: Schema = {}): void {
  Object.defineProperty(this.prototype, attr, {
    get(this: SchematizedJsonRecord): DataAccessor {
      if (this.attribute(attr) == null) this._writeAttribute(attr, {});

      return new DataAccessor(schema, { data: this.attribute(attr) as Record<string, unknown> });
    },
    set(this: SchematizedJsonRecord, data: Record<string, unknown>) {
      (this[attr] as DataAccessor).assignDataWithTypeCasting(data);
    },
    configurable: true,
  });

  if (rbObjRespondTo(this, "beforeSave")) this.beforeSave!((record) => record[attr]);
}

/** @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it */
export function hasDelegatedJson(
  this: SchematizedJsonHost,
  attr: string,
  schema: Schema = {},
): void {
  hasJson.call(this, attr, schema);

  for (const schemaKey of Object.keys(schema)) {
    Object.defineProperty(this.prototype, schemaKey, {
      get(this: SchematizedJsonRecord) {
        return (this[attr] as DataAccessor)[schemaKey];
      },
      set(this: SchematizedJsonRecord, value: unknown) {
        (this[attr] as DataAccessor)[schemaKey] = value;
      },
      configurable: true,
    });
    Object.defineProperty(this.prototype, `${schemaKey}?`, {
      get(this: SchematizedJsonRecord) {
        return (this[attr] as DataAccessor)[`${schemaKey}?`];
      },
      configurable: true,
    });
  }
}

/** @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it */
export class DataAccessor {
  [key: string]: unknown;
  private _schema: Schema;
  private _data: Record<string, unknown>;

  /** @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it */
  constructor(schema: Schema, { data }: { data: Record<string, unknown> }) {
    this._schema = schema;
    this._data = data;
    this.updateDataWithSchemaDefaults();

    return new Proxy(this, {
      get(target, prop, receiver) {
        if (typeof prop === "symbol" || Reflect.has(target, prop))
          return Reflect.get(target, prop, receiver);
        return target.isRespondToMissing(prop) ? target.methodMissing(prop) : undefined;
      },
      set(target, prop, value, receiver) {
        if (typeof prop === "symbol" || Reflect.has(target, prop))
          return Reflect.set(target, prop, value, receiver);
        target.methodMissing(`${prop}=`, value);
        return true;
      },
    });
  }

  /** @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it */
  assignDataWithTypeCasting(newData: Record<string, unknown>): void {
    for (const [k, v] of Object.entries(newData)) this[k] = v;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it
   */
  methodMissing(methodName: string, ...args: unknown[]): unknown {
    const key = methodName.replace(/(\?|=)/g, "");

    if (Object.hasOwn(this._schema, key)) {
      if (methodName.endsWith("?")) {
        return isPresent(this._data[key]);
      } else if (methodName.endsWith("=")) {
        return (this._data[key] = this.lookupSchemaTypeFor(key).cast(args[0]));
      } else {
        return this._data[key];
      }
    } else {
      throw new NoMethodError(
        `undefined method '${methodName}' for an instance of ActiveModel::SchematizedJson::DataAccessor`,
      );
    }
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it
   */
  isRespondToMissing(methodName: string): boolean {
    return Object.hasOwn(this._schema, methodName.replace(/[?=]/g, ""));
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it
   */
  lookupSchemaTypeFor(key: string): ReturnType<typeof lookup> {
    const typeOrDefaultValue = this._schema[key];

    switch (true) {
      case typeOrDefaultValue === ":boolean" ||
        typeOrDefaultValue === ":integer" ||
        typeOrDefaultValue === ":string":
        return lookup((typeOrDefaultValue as string).slice(1));
      case typeOrDefaultValue === true || typeOrDefaultValue === false:
        return lookup("boolean");
      case Number.isInteger(typeOrDefaultValue):
        return lookup("integer");
      case typeof typeOrDefaultValue === "string" && !typeOrDefaultValue.startsWith(":"):
        return lookup("string");
      default:
        throw new ArgumentError(
          "Only boolean, integer, or strings are allowed as JSON schema types",
        );
    }
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it
   */
  updateDataWithSchemaDefaults(): void {
    reverseMergeBang(
      this._data,
      Object.fromEntries(
        Object.entries(this._schema).map(([attr, type]) => [
          attr,
          typeof type === "string" && type.startsWith(":") ? null : type,
        ]),
      ),
    );
  }
}

/** @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it */
export const ClassMethods = { hasJson, hasDelegatedJson };
/** @noRailsEquivalent CONVERGEABLE activemodel-schematized-json-measured-once-rails-ships-it */
export const SchematizedJson = { ClassMethods, DataAccessor };
extend(SchematizedJson, Concern);
