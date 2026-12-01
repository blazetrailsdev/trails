import { defineModule, included } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import type { User } from "../user.ts";

export const Role = defineModule({
  [included](base: typeof Base): void {
    base.enum("role", ["member", "administrator", "bot"]);
  },

  isCanAdminister(
    this: User,
    record: { creator_id?: unknown; isNewRecord?(): boolean } | null = null,
  ): boolean {
    return (
      this.isAdministrator() ||
      (record != null && this.id === record.creator_id) ||
      (record?.isNewRecord?.() ?? false)
    );
  },
});
