import { Time } from "@blazetrails/date";
import { ActionCable } from "@blazetrails/actioncable";
import { Base } from "@blazetrails/actioncable/connection/base";
import { minutes } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat";
import {
  SessionLookup,
  type SessionLookupHost,
} from "../../controllers/concerns/authentication/session-lookup.ts";
import { Session } from "../../models/session.ts";
import type { User } from "../../models/user.ts";

export class Connection extends Base {
  static readonly SESSION_CHECK_INTERVAL = minutes(1);

  declare currentUser: User | null;
  private sessionCheckedAt: Time | null = null;
  private verifiedSession: Session | null = null;

  static {
    include(this, SessionLookup);
    this.identifiedBy("currentUser");
  }

  async connect(): Promise<void> {
    this.currentUser = await this.findVerifiedUser();
    this.sessionCheckedAt = Time.now();
  }

  override beat(): boolean | undefined {
    const result = super.beat();
    if (
      this.sessionCheckedAt != null &&
      this.sessionCheckedAt.isBefore(Connection.SESSION_CHECK_INTERVAL.ago())
    ) {
      this.checkSession();
    }
    return result;
  }

  private async findVerifiedUser(): Promise<User> {
    const host: SessionLookupHost = { cookies: () => this.cookies };
    this.verifiedSession = await SessionLookup.findSessionByCookie.call(host);
    if (this.verifiedSession != null) {
      return await this.verifiedSession.user;
    } else {
      return this.rejectUnauthorizedConnection();
    }
  }

  /** @missingRailsCall perform_work — CONVERGEABLE actioncable-connection-perform-work */
  private checkSession(): void {
    this.sessionCheckedAt = Time.now();
    this.sendAsync("closeUnlessSessionRemains");
  }

  private async closeUnlessSessionRemains(): Promise<void> {
    if (!(await Session.isExists(this.verifiedSession!.id))) {
      this.close({ reason: ActionCable.INTERNAL.disconnectReasons.unauthorized });
    }
  }
}
