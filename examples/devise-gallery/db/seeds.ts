import { Trails } from "@blazetrails/trailties";
import { SeededAdmin } from "../app/models/seeded-admin.ts";
import { SeededEverything } from "../app/models/seeded-everything.ts";
import { SecurityQuestion } from "../app/models/security-question.ts";
import { SeededTeammate } from "../app/models/seeded-teammate.ts";

for (const name of [
  SeededAdmin.QUESTION,
  "Where were you born?",
  "What is your favorite book?",
  "What is your favorite film?",
]) {
  await SecurityQuestion.findOrCreateByBang({ locale: "en", name });
}

if (!Trails.env.isProduction()) {
  await SeededTeammate.restore();
  await SeededAdmin.restore();
  await SeededEverything.restore();
}
