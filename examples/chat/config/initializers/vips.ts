import { ActiveStorage } from "@blazetrails/activestorage";
import { Trails } from "@blazetrails/trailties";

await ActiveStorage.loadPath["active_storage/vips"]();
if (ActiveStorage.VIPS_AVAILABLE) {
  const { vips: Vips } = await import("@blazetrails/image-processing/vips");
  Vips.blockUntrusted(true);
  Vips.operationBlock("VipsForeignLoadOpenslide", true); // prevent sqlite segfault in forked parallel workers
}
const activeStorage = Trails.application.config.activeStorage;
activeStorage.variableContentTypes = (activeStorage.variableContentTypes ?? []).filter(
  (type) => !["image/bmp", "image/vnd.microsoft.icon", "image/vnd.adobe.photoshop"].includes(type),
);
