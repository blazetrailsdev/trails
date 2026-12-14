import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class TemplateAssertionsController extends ActionController.Base {
  static {
    constSet(TopLevel, "TemplateAssertionsController", this);
  }

  variableForLayout?: string;

  async renderNothing(): Promise<void> {
    await this.head(":ok");
  }

  async renderWithTemplate(): Promise<void> {
    await this.render({ template: "test/hello-world" });
  }

  async renderWithPartial(): Promise<void> {
    await this.render({ partial: "test/partial" });
  }

  async renderFileRelativePath(): Promise<void> {
    await this.render({ file: "/test/dummy/README.rdoc" });
  }

  async renderWithLayout(): Promise<void> {
    this.variableForLayout = "hello";
    await this.render("test/hello-world", { layout: "layouts/standard" });
  }
}
