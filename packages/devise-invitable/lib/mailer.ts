import type { MailerAssigns } from "@blazetrails/devise";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import "./devise-invitable.js";
import type { InvitableRecord } from "./models.js";
import { DeviseInvitable } from "./namespaces.js";

type Options = Record<string, unknown>;

declare module "@blazetrails/actionview" {
  interface Base {
    invitationPath(resourceOrScope: unknown, ...args: unknown[]): string;
    acceptInvitationUrl(resourceOrScope: unknown, ...args: unknown[]): string;
  }

  interface ViewAssigns {
    "devise/mailer/invitation-instructions": MailerAssigns & {
      resource: {
        invitationDueAt(): ReturnType<InvitableRecord["invitationDueAt"]>;
      };
      rootUrl(): string;
    };
  }
}

interface Host {
  deviseMail(record: object, action: string, opts: Options): Promise<unknown>;
}

export class Mailer {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  invitationInstructions(record: object, token: unknown, opts: Options = {}): Promise<unknown> {
    rbObjIvarSet(this, "@token", token);
    return (this as unknown as Host).deviseMail(record, "invitationInstructions", opts);
  }
}

DeviseInvitable.Mailer = Mailer;
