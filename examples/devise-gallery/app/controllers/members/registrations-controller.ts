import { RegistrationsController as DeviseRegistrationsController } from "@blazetrails/devise/app/controllers/devise/registrations-controller.js";
import type { Member } from "../../models/member.ts";

/** Devise's own controller, for an account that has no password. */
export class RegistrationsController extends DeviseRegistrationsController {
  /** Sends a link instead of signing in, so that only someone who reads the email gets in. */
  protected override async signUp(_resourceName: string, resource: unknown): Promise<void> {
    await (resource as Member).sendMagicLink();
  }
}
