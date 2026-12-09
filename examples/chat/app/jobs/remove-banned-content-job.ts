import type { User } from "../models/user.ts";
import { ApplicationJob } from "./application-job.ts";

export class RemoveBannedContentJob extends ApplicationJob {
  async perform(user: User): Promise<void> {
    await user.removeBannedContent();
  }
}
