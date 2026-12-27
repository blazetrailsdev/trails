import { ApplicationController } from "./application-controller.js";

export class InertiaMergeSharedController extends ApplicationController {
  static {
    this.inertiaShare(() => ({
      nested: {
        goals: 100,
        assists: 100,
      },
    }));
  }

  async mergeShared(): Promise<void> {
    await this.render({ inertia: "ShareTestComponent", props: { nested: { assists: 200 } } });
  }

  async deepMergeShared(): Promise<void> {
    await this.render({
      inertia: "ShareTestComponent",
      props: { nested: { assists: 300 } },
      deepMerge: true,
    });
  }

  async shallowMergeShared(): Promise<void> {
    await this.render({
      inertia: "ShareTestComponent",
      props: { nested: { assists: 200 } },
      deepMerge: false,
    });
  }
}
