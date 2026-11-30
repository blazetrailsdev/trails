import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../../lib/trails-ext/view-host.ts";

export const FilterHelper = {
  userFilterMenuTag(this: ViewHost, block?: () => unknown): SafeBuffer {
    return this.tag().menu(
      {
        class: "flex flex-column gap margin-none pad overflow-y constrain-height",
        data: {
          controller: "filter",
          filterActiveClass: "filter--active",
          filterSelectedClass: "selected",
        },
      },
      block,
    );
  },

  userFilterSearchTag(this: ViewHost): SafeBuffer {
    return this.tag().input({
      type: "search",
      id: "search",
      autocorrect: "off",
      autocomplete: "off",
      "data-1p-ignore": "true",
      class: "input input--transparent full-width",
      placeholder: "Filter…",
      data: { action: "input->filter#filter" },
    });
  },
};
