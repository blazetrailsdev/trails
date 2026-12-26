import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { symInspect } from "../options.js";
import { Matcher } from "./matcher.js";

export class HandleEventMatcher extends Matcher {
  override async matchesEvents(_events: readonly string[]): Promise<boolean> {
    return !(await this.isInvalidEvents());
  }

  override description(): string {
    let message = super.description();
    const stateMachineScope = this.stateMachineScope();
    if (stateMachineScope !== null) message += ` on ${symInspect(stateMachineScope)}`;
    return `handle ${message}`;
  }

  private async isInvalidEvents(): Promise<boolean> {
    const invalidEvents = await this.introspector.invalidEvents(this.events);
    if (invalidEvents.length > 0) {
      this.failureMessage =
        `Expected to be able to handle events: ${invalidEvents.join(", ")} ` +
        `in state: ${rbObjAsString(this.introspector.currentStateValue())}`;
    }
    return invalidEvents.length > 0;
  }
}
