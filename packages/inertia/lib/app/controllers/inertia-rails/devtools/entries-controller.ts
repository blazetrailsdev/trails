import "../../../../constants.controllers-inertia-rails-devtools-entries-controller.generated.js";
import type { ActionController } from "@blazetrails/actionpack";
import { constantize, isBlank, presence } from "@blazetrails/activesupport";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet, rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Devtools } from "../../../../devtools.js";

let parent: object = TopLevel;
for (const name of Devtools.config().baseController.split("::")) {
  if (name === "") continue;
  await rbAutoloadLoad(parent, name);
  parent = constGet(parent, name) as object;
}

export class EntriesController extends (constantize(
  Devtools.config().baseController,
) as typeof ActionController.Base) {
  static {
    this.prependBeforeAction(":skipSessionWrite");
    this.beforeAction(":authorizeDevtoolsAccess");
  }

  async index(): Promise<void> {
    const entries = await Devtools.store().list({
      component: presence(this.params.get("component") as string | null) ?? null,
      types: this.listParam("type"),
      exclude: this.listParam("exclude"),
      offset: kernelInteger(this.params.get("offset"), 10, { exception: false }) as number | null,
      limit: kernelInteger(this.params.get("limit"), 10, { exception: false }) as number | null,
    });

    await this.render({ json: entries });
  }

  async show(): Promise<void> {
    const entry = await Devtools.store().read(this.params.get("id") as string);
    if (isBlank(entry)) {
      await this.head(":not_found");
      return;
    }

    await this.render({ json: entry });
  }

  /** @internal */
  private skipSessionWrite(): void {
    if (this.request.sessionOptions) hashAset(this.request.sessionOptions, "skip", true);
  }

  /** @internal */
  private async authorizeDevtoolsAccess(): Promise<void> {
    if (!(await Devtools.config().isAllows(this))) await this.head(":forbidden");
  }

  /** @internal */
  private listParam(name: string): string[] {
    return String(this.params.get(name) ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value !== "");
  }
}
Devtools.EntriesController = EntriesController;
