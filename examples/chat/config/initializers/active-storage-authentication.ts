import { include } from "@blazetrails/activesupport";
import { DirectUploadsController, DiskController } from "@blazetrails/activestorage";
import { Trails } from "@blazetrails/trailties";
import { ActiveStorageAuthentication } from "../../app/controllers/concerns/active-storage-authentication.ts";

Trails.application.config.toPrepare(() => {
  include(DirectUploadsController, ActiveStorageAuthentication);
  DirectUploadsController.beforeAction(":requireActiveStorageAuthentication");
  include(DiskController, ActiveStorageAuthentication);
  DiskController.beforeAction(":requireActiveStorageAuthentication", { only: "update" });
});
