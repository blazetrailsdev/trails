import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Customer } from "./customer.js";

export class Management extends Customer {
  static {
    constSet(TopLevel, "Management", this);
  }
}
