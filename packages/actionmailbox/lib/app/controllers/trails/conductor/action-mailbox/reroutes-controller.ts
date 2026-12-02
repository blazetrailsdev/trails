import { Trails } from "@blazetrails/trailties";
import { constSet } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { ActionMailbox } from "../../../../../action-mailbox.js";
import type { InboundEmail } from "../../../../models/action-mailbox/inbound-email.js";
import "../../../action-mailbox/base-controller.js";

export class ReroutesController extends Trails.Conductor.BaseController {
  async create(): Promise<void> {
    const inboundEmail = await ActionMailbox.InboundEmail.find(this.params.get("inbound_email_id"));
    await this.reroute(inboundEmail);

    await this.redirectTo(this.mainApp.trailsConductorInboundEmailUrl(inboundEmail));
  }

  /** @internal */
  private async reroute(inboundEmail: InboundEmail): Promise<void> {
    await inboundEmail.pendingBang();
    await inboundEmail.routeLater();
  }
}

constSet(
  constGet(Trails, "Conductor::ActionMailbox") as object,
  "ReroutesController",
  ReroutesController,
);
