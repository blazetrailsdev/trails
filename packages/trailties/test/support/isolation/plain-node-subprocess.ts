import { Subprocess } from "@blazetrails/activesupport/testing/isolation";
import type { Test } from "@blazetrails/activesupport/testing/assertions";
import { unpack1 } from "@blazetrails/ruby-compat/array";
import { File } from "@blazetrails/ruby-compat/file";
import { IO } from "@blazetrails/ruby-compat/io";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { TestFileProcess } from "./test-file-process.js";

export const RUNNER = [
  process.execPath,
  "--max-semi-space-size=64",
  "--import",
  new URL("child/hooks.mjs", import.meta.url).href,
  File.join(import.meta.dirname, "child/runner.mjs"),
];

Subprocess.runInIsolation = async function (this: Test) {
  const tmpfile = Tempfile.new("isolation");
  try {
    const klass = this.constructor as { name: string; desc?: string };
    const className = Object.hasOwn(klass, "desc") ? klass.name : rbModName(klass)!;
    const childEnv = { ISOLATION_TEST: className, ISOLATION_OUTPUT: tmpfile.path() };

    const description = this.name.slice("test_".length).split("_");
    const testName = [className, ...description]
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[\\s_>]+");

    const [file] = rbObjMethod(this, this.name).sourceLocation()!;

    const testOpts = `-t=(?:^|\\s)${testName}$`;

    let status: typeof Process.lastStatus | undefined = await TestFileProcess.for(
      file,
      className,
    )?.fork(childEnv, testOpts);
    if (status == null) {
      await IO.popen([childEnv, ...RUNNER, file, testOpts], (child) => child.readAsync());
      status = Process.lastStatus;
    }

    return [status ?? null, unpack1(await File.readAsync(tmpfile.path()!), "m")];
  } finally {
    tmpfile.close();
  }
};
