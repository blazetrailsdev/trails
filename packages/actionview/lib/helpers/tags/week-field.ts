import { Tags } from "../../namespaces.js";
import { DatetimeField, strftime } from "./datetime-field.js";

export class WeekField extends DatetimeField {
  protected override formatDatetime(value: unknown): string | null {
    return value == null ? null : strftime(value, "%G-W%V");
  }
}

Tags.WeekField = WeekField;
