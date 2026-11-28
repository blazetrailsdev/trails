import { Process, env } from "@blazetrails/ruby-compat";
import { Node } from "../../dist/handler/node.js";

const app = async () => [200, { "content-type": "text/plain" }, [String(Process.pid)]];
await Node.run(app, { Port: Number(env.PORT), Host: "127.0.0.1" });
