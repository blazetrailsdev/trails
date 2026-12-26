import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { symInspect } from "../options.js";
import { Matcher } from "./matcher.js";

export class HaveStateMatcher extends Matcher {
  override matchesStates(_states: readonly string[]): boolean {
    if (this.isUndefinedStates()) return false;
    this.checkValue();
    return this.failureMessage === null;
  }

  override description(): string {
    let message = super.description();
    if (this.stateValue !== null) message += ` == ${rbInspect(this.stateValue)}`;
    if (this.stateMachineScope !== null) message += ` on ${symInspect(this.stateMachineScope)}`;
    return `have ${message}`;
  }

  private isUndefinedStates(): boolean {
    const undefinedStates = this.introspector.undefinedStates(this.states);
    if (undefinedStates.length > 0) {
      this.failureMessage =
        `Expected ${this.introspector.stateMachineAttribute()} ` +
        `to allow states: ${undefinedStates.join(", ")}`;
    }
    return undefinedStates.length > 0;
  }

  private checkValue(): void {
    const [name] = this.states;
    if (
      this.stateValue !== null &&
      !rbEqual(this.introspector.state(name)!.value(), this.stateValue)
    ) {
      this.failureMessage = `Expected ${name} to have value ${rbObjAsString(this.stateValue)}`;
    }
  }
}
