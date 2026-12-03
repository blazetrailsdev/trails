import { Reader } from "../models/reader.ts";
import { ApplicationController } from "./application-controller.ts";

export class SessionsController extends ApplicationController {
  declare rootPath: () => string;

  async create(): Promise<void> {
    const reader = await Reader.findBy({ id: this.params.get("reader_id") });
    await this.session.set("reader_id", reader?.id ?? null);
    const notice = reader == null ? "Browsing as a guest." : `Reading as ${reader.name}.`;
    await this.redirectBackOrTo(this.rootPath(), { notice, status: ":see_other" });
  }

  async destroy(): Promise<void> {
    await this.session.set("reader_id", null);
    await this.redirectTo(this.rootPath(), {
      notice: "Browsing as a guest.",
      status: ":see_other",
    });
  }
}
