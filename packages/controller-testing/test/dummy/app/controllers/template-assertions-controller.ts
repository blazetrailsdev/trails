import { ActionController } from "@blazetrails/actionpack";
import { File } from "@blazetrails/ruby-compat/file";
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

  async renderWithTemplateRepeatingInPath(): Promise<void> {
    await this.render({ template: "test/hello/hello" });
  }

  async renderWithPartial(): Promise<void> {
    await this.render({ partial: "test/partial" });
  }

  async renderFileAbsolutePath(): Promise<void> {
    await this.render({ file: File.expandPath("../../README.rdoc", import.meta.dirname) });
  }

  async renderFileRelativePath(): Promise<void> {
    await this.render({ file: "/test/dummy/README.rdoc" });
  }

  async renderWithLayout(): Promise<void> {
    this.variableForLayout = "hello";
    await this.render("test/hello-world", { layout: "layouts/standard" });
  }

  async renderWithLayoutAndPartial(): Promise<void> {
    await this.render("test/hello-world-with-partial", { layout: "layouts/standard" });
  }
}
