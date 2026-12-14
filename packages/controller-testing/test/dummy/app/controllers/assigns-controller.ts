import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class AssignsController extends ActionController.Base {
  static {
    constSet(TopLevel, "AssignsController", this);
  }

  foo?: string;
  fooHash?: Record<string, string>;

  async testAssigns(): Promise<void> {
    this.foo = "foo";
    this.fooHash = { foo: "bar" };
    await this.head(":ok");
  }
}
