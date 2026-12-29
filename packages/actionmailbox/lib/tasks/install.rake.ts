import { DSL } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { Trails } from "@blazetrails/trailties";

DSL.desc("Install Action Mailbox and its dependencies");
DSL.task(
  "action-mailbox:install",
  block(async () => {
    await Trails.Command!.invoke("generate", ["action-mailbox:install"]);
  }),
);
