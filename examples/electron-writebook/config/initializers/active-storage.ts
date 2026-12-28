import { Duration, onLoad } from "@blazetrails/activesupport";
import { DiskController } from "@blazetrails/activestorage";

onLoad("active_storage_blob", () => {
  DiskController.afterAction(
    function (this: DiskController) {
      this.expiresIn(Duration.years(1), { public: false });
    },
    { only: "show" },
  );
});
