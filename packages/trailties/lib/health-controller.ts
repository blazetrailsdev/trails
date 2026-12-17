import "./constants.health-controller.generated.js";
import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import { ActionController } from "@blazetrails/actionpack";
import { Time } from "@blazetrails/date";
import { Trails } from "./trails.js";

export class HealthController extends ActionController.Base {
  static override controllerPath(): string {
    return "trails/health";
  }

  async show(): Promise<void> {
    await this.renderUp();
  }

  /** @internal */
  async renderUp(): Promise<void> {
    await this.respondTo((format) => {
      format.html(() => this.render({ html: this.htmlStatus({ color: "green" }) }));
      format.json(() =>
        this.render({ json: { status: "up", timestamp: Time.current().iso8601() } }),
      );
    });
  }

  /** @internal */
  async renderDown(): Promise<void> {
    await this.respondTo((format) => {
      format.html(() => this.render({ html: this.htmlStatus({ color: "red" }), status: 500 }));
      format.json(() =>
        this.render({
          json: { status: "down", timestamp: Time.current().iso8601() },
          status: 500,
        }),
      );
    });
  }

  /** @internal */
  htmlStatus({ color }: { color: string }): SafeBuffer {
    return htmlSafe(`<!DOCTYPE html><html><body style="background-color: ${color}"></body></html>`);
  }
}

HealthController.rescueFrom(Error, {
  with: function (this: HealthController) {
    return this.renderDown();
  },
});

Trails.HealthController = HealthController;
