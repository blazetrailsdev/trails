import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { symInspect } from "../options.js";
import { Matcher } from "./matcher.js";

export class RejectEventMatcher extends Matcher {
  override async matchesEvents(_events: readonly string[]): Promise<boolean> {
    return !(await this.isValidEvents());
  }

  override description(): string {
    let message = super.description();
    const stateMachineScope = this.stateMachineScope();
    if (stateMachineScope !== null) message += ` on ${symInspect(stateMachineScope)}`;
    return `reject ${message}`;
  }

  private async isValidEvents(): Promise<boolean> {
    const validEvents = await this.introspector.validEvents(this.events);
    if (validEvents.length > 0) {
      this.failureMessage =
        `Did not expect to be able to handle events: ${validEvents.join(", ")} ` +
        `in state: ${rbObjAsString(this.introspector.currentStateValue())}`;
    }
    return validEvents.length > 0;
  }
}
