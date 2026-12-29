import type { Admin } from "../app/models/admin.ts";
import type { Member } from "../app/models/member.ts";

/** Helpers that Devise adds to every view for the member and admin views. */
declare module "@blazetrails/actionview" {
  interface Base {
    readonly resource: Member & (() => Member & Admin);
    isDeviseController(): boolean;
    resourceName(): string;
    registrationPath(scope: string): string;
    sessionPath(scope: string): string;
    unlockPath(scope: string): string;
    t(key: string, options?: Record<string, unknown>): string;
  }
}
