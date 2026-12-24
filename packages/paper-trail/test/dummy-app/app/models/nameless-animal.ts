import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Animal } from "./animal.js";

export class NamelessAnimal extends Animal {
  static {
    constSet(TopLevel, "NamelessAnimal", this);
    this.ignoredColumns = [...this.ignoredColumns, "name"];
  }
}
