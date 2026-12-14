import { rtest } from "@blazetrails/ruby-compat/object";
import { Attribute, FromUser } from "../attribute.js";
import { ValueType } from "../type/value.js";

export class UserProvidedDefault extends FromUser {
  /** @internal */
  readonly userProvidedValue: unknown;
  declare private memoizedValueBeforeTypeCast: unknown;

  constructor(
    name: string | null,
    value: unknown,
    type: ValueType | null,
    databaseDefault: Attribute | null = null,
  ) {
    super(name, value, type, databaseDefault);
    this.userProvidedValue = value;
  }

  override get valueBeforeTypeCast(): unknown {
    if (typeof this.userProvidedValue === "function") {
      return rtest(this.memoizedValueBeforeTypeCast)
        ? this.memoizedValueBeforeTypeCast
        : (this.memoizedValueBeforeTypeCast = this.userProvidedValue());
    } else {
      return this.userProvidedValue;
    }
  }

  override withType(type: ValueType | null): Attribute {
    return new UserProvidedDefault(this.name, this.userProvidedValue, type, this.originalAttribute);
  }

  override dupOrShare(): Attribute {
    if (typeof this.userProvidedValue === "function") {
      return this.dup();
    } else {
      return super.dupOrShare();
    }
  }

  marshalDump(): unknown[] {
    const result = [this.name, this.valueBeforeTypeCast, this.type, this.originalAttribute];
    if (Object.hasOwn(this, "_value")) result.push(this.value());
    return result;
  }

  marshalLoad(values: unknown[]): unknown {
    const [name, userProvidedValue, type, originalAttribute, value] = values;
    const self = this as {
      name: string | null;
      userProvidedValue: unknown;
      type: ValueType | null;
    };
    self.name = name as string | null;
    self.userProvidedValue = userProvidedValue;
    self.type = type as ValueType | null;
    this.originalAttribute = originalAttribute as Attribute | null;
    if (values.length === 5) {
      this._value = value;
      return value;
    }
    return null;
  }
}

Attribute.UserProvidedDefault = UserProvidedDefault;
