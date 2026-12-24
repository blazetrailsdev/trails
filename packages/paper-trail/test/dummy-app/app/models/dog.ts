import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Animal } from "./animal.js";

export class Dog extends Animal {
  static {
    constSet(TopLevel, "Dog", this);
  }
}
