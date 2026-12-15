import type { FormBuilder } from "@blazetrails/actionview";
import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../../lib/trails-ext/view-host.ts";

export const ProfilesHelper = {
  profileFormWith(
    this: ViewHost & { user: unknown },
    _model: unknown,
    params: Record<string, unknown> = {},
    block?: (form: FormBuilder) => unknown,
  ) {
    return this.formWith(
      {
        model: this.user,
        url: (this.userProfilePath as () => string)(),
        method: "patch",
        data: { controller: "form" },
        ...params,
      },
      block,
    );
  },

  profileFormSubmitButton(this: ViewHost): Promise<SafeBuffer> {
    return this.tag().button(
      { class: "btn btn--reversed center txt-large", type: "submit" },
      async () =>
        (await this.viteImageTag("images/check.svg", { aria: { hidden: "true" }, size: 20 })).plus(
          this.tag().span("Save changes", { class: "for-screen-reader" }),
        ),
    );
  },

  webShareSessionButton(
    this: ViewHost,
    url: string,
    title: string,
    text: string,
    block?: () => unknown,
  ): SafeBuffer {
    return this.tag().button(
      {
        class: "btn",
        hidden: true,
        data: {
          controller: "web-share",
          action: "web-share#share",
          webShareUrlValue: url,
          webShareTextValue: text,
          webShareTitleValue: title,
        },
      },
      block,
    );
  },
};
