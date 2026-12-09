import { Room } from "../room.ts";
import { User } from "../user.ts";

export class Open extends Room {
  static {
    this.afterSaveCommit(":grantAccessToAllUsers");
  }

  private async grantAccessToAllUsers(): Promise<void> {
    if (this.attributePreviouslyChanged("type", { to: "Rooms::Open" })) {
      await this.memberships.grantTo(User.active());
    }
  }
}
