import { reverseMergeBang } from "@blazetrails/activesupport";
import { ActionView, Tags } from "../../namespaces.js";
import { TextField } from "./text-field.js";

export class HiddenField extends TextField {
  override render(): unknown {
    if (!ActionView.Base.removeHiddenFieldAutocomplete) {
      reverseMergeBang(this._options, { autocomplete: "off" });
    }
    return super.render();
  }
}

Tags.HiddenField = HiddenField;
