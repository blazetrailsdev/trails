import { include, minutes, weeks } from "@blazetrails/activesupport";
import { InvalidSignature } from "@blazetrails/activesupport/message-verifier";
import { Blob, Streaming } from "@blazetrails/activestorage";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import { User } from "../../models/user.ts";

export class AvatarsController extends ApplicationController {
  declare user: User;

  static {
    include(this, Streaming);

    this.rescueFrom(InvalidSignature, async function (this: AvatarsController) {
      await this.head(":not_found");
    });
  }

  async show(): Promise<void> {
    this.user = await User.fromAvatarToken(this.params.get("user_id") as string);

    if (await this.isStale(undefined, { etag: this.user })) {
      this.expiresIn(minutes(30), { public: true, staleWhileRevalidate: weeks(1) });

      const avatarVariant = (await this.user.avatarVariant()) as {
        key: string | Promise<string>;
      } | null;
      if (avatarVariant != null) {
        await this.sendWebpBlobFile(await avatarVariant.key);
      } else if (this.user.isBot()) {
        await this.renderDefaultBot();
      } else {
        await this.renderInitials();
      }
    }
  }

  async destroy(): Promise<void> {
    await Current.user!.avatar.destroy();
    await this.redirectTo(this.userProfileUrl());
  }

  private async sendWebpBlobFile(key: string): Promise<void> {
    await this.sendFile(
      (Blob.service as unknown as { pathFor(key: string): string }).pathFor(key),
      { contentType: "image/webp", disposition: ":inline" },
    );
  }

  /** @missingRailsArgs join — PERMANENT */
  private async renderDefaultBot(): Promise<void> {
    await this.sendFile(
      String(Trails.root()!.join("app/javascript/images/default-bot-avatar.svg")),
      {
        contentType: "image/svg+xml",
        disposition: ":inline",
      },
    );
  }

  private async renderInitials(): Promise<void> {
    await this.render({ formats: ":svg" });
  }
}
