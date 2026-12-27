import type { Devise } from "@blazetrails/devise";
import type { Admin } from "../app/models/admin.ts";
import type { Member } from "../app/models/member.ts";

/** Helpers that Devise adds to every view, and what its mailer sets, for the member and admin views. */
declare module "@blazetrails/actionview" {
  interface Base {
    readonly Devise: typeof Devise;
    readonly resource: Member & (() => Member & Admin);
    readonly scopeName: string;
    readonly token: string;
    readonly rememberMe: unknown;
    isDeviseController(): boolean;
    resourceName(): string;
    registrationPath(scope: string): string;
    sessionPath(scope: string): string;
    unlockPath(scope: string): string;
    magicLinkUrl(resource: Member, params: Record<string, unknown>): string;
    t(key: string, options?: Record<string, unknown>): string;
  }
}
