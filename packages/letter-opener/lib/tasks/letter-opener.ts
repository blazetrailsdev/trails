import { DSL, main } from "@blazetrails/rake";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { block } from "@blazetrails/ruby-compat/hash";

DSL.namespace("tmp", () => {
  DSL.task(
    "letter-opener",
    block(async () => {
      await main.rmRf(await Dir.globAsync("tmp/letter_opener/[^.]*"), { verbose: false });
    }),
  );

  DSL.task({ clear: "letter-opener" });
});
