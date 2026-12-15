import type { One } from "@blazetrails/activestorage";
import type { DataAccessor } from "@blazetrails/activemodel/schematized-json";
import { include, type Included } from "@blazetrails/activesupport";
import { ApplicationRecord } from "./application-record.ts";
import { Joinable } from "./account/joinable.ts";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface Account extends Included<typeof Joinable> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Account extends ApplicationRecord {
  declare name: string;
  declare join_code: string;
  declare custom_styles: string | null;
  declare settings: DataAccessor;
  declare logo: One;

  static {
    include(this, Joinable);

    this.hasOneAttached(
      "logo",
      undefined,
      (attachable: { variant(name: string, options: object): void }) => {
        attachable.variant("large", { resizeToLimit: [512, 512], format: "png" });
        attachable.variant("small", { resizeToLimit: [192, 192], format: "png" });
      },
    );

    this.hasJson("settings", { restrict_room_creation_to_administrators: false });
  }

  async logoVariant(size: string): Promise<unknown> {
    await this.logo.load();
    await (
      await this.logo.attachment
    )?.blob;
    if (this.logo.isVariable()) return await this.logo.variant(size)!.processed();
    return null;
  }
}
