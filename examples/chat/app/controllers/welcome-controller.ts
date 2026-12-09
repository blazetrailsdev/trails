import { ApplicationController } from "./application-controller.ts";
import { Current } from "../models/current.ts";

export class WelcomeController extends ApplicationController {
  async show(): Promise<void> {
    if (await Current.user!.rooms.isAny()) {
      await this.redirectTo(this.roomUrl(await this.lastRoomVisited()));
    } else {
      await this.render();
    }
  }
}
