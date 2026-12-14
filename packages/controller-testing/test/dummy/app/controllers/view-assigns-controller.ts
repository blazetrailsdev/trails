import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbModDefineMethod } from "@blazetrails/ruby-compat/object";

export class ViewAssignsController extends ActionController.Base {
  static {
    constSet(TopLevel, "ViewAssignsController", this);
    rbModDefineMethod(this, "viewAssigns", () => ({ bar: "bar" }));
  }

  foo?: string;

  async testAssigns(): Promise<void> {
    this.foo = "foo";
    await this.head(":ok");
  }
}
