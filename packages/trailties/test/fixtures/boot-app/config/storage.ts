import { Trails } from "@blazetrails/trailties";

export default {
  local: {
    service: "Disk",
    root: Trails.root()!.join("storage").toString(),
  },
  test: {
    service: "Disk",
    root: Trails.root()!.join("tmp/storage").toString(),
  },
};
