import { Trails } from "@blazetrails/trailties";

export default {
  test: {
    service: "Disk",
    root: String(Trails.root()!.join("tmp/storage")),
  },
  local: {
    service: "Disk",
    root: String(Trails.root()!.join("storage", "files")),
  },
};
