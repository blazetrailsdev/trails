import { ApplicationController } from "./application-controller.ts";
import type { Tweet } from "../models/tweet.ts";
import type { User } from "../models/user.ts";

export class HomeController extends ApplicationController {
  declare user: User | null;
  declare tweets: Tweet[];

  async index(): Promise<void> {
    this.user = await this.currentUser();
    this.tweets = this.user ? await this.user.tweets.order({ created_at: "desc" }).limit(20) : [];
  }
}
