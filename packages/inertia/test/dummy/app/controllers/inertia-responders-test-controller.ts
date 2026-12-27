import { Responder } from "@blazetrails/responders";
import { ApplicationController } from "./application-controller.js";

export class InertiaRespondersTestController extends ApplicationController {
  static {
    this.responder = Responder;
    this.respondTo("html");
  }

  async redirectTest(): Promise<void> {
    await this.respondWith(new Object(), { location: "/foo" });
  }
}
