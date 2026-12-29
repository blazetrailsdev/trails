import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Hash, hasKey, hashAref } from "@blazetrails/ruby-compat/hash";
import { defineModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";

import { InvalidPluralizationData } from "../exceptions.js";
import { t, type Locale } from "../i18n.js";

interface PluralizationHost {
  /** @internal */
  _pluralizers?: Record<string, unknown>;
  pluralizers(): Record<string, unknown>;
  pluralizer(locale: Locale): unknown;
  symbolicCount(count: unknown): symbol;
}

function pluralize(
  this: PluralizationHost,
  locale: Locale,
  entry: unknown,
  count: unknown,
): unknown {
  if (!(entry instanceof Hash && count != null && count !== false)) return entry;

  const pluralizer = this.pluralizer(locale);
  if (rbObjRespondTo(pluralizer, "call")) {
    if (rbEqual(count, 0) && hasKey(entry, Symbol.for("zero")))
      return hashAref(entry, Symbol.for("zero"));

    if (rbEqual(count, 0) || rbEqual(count, 1)) {
      const value = hashAref(entry, this.symbolicCount(count));
      if (value != null && value !== false) return value;
    }

    const category = rbProcCall(pluralizer, count);
    const pluralRuleCategory = isSymbol(category) ? Symbol.for(symbolToS(category)) : category;

    let value: unknown;
    if (hasKey(entry, pluralRuleCategory as symbol) || hasKey(entry, Symbol.for("other"))) {
      const categoryValue = hashAref(entry, pluralRuleCategory);
      value =
        categoryValue != null && categoryValue !== false
          ? categoryValue
          : hashAref(entry, Symbol.for("other"));
    } else {
      throw new InvalidPluralizationData(entry, count, pluralRuleCategory as symbol);
    }
    return value;
  } else {
    return rbCallSuper(this, pluralize, locale, entry, count);
  }
}

/** @internal */
function pluralizers(this: PluralizationHost): Record<string, unknown> {
  return (this._pluralizers ??= {});
}

/** @internal */
function pluralizer(this: PluralizationHost, locale: Locale): unknown {
  const pluralizers = this.pluralizers();
  const current = pluralizers[locale];
  if (current == null || current === false) {
    pluralizers[locale] = t(":i18n.plural.rule", { locale, resolve: false });
  }
  return pluralizers[locale];
}

/** @internal */
function symbolicCount(this: PluralizationHost, count: unknown): symbol {
  if (rbEqual(count, 0)) count = 0;
  if (rbEqual(count, 1)) count = 1;
  return Symbol.for(String(count));
}

export const Pluralization = defineModule(
  { pluralize },
  { pluralizers, pluralizer },
  { symbolicCount },
);
