import { TopLevel, constSet } from "@blazetrails/ruby-compat";
import { Base } from "../../../lib/base.js";
import type { Collector } from "../../../lib/collector.js";

export class ParamsMailer extends Base {
  declare inviter: unknown;
  declare invitee: unknown;

  static {
    this.beforeAction(function (this: ParamsMailer) {
      [this.inviter, this.invitee] = [this.params.inviter, this.params.invitee];
    });

    this.default({
      to: function (this: ParamsMailer) {
        return this.invitee;
      },
      from: function (this: ParamsMailer) {
        return this.inviter;
      },
    });
  }

  invitation() {
    return this.mail({ subject: "Welcome to the project!" }, async (format: Collector) => {
      await (format as unknown as { text(b: () => unknown): Promise<void> }).text(() =>
        this.render({ plain: `So says ${this.inviter}` }),
      );
    });
  }
}
constSet(TopLevel, "ParamsMailer", ParamsMailer);
