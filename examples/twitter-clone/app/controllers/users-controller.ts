import { ApplicationController } from "./application-controller.ts";
import { User } from "../models/user.ts";

export class UsersController extends ApplicationController {
  async show(): Promise<void> {
    const user = await User.findByBang({ handle: this.params.get("handle") });
    await this.render({
      json: {
        id: user.id,
        handle: user.handle,
        display_name: user.display_name,
        bio: user.bio,
        followers: await user.followers.count(),
        following: await user.following.count(),
      },
    });
  }
}
