import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { InvalidSubError } from "../error.js";

export class Subject {
  private _expectedSubject: string;

  constructor({ expectedSubject }: { expectedSubject: unknown }) {
    this._expectedSubject = rbObjAsString(expectedSubject);
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): null {
    const sub = rbObjIsKindOf(context.payload, Hash)
      ? (context.payload as Record<string, unknown>)["sub"]
      : null;
    if (
      sub != null &&
      strip(this.expectedSubject) !== "" &&
      rbObjAsString(sub) === this.expectedSubject
    ) {
      return null;
    }

    throw new InvalidSubError(
      `Invalid subject. Expected ${this.expectedSubject}, received ${sub == null ? "<none>" : rbObjAsString(sub)}`,
    );
  }

  /** @internal */
  private get expectedSubject(): string {
    return this._expectedSubject;
  }
}

JWTClaimsSeat.Subject = Subject;
