import { execFile } from "node:child_process";

process.on("message", ({ id, args, options }) => {
  try {
    execFile("node", args, options, (error, stdout, stderr) => {
      process.send({ id, ok: error === null, stdout, stderr });
    });
  } catch (error) {
    process.send({ id, ok: false, stdout: "", stderr: String(error) });
  }
});
