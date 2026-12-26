import { Trails } from "@blazetrails/trailties";
import { SeededTeammate } from "../app/models/seeded-teammate.ts";

if (!Trails.env.isProduction()) await SeededTeammate.restore();
