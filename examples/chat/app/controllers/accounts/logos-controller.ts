import { include, minutes, weeks } from "@blazetrails/activesupport";
import { Blob, Streaming } from "@blazetrails/activestorage";
import { Trails } from "@blazetrails/trailties";
import { AssetUrlHelper } from "@blazetrails/actionview/helpers/asset-url-helper";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";

export class LogosController extends ApplicationController {
  static {
    include(this, Streaming);
    include(this, AssetUrlHelper);

    this.allowUnauthenticatedAccess({ only: "show" });
    this.beforeAction(":ensureCanAdminister", { only: "destroy" });
  }

  async show(): Promise<void> {
    const account = await Current.account();
    if (await this.isStale(undefined, { etag: account })) {
      this.expiresIn(minutes(5), { public: true, staleWhileRevalidate: weeks(1) });

      const logoVariant = (await account?.logoVariant(this.logoSize())) as {
        key: string | Promise<string>;
      } | null;
      if (logoVariant != null) {
        await this.sendPngFile(
          (Blob.service as unknown as { pathFor(key: string): string }).pathFor(
            await logoVariant.key,
          ),
        );
      } else {
        await this.sendStockIcon();
      }
    }
  }

  async destroy(): Promise<void> {
    const logo = (await Current.account())!.logo;
    await logo.load();
    await logo.destroy();
    await this.redirectTo(this.editAccountUrl());
  }

  private async sendPngFile(path: string): Promise<void> {
    await this.sendFile(path, { contentType: "image/png", disposition: ":inline" });
  }

  private async sendStockIcon(): Promise<void> {
    if (this.isSmallLogo()) {
      await this.sendPngFile(this.logoPath("app-icon-192.png"));
    } else {
      await this.sendPngFile(this.logoPath("app-icon.png"));
    }
  }

  private logoSize(): string {
    return this.isSmallLogo() ? "small" : "large";
  }

  private isSmallLogo(): boolean {
    return this.params.get("size") === "small";
  }

  private logoPath(filename: string): string {
    return String(Trails.root()!.join(`app/javascript/images/logos/${filename}`));
  }
}
