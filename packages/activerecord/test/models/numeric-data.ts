import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { BigDecimal } from "@blazetrails/activesupport";
import { Base } from "../../lib/base.js";

export interface NumericData {
  get bank_balance(): BigDecimal | null;
  set bank_balance(value: unknown);
  get temperature(): BigDecimal | null;
  set temperature(value: unknown);
}

export class NumericData extends Base {
  declare virtual_decimal_number: BigDecimal | null;
  declare world_population: number | bigint | null;
  declare my_house_population: number | bigint | null;
  declare atoms_in_universe: number | bigint | null;
  declare big_bank_balance: BigDecimal | null;
  declare decimal_number: BigDecimal | null;
  declare decimal_number_big_precision: BigDecimal | null;
  declare decimal_number_with_default: BigDecimal | null;
  declare numeric_number: BigDecimal | null;
  declare temperature_with_limit: BigDecimal | null;
  declare unscaled_bank_balance: BigDecimal | null;

  static tableName = "numeric_data";

  static {
    this.attribute("world_population", "big_integer");
    this.attribute("my_house_population", "big_integer");
    this.attribute("atoms_in_universe", "big_integer");
    this.aliasAttribute("new_bank_balance", "bank_balance");
  }
}
constSet(TopLevel, "NumericData", NumericData);
DescendantsTracker.registerSubclass(Base, NumericData);
