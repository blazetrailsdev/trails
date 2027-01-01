import { onLoad } from "@blazetrails/activesupport";
import { DiskController, type Previewer, VideoPreviewer } from "@blazetrails/activestorage";
import { Trails } from "@blazetrails/trailties";
import { TimeLimitedVideoPreviewer } from "../../lib/trails-ext/time-limited-video-previewer.ts";

onLoad("active_storage_blob", () => {
  DiskController.afterAction(
    (c) => {
      c.response.setHeader("Cache-Control", "max-age=3600, public");
    },
    { only: "show" },
  );
});

Trails.application.configure(function () {
  this.config.activeStorage.videoPreviewArguments =
    "-vf 'select=eq(n\\,0)+eq(key\\,1)+gt(scene\\,0.015)+gte(t\\,5),loop=loop=-1:size=2,trim=start_frame=1'" +
    " -frames:v 1 -f image2";
  this.config.activeStorage.previewers = (
    this.config.activeStorage.previewers as (typeof Previewer)[]
  ).map((previewer) => (previewer === VideoPreviewer ? TimeLimitedVideoPreviewer : previewer));
});
