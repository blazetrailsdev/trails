import type { One } from "@blazetrails/activestorage";
import { BooleanType } from "@blazetrails/activemodel";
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
  declare restrict_room_creation_to_administrators: unknown;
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

    // Upstream `has_json :settings` (vendor/campfire/v1.5.13/app/models/account.rb:9) is Rails 8.2; trails
    // targets Rails 8.1.4.1 by operator ruling (2026-12-15), so this is
    // `store_accessor` (vendor/rails/v8.1.4.1/activerecord/lib/active_record/store.rb:112) on the json column.
    this.storeAccessor("settings", "restrict_room_creation_to_administrators");
  }

  /** @noRailsEquivalent PERMANENT — has_json's `settings.restrict_room_creation_to_administrators?` (vendor/campfire/v1.5.13/app/models/account.rb:9), a boolean defaulting to false, on Rails 8.1.4.1's untyped store_accessor (vendor/rails/v8.1.4.1/activerecord/lib/active_record/store.rb:112) by operator ruling (2026-12-15). */
  isRestrictRoomCreationToAdministrators(): boolean {
    return new BooleanType().cast(this.restrict_room_creation_to_administrators) ?? false;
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
