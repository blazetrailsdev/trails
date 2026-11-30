import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const AccountsHelper = {
  accountLogoTag(this: ViewHost, { style = null }: { style?: string | null } = {}): SafeBuffer {
    return this.tag().figure(
      this.imageTag((this.freshAccountLogoPath as () => string)(), {
        alt: "Account logo",
        size: 300,
      }),
      { class: `account-logo avatar ${style ?? ""}` },
    );
  },
};
