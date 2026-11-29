import { minutes, toSentence } from "@blazetrails/activesupport";
import type { Parameters } from "@blazetrails/actionpack";
import { RecordInvalid } from "@blazetrails/activerecord";
import { partition } from "@blazetrails/ruby-compat";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import type { Membership } from "../../models/membership.ts";
import type { Room } from "../../models/room.ts";
import type { User } from "../../models/user.ts";

export class ProfilesController extends ApplicationController {
  declare user: User;
  declare directMemberships: Membership[];
  declare sharedMemberships: Membership[];

  static {
    this.beforeAction(":setUser");

    this.rateLimit({
      to: 10,
      within: minutes(3),
      only: "update",
      if: ":isAnsweringPasswordChallenge",
      with: async function (this: ProfilesController) {
        await this.redirectTo(this.userProfileUrl(), {
          alert: "Too many attempts. Try again in a few minutes.",
        });
      },
    });
  }

  async show(): Promise<void> {
    const memberships = await Current.user!.memberships.withOrderedRoom().toArray();
    const rooms = new Map<Membership, Room>();
    for (const m of memberships) rooms.set(m, await m.room);
    [this.directMemberships, this.sharedMemberships] = partition(memberships, (m: Membership) =>
      rooms.get(m)!.isDirect(),
    );
  }

  async update(): Promise<void> {
    try {
      if (await this.user.update(this.userParams())) {
        if (this.user.isSavedChangeToAttribute("password_digest")) {
          await this.startNewSessionFor(this.user);
        }

        await this.redirectTo(this.userProfileUrl(), { notice: this.updateNotice() });
      } else {
        await this.redirectTo(this.userProfileUrl(), { alert: this.updateAlert() });
      }
    } catch (error) {
      if (!(error instanceof RecordInvalid)) throw error;
      await this.redirectTo(this.newSessionUrl());
    }
  }

  private setUser(): void {
    this.user = Current.user!;
  }

  private userParams(): Record<string, unknown> {
    const permitted = (this.params.require("user") as Parameters)
      .permit("name", "avatar", "email_address", "password", "bio")
      .toH() as unknown as Record<string, unknown>;
    return {
      ...Object.fromEntries(Object.entries(permitted).filter(([, v]) => v != null)),
      password_challenge: this.passwordChallenge(),
    };
  }

  private passwordChallenge(): string {
    const challenge = this.params.dig("user", "password_challenge");
    return typeof challenge === "string" ? challenge : "";
  }

  private isAnsweringPasswordChallenge(): boolean {
    return this.passwordChallenge() !== "";
  }

  private updateNotice(): string {
    return (this.params.get("user") as Parameters).get("avatar")
      ? "It may take up to 30 minutes to change everywhere."
      : "✓";
  }

  private updateAlert(): string {
    if (!this.user.errors.isInclude("password_challenge")) {
      return toSentence(this.user.errors.fullMessages);
    } else if (this.passwordChallenge() === "") {
      return "Enter your current password to change it.";
    } else {
      return "That isn't your current password.";
    }
  }
}
