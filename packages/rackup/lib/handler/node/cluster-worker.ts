import { Builder } from "@blazetrails/rack";
import { rbForkPayload } from "@blazetrails/ruby-compat/kernel-fork";
import { Node, type Options } from "../node.js";

const { rackup } = rbForkPayload() as { rackup: Options & { config: string } };
await Node.run(await Builder.parseFile(rackup.config), rackup);
