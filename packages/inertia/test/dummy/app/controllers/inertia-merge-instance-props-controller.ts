import { ApplicationController } from "./application-controller.js";

export class InertiaMergeInstancePropsController extends ApplicationController {
  declare nested: Record<string, number>;

  static {
    this.useInertiaInstanceProps();
    this.inertiaShare(() => ({
      nested: {
        points: 55,
        rebounds: 10,
      },
    }));
  }

  async mergeInstanceProps(): Promise<void> {
    this.nested = {
      points: 100,
    };

    await this.render({ inertia: "InertiaTestComponent", deepMerge: true });
  }
}
