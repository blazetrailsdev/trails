import { defineModule, extend, included, inquiry, isPresent } from "@blazetrails/activesupport";
import type { ActionController } from "@blazetrails/actionpack";
import { Trails } from "@blazetrails/trailties";
import { Current } from "../../models/current.ts";
import type { Session } from "../../models/session.ts";
import { User } from "../../models/user.ts";
import { SessionLookup } from "./authentication/session-lookup.ts";

type Options = Record<string, unknown>;

interface HostClass {
  skipBeforeAction(name: string, options?: Options): void;
  beforeAction(...args: unknown[]): void;
  helperMethod(name: string): void;
  protectFromForgery(options: Options): void;
}

export interface Host extends ActionController.Base {
  findSessionByCookie(): Promise<Session | null>;
  isSignedIn(): boolean;
  requireAuthentication(): Promise<unknown>;
  restoreAuthentication(): Promise<unknown>;
  botAuthentication(): Promise<unknown>;
  requestAuthentication(): Promise<void>;
  startNewSessionFor(user: User): Promise<Session>;
  resumeSession(session: Session): Promise<void>;
  terminateCurrentSession(): Promise<void>;
  disconnectRemoteConnections(): Promise<void>;
  authenticatedAs(session: Session): Promise<void>;
  postAuthenticatingUrl(): Promise<string>;
  setAuthenticationCookie(session: Session): void;
  removeAuthenticationCookie(): void;
  setAuthenticatedBy(method: string): ReturnType<typeof inquiry>;
  authenticatedBy(): ReturnType<typeof inquiry>;
  _authenticatedBy?: ReturnType<typeof inquiry>;
}

export const ClassMethods = {
  allowUnauthenticatedAccess(this: HostClass, options: Options = {}): void {
    this.skipBeforeAction(":requireAuthentication", options);
  },

  allowBotAccess(this: HostClass, options: Options = {}): void {
    this.skipBeforeAction(":denyBots", options);
  },

  requireUnauthenticatedAccess(this: HostClass, options: Options = {}): void {
    this.skipBeforeAction(":requireAuthentication", options);
    this.beforeAction(":restoreAuthentication", ":redirectSignedInUserToRoot", options);
  },
};

export const Authentication = defineModule(
  {
    [included](base: HostClass): void {
      extend(base, ClassMethods);

      base.beforeAction(":requireAuthentication");
      base.beforeAction(":denyBots");
      base.helperMethod("isSignedIn");

      base.protectFromForgery({
        with: "exception",
        unless: function (this: Host) {
          return this.authenticatedBy().isBotKey();
        },
      });
    },
  },
  undefined,
  {
    ...SessionLookup,

    /** @internal */
    isSignedIn(this: Host): boolean {
      return isPresent(Current.user);
    },

    /** @internal */
    async requireAuthentication(this: Host): Promise<unknown> {
      return (
        (await this.restoreAuthentication()) ||
        (await this.botAuthentication()) ||
        (await this.requestAuthentication())
      );
    },

    /** @internal */
    async restoreAuthentication(this: Host): Promise<unknown> {
      const session = await this.findSessionByCookie();
      if (session) {
        await this.resumeSession(session);
        return session;
      }
    },

    /** @internal */
    async botAuthentication(this: Host): Promise<unknown> {
      const botKey = this.params.get("bot_key") as string | null;
      if (isPresent(botKey)) {
        const bot = await User.authenticateBot(botKey!.trim());
        if (bot) {
          Current.user = bot;
          return this.setAuthenticatedBy("bot_key");
        }
      }
    },

    /** @internal */
    async requestAuthentication(this: Host): Promise<void> {
      await this.session.set("return_to_after_authenticating", this.request.url);
      await this.redirectTo(this.newSessionUrl());
    },

    /** @internal */
    async redirectSignedInUserToRoot(this: Host): Promise<void> {
      if (this.isSignedIn()) await this.redirectTo(this.rootUrl());
    },

    /** @internal */
    async startNewSessionFor(this: Host, user: User): Promise<Session> {
      const session = await user.sessions.createBang({
        user_agent: this.request.userAgent,
        ip_address: this.request.remoteIp,
      });
      await this.authenticatedAs(session);
      return session;
    },

    /** @internal */
    async resumeSession(this: Host, session: Session): Promise<void> {
      await session.resume({ userAgent: this.request.userAgent, ipAddress: this.request.remoteIp });
      await this.authenticatedAs(session);
    },

    /** @internal */
    async terminateCurrentSession(this: Host): Promise<void> {
      await Current.session?.destroyBang();
      await this.resetSession();
      this.removeAuthenticationCookie();
      await this.disconnectRemoteConnections();
    },

    /** @internal */
    async disconnectRemoteConnections(this: Host): Promise<void> {
      try {
        await Current.user?.resetRemoteConnections();
      } catch (error) {
        Trails.logger!.warn(
          `Could not disconnect remote connections on sign out: ${(error as Error).constructor.name}`,
        );
      }
    },

    /** @internal */
    async authenticatedAs(this: Host, session: Session): Promise<void> {
      await Current.setSession(session);
      this.setAuthenticatedBy("session");
      this.setAuthenticationCookie(session);
    },

    /** @internal */
    async postAuthenticatingUrl(this: Host): Promise<string> {
      return (
        ((await this.session.delete("return_to_after_authenticating")) as string | null) ??
        this.rootUrl()
      );
    },

    /** @internal */
    setAuthenticationCookie(this: Host, session: Session): void {
      this.cookies().signed.permanent.set("session_token", {
        value: session.token,
        httponly: true,
        sameSite: ":lax",
      });
    },

    /** @internal */
    removeAuthenticationCookie(this: Host): void {
      this.cookies().delete("session_token");
    },

    /** @internal */
    async denyBots(this: Host): Promise<void> {
      if (this.authenticatedBy().isBotKey()) await this.head(":forbidden");
    },

    /** @internal */
    setAuthenticatedBy(this: Host, method: string): ReturnType<typeof inquiry> {
      return (this._authenticatedBy = inquiry.call(String(method)));
    },

    /** @internal */
    authenticatedBy(this: Host): ReturnType<typeof inquiry> {
      return (this._authenticatedBy ??= inquiry.call(""));
    },
  },
);
