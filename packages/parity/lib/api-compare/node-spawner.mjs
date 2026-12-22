import { execFile } from "node:child_process";

process.on("message", ({ id, args, options }) => {
  execFile("node", args, options, (error, stdout, stderr) => {
    process.send({ id, ok: error === null, stdout, stderr });
  });
});
