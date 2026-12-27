import type { ActionController } from "@blazetrails/actionpack";
import { InertiaRails } from "@blazetrails/inertia";
import { ApplicationController } from "./application-controller.js";

export class InertiaBigIntegersController extends ApplicationController {
  static readonly BIG = 900_719_925_474_099_988n;

  static {
    this.inertiaConfig({
      preserveBigIntegers(this: ActionController.Base) {
        return this.actionName === "enabled";
      },
    });
  }

  async enabled(): Promise<void> {
    const { BIG } = InertiaBigIntegersController;
    (await this.flash).now.inertia.set("created_id", BIG);
    const cached = InertiaRails.cache("big_integers/cached", () => ({ id: BIG }));
    const cursors = {
      pageName: "cursor",
      previousPage: null,
      nextPage: BIG + 1n,
      currentPage: BIG,
    };
    const posts = InertiaRails.scroll(cursors, () => []);
    await this.render({ inertia: "TestComponent", props: { big: BIG, cached, posts } });
  }

  async disabled(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: { big: InertiaBigIntegersController.BIG },
    });
  }

  async enabledForRender(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: { big: InertiaBigIntegersController.BIG },
      preserveBigIntegers: true,
    });
  }
}
