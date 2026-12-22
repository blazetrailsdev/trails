import { EachValidator } from "@blazetrails/activemodel";
import type { ValidatableRecord } from "@blazetrails/activemodel/validator";
import { isBlank, singularize } from "@blazetrails/activesupport";
import { rbStrScan } from "@blazetrails/ruby-compat/string/sub";
import { DeviseSecurity } from "../namespaces.js";

export class PasswordComplexityValidator extends EachValidator {
  patterns(): Record<string, RegExp> {
    return {
      digit: /\p{Nd}/u,
      lower: /\p{Lowercase}/u,
      symbol: /\p{P}|\p{S}/u,
      upper: /\p{Uppercase}/u,
    };
  }

  override validateEach(record: ValidatableRecord, attribute: string, password: unknown): void {
    if (isBlank(password)) return;

    for (const [patternName, minimum] of Object.entries(this.options).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    ) as [string, number][]) {
      const normalizedOption = singularize(patternName);

      if (!Object.hasOwn(this.patterns(), normalizedOption)) continue;
      if (!(minimum > 0)) continue;
      if (
        (rbStrScan({ string: password as string }, this.patterns()[normalizedOption]) as unknown[])
          .length >= minimum
      ) {
        continue;
      }

      record.errors.add(attribute, `:password_complexity.${normalizedOption}`, { count: minimum });
    }
  }
}

DeviseSecurity.PasswordComplexityValidator = PasswordComplexityValidator;
