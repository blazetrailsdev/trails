import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Widget } from "./widget.js";

export class FooWidget extends Widget {
  static {
    constSet(TopLevel, "FooWidget", this);
  }
}
