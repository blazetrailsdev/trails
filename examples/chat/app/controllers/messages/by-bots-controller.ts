import { include, isBlank, isPresent } from "@blazetrails/activesupport";
import type { Parameters } from "@blazetrails/actionpack";
import { MessagesController } from "../messages-controller.ts";
import { RawRequestBody } from "../concerns/raw-request-body.ts";
import { Current } from "../../models/current.ts";
import type { Room } from "../../models/room.ts";

interface MessagesScope {
  count(): Promise<number>;
  after(message: unknown): { isExists(): Promise<boolean> };
  before(message: unknown): { isExists(): Promise<boolean> };
}

export class ByBotsController extends MessagesController {
  /** @internal */
  declare protected rawRequestBody: (typeof RawRequestBody)["rawRequestBody"];

  static {
    include(this, RawRequestBody);

    this.allowBotAccess({ only: ["index", "create", "update", "destroy"] });

    this.beforeAction(":setRoom");
    this.beforeAction(":setMessage", { only: ["update", "destroy"] });
    this.beforeAction(":ensureCanAdminister", { only: ["update", "destroy"] });
    this.beforeAction(":ensureBodyOrAttachmentPresent", { only: "create" });
  }

  override async index(): Promise<void> {
    this.messages = await this.findPagedMessages();
    await this.setPaginationHeaders();
  }

  override async create(): Promise<void> {
    await super.create();
    await this.head(":created", { location: this.messageUrl(this.message) });
  }

  override async destroy(): Promise<void> {
    await super.destroy();
    await this.head(":no_content");
  }

  /** @internal */
  override async setRoom(): Promise<void> {
    this.room = (await Current.user!.rooms.findBy({ id: this.params.get("room_id") })) as Room;

    if (!this.room) await this.head(":not_found");
  }

  private async ensureBodyOrAttachmentPresent(): Promise<void> {
    if (isBlank(this.params.get("attachment")) && isBlank(await this.rawRequestBody())) {
      await this.head(":unprocessable_content");
    }
  }

  private async setPaginationHeaders(): Promise<void> {
    const messages = this.room.messages as unknown as MessagesScope;
    this.headers.set("X-Total-Count", String(await messages.count()));

    const nextPage = await this.nextPageParams();
    if (nextPage) {
      this.headers.set(
        "Link",
        `<${this.roomBotMessagesUrl(this.room, this.params.get("bot_key"), nextPage)}>; rel="next"`,
      );
    }
  }

  private async nextPageParams(): Promise<Record<string, unknown> | null> {
    const messages = this.room.messages as unknown as MessagesScope;
    if (this.messages.length > 0) {
      if (isPresent(this.params.get("after"))) {
        if (await messages.after(this.messages.at(-1)).isExists()) {
          return { after: this.messages.at(-1)!.id };
        }
      } else {
        if (await messages.before(this.messages[0]).isExists()) {
          return { before: this.messages[0].id };
        }
      }
    }
    return null;
  }

  protected override async messageParams(): Promise<Parameters | Record<string, unknown>> {
    if (this.params.get("attachment") != null && this.params.get("attachment") !== false) {
      return this.params.permit("attachment");
    } else {
      return { body: await this.rawRequestBody() };
    }
  }
}
