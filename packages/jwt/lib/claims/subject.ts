import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { InvalidSubError } from "../error.js";

export class Subject {
  private _expectedSubject: string;

  constructor({ expectedSubject }: { expectedSubject: unknown }) {
    this._expectedSubject = rbObjAsString(expectedSubject);
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): void {
    const sub = (context.payload as Record<string, unknown>)["sub"];
    if (!(rbObjAsString(sub) === this.expectedSubject)) {
      throw new InvalidSubError(
        `Invalid subject. Expected ${this.expectedSubject}, received ${sub != null && sub !== false ? rbObjAsString(sub) : "<none>"}`,
      );
    }
  }

  /** @internal */
  private get expectedSubject(): string {
    return this._expectedSubject;
  }
}

JWTClaimsSeat.Subject = Subject;
