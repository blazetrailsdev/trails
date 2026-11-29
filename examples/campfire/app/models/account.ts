import type { One } from "@blazetrails/activestorage";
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
  declare settings: Record<string, unknown> | null;
  declare logo: One;
  declare restrictRoomCreationToAdministrators: boolean;

  static {
    include(this, Joinable);

    this.hasOneAttached("logo", (attachable) => {
      attachable.variant("large", { resizeToLimit: [512, 512], format: "png" });
      attachable.variant("small", { resizeToLimit: [192, 192], format: "png" });
    });

    // Campfire's `has_json` (from Rails 8.2, `active_record/json_attribute`) is not in
    // Rails 8.0; the setting is read and written through the `settings` JSON column.
    Object.defineProperty(this.prototype, "restrictRoomCreationToAdministrators", {
      get(this: Account): boolean {
        const value = this.settings?.["restrict_room_creation_to_administrators"];
        return value == null ? false : value === true || value === "true" || value === "1";
      },
      set(this: Account, value: unknown) {
        this.settings = {
          ...(this.settings ?? {}),
          restrict_room_creation_to_administrators:
            value === true || value === "true" || value === "1",
        };
      },
      configurable: true,
    });
  }

  async logoVariant(size: string): Promise<unknown> {
    if (this.logo.isVariable()) return await this.logo.variant(size).processed();
    return null;
  }
}
