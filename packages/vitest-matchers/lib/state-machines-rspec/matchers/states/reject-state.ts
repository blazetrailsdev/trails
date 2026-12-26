import { symInspect } from "../options.js";
import { Matcher } from "./matcher.js";

export class RejectStateMatcher extends Matcher {
  override matchesStates(_states: readonly string[]): boolean {
    return this.isNoDefinedStates();
  }

  override description(): string {
    let message = super.description();
    const stateMachineScope = this.stateMachineScope();
    if (stateMachineScope !== null) message += ` on ${symInspect(stateMachineScope)}`;
    return `not have ${message}`;
  }

  private isNoDefinedStates(): boolean {
    const definedStates = this.introspector.definedStates(this.states);
    if (definedStates.length > 0) {
      this.failureMessage =
        `Did not expect ${this.introspector.stateMachineAttribute()} ` +
        `to allow states: ${definedStates.join(", ")}`;
    }
    return definedStates.length === 0;
  }
}
