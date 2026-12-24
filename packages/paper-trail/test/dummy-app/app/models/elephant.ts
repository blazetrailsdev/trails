import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Animal } from "./animal.js";

export class Elephant extends Animal {
  static {
    constSet(TopLevel, "Elephant", this);
  }
}
PaperTrail.request().disableModel(Elephant);
