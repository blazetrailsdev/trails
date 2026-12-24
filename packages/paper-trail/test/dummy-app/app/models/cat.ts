import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Animal } from "./animal.js";

export class Cat extends Animal {
  static {
    constSet(TopLevel, "Cat", this);
  }
}
