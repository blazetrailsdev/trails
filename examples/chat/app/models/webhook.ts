import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { ActiveStorage } from "@blazetrails/activestorage";
import { MimeType } from "@blazetrails/actionpack";
import { seconds } from "@blazetrails/activesupport";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { StringIO } from "@blazetrails/ruby-compat";
import { URI } from "@blazetrails/ruby-compat/uri";
import { Trails } from "@blazetrails/trailties";
import { ApplicationRecord } from "./application-record.ts";
import type { Message } from "./message.ts";
import type { Room } from "./room.ts";
import type { User } from "./user.ts";

type Response = { body: unknown; code: string; contentType: string | null };
type UrlHelpers = Record<string, (...args: unknown[]) => string>;

export class Webhook extends ApplicationRecord {
  static readonly ENDPOINT_TIMEOUT = seconds(7);

  declare url: string | null;
  declare user: Promise<User>;
  private _uri?: InstanceType<typeof URI.Generic>;

  static {
    this.belongsTo("user");
  }

  async deliver(message: Message): Promise<unknown> {
    try {
      const response = await this.post(await this.payload(message));
      let text: string | null;
      let attachment: unknown;
      if ((text = this.extractTextFrom(response)) != null) {
        await this.receiveTextReplyTo(await message.room, { text });
      } else if ((attachment = await this.extractAttachmentFrom(response)) != null) {
        await this.receiveAttachmentReplyTo(await message.room, { attachment });
      }
      return response;
    } catch (e) {
      if (e instanceof Net.OpenTimeout || e instanceof Net.ReadTimeout) {
        return await this.receiveTextReplyTo(await message.room, {
          text: `Failed to respond within ${Webhook.ENDPOINT_TIMEOUT.inspect()}`,
        });
      }
      throw e;
    }
  }

  private async post(payload: string): Promise<Response> {
    const request = new HTTP.Post(this.uri(), { "Content-Type": "application/json" });
    request.body = payload;
    return await this.http().request(request);
  }

  private http(): HTTP {
    const uri = this.uri();
    const http = new HTTP(uri.host!, uri.port);
    http.useSsl = uri.scheme === "https";
    http.openTimeout = Webhook.ENDPOINT_TIMEOUT.toI();
    http.readTimeout = Webhook.ENDPOINT_TIMEOUT.toI();
    return http;
  }

  private uri(): InstanceType<typeof URI.Generic> {
    return (this._uri ??= URI.parse(this.url!));
  }

  private async payload(message: Message): Promise<string> {
    const creator = await message.creator;
    const room = await message.room;
    await message.richTextBody;
    return ActiveSupportJSON.encode({
      user: { id: creator.id, name: creator.name },
      room: { id: room.id, name: room.name, path: await this.roomBotMessagesPath(message) },
      message: {
        id: message.id,
        body: {
          html: message.body.body,
          plain: await this.withoutRecipientMentions(await message.plainTextBody()),
        },
        path: await this.messagePath(message),
      },
    });
  }

  private urlHelpers(): UrlHelpers {
    return Trails.application.routes().urlHelpers() as unknown as UrlHelpers;
  }

  private async messagePath(message: Message): Promise<string> {
    return this.urlHelpers().roomAtMessagePath(await message.room, message);
  }

  private async roomBotMessagesPath(message: Message): Promise<string> {
    return this.urlHelpers().roomBotMessagesPath(await message.room, (await this.user).botKey());
  }

  private extractTextFrom(response: Response): string | null {
    if (
      response.code === "200" &&
      ["text/html", "text/plain"].includes(response.contentType ?? "")
    ) {
      const body = response.body;
      return body instanceof Uint8Array ? new TextDecoder().decode(body) : String(body ?? "");
    }
    return null;
  }

  private async receiveTextReplyTo(room: Room, { text }: { text: string }): Promise<void> {
    const message = await room.messages.createBang({ body: text, creator: await this.user });
    await message.broadcastCreate();
  }

  private async extractAttachmentFrom(response: Response): Promise<unknown> {
    const contentType = response.contentType;
    let mimeType: InstanceType<typeof MimeType> | null;
    if (response.code === "200" && contentType && (mimeType = MimeType.lookup(contentType))) {
      return await ActiveStorage.Blob!.createAndUploadBang({
        io: new StringIO(response.body as string),
        filename: `attachment.${mimeType.symbol}`,
        contentType: mimeType.toString(),
      });
    }
    return null;
  }

  private async receiveAttachmentReplyTo(
    room: Room,
    { attachment }: { attachment: unknown },
  ): Promise<void> {
    const { Message } = await import("./message.ts");
    const message = await Message.createWithAttachmentBang.call(room.messages as never, {
      attachment,
      creator: await this.user,
    });
    await message.broadcastCreate();
  }

  private async withoutRecipientMentions(body: string): Promise<string> {
    return body
      .replaceAll((await this.user).attachablePlainTextRepresentation(null), "")
      .replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
  }
}
