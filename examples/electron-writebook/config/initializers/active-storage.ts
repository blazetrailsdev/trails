import { Duration, onLoad } from "@blazetrails/activesupport";
import { DiskController } from "@blazetrails/activestorage";

// Disk URLs are stable (see the public flag in config/storage.ts), so browsers can
// keep what they've fetched. Only browsers, though: each request is authorized
// against the book the file belongs to, and a shared cache would keep serving a
// book's images to everyone after it was unpublished.
onLoad("active_storage_blob", () => {
  DiskController.afterAction(
    function (this: DiskController) {
      this.expiresIn(Duration.years(1), { public: false });
    },
    { only: "show" },
  );
});
