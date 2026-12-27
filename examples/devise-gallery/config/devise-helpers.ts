import type { Devise } from "@blazetrails/devise";
import type { Member } from "../app/models/member.ts";

/** Helpers that Devise adds to every view, and what its mailer sets, for the member views. */
declare module "@blazetrails/actionview" {
  interface Base {
    readonly Devise: typeof Devise;
    readonly resource: Member & (() => Member);
    readonly scopeName: string;
    readonly token: string;
    readonly rememberMe: unknown;
    resourceName(): string;
    registrationPath(scope: string): string;
    sessionPath(scope: string): string;
    magicLinkUrl(resource: Member, params: Record<string, unknown>): string;
    t(key: string, options?: Record<string, unknown>): string;
  }
}
