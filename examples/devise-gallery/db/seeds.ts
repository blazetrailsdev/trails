import { Trails } from "@blazetrails/trailties";
import { SeededAdmin } from "../app/models/seeded-admin.ts";
import { SeededTeammate } from "../app/models/seeded-teammate.ts";

if (!Trails.env.isProduction()) {
  await SeededTeammate.restore();
  await SeededAdmin.restore();
}
