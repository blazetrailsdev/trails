import { Room } from "../room.ts";
import { User } from "../user.ts";

// Rooms open to all users on the account. When a new user is added to the account, they're automatically granted membership.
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
