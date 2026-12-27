import { ApplicationController } from "./application-controller.js";

export class InertiaConditionalSharingController extends ApplicationController {
  static {
    this.beforeAction(":conditionallyShareAProp", { only: "showWithAProblem" });

    this.inertiaShare({ normal_shared_prop: 1 });

    this.inertiaShare(function (this: InertiaConditionalSharingController) {
      return this.actionName === "show" ? { conditionally_shared_show_prop: 1 } : null;
    });

    this.inertiaShare({ only: "edit" }, () => ({ edit_only_only_block_prop: 1 }));

    this.inertiaShare({ except: ["show", "index"] }, () => ({ edit_only_except_block_prop: 1 }));

    this.inertiaShare(
      {
        if(this: InertiaConditionalSharingController) {
          return this.isEdit();
        },
      },
      () => ({ edit_only_if_proc_prop: 1 }),
    );

    this.inertiaShare(
      {
        unless(this: InertiaConditionalSharingController) {
          return !this.isEdit();
        },
      },
      () => ({ edit_only_unless_proc_prop: 1 }),
    );

    this.inertiaShare({ edit_only_only_prop: 1 }, { only: "edit" });
    this.inertiaShare({ edit_only_if_prop: 1 }, { if: [":isEdit", () => true] as never });
    this.inertiaShare({ edit_only_unless_prop: 1 }, { unless: ":isNotEdit" });
    this.inertiaShare({ edit_only_only_if_prop: 1 }, { only: "edit", if: () => true });
    this.inertiaShare(
      { edit_only_except_if_prop: 1 },
      { except: ["index", "show"], if: () => true },
    );
  }

  async index(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent", props: { index_only_prop: 1 } });
  }

  async show(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent", props: { show_only_prop: 1 } });
  }

  async showWithAProblem(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent", props: { show_only_prop: 1 } });
  }

  async edit(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent", props: { edit_only_prop: 1 } });
  }

  protected conditionallyShareAProp(): void {
    this.inertiaShare({ incorrectly_conditionally_shared_prop: 1 });
  }

  protected isNotEdit(): boolean {
    return !this.isEdit();
  }

  protected isEdit(): boolean {
    return this.actionName === "edit";
  }
}
