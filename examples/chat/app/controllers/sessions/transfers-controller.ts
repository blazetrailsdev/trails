import { RecordInvalid } from "@blazetrails/activerecord";
import { ApplicationController } from "../application-controller.ts";
import { User } from "../../models/user.ts";

export class TransfersController extends ApplicationController {
  static {
    this.allowUnauthenticatedAccess();
  }

  async show(): Promise<void> {}

  async update(): Promise<void> {
    try {
      const user = await (
        User.active() as unknown as { findByTransferId(id: unknown): Promise<User | null> }
      ).findByTransferId(this.params.get("id"));
      if (user) {
        await this.startNewSessionFor(user);
        await this.redirectTo(await this.postAuthenticatingUrl());
      } else {
        await this.head(":bad_request");
      }
    } catch (error) {
      if (!(error instanceof RecordInvalid)) throw error;
      await this.head(":bad_request");
    }
  }
}
