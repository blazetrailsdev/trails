import type { Admin } from "../app/models/admin.ts";
import type { Member } from "../app/models/member.ts";

/** What `DeviseController` gives its views, for the ones this app keeps under an account type's own path. */
declare module "@blazetrails/actionview" {
  interface Base {
    readonly resource: Member & (() => Member & Admin);
    isDeviseController(): boolean;
    resourceName(): string;
  }
}
