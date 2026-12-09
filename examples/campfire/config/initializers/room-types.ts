import { Trails } from "@blazetrails/trailties";

/** @noRailsEquivalent PERMANENT */
Trails.application.config.toPrepare(async () => {
  if (Trails.application.config.eagerLoad) return;
  await Trails.application.autoloaders.main.eagerLoadDir(
    Trails.root()!.join("app", "models", "rooms").toString(),
  );
});
