import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const SearchesHelper = {
  searchResultsTag(this: ViewHost, block?: () => unknown): SafeBuffer {
    return this.tag().div(
      {
        id: "search-results",
        class: "messages searches__results",
        data: {
          controller: "search-results",
          searchResultsTarget: "messages",
          searchResultsMeClass: "message--me",
          searchResultsThreadedClass: "message--threaded",
          searchResultsMentionedClass: "message--mentioned",
          searchResultsFormattedClass: "message--formatted",
        },
      },
      block,
    );
  },
};
