import { env } from "@blazetrails/ruby-compat";
import { Node } from "@blazetrails/rackup/dist/handler/node.js";

const app = async () => [200, { "content-type": "text/plain" }, ["OK"]];
await Node.run(app, { Port: Number(env.PORT), Host: "127.0.0.1" });
