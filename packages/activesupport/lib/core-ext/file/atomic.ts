import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import type { FsStatResult } from "@blazetrails/ruby-compat/fs-adapter";
import { Tempfile } from "../../tempfile.js";

type AtomicWriteBlock<T> = (tempFile: Tempfile) => T | Promise<T>;

export async function atomicWrite<T>(fileName: string, block: AtomicWriteBlock<T>): Promise<T>;
export async function atomicWrite<T>(
  fileName: string,
  tempDir: string,
  block: AtomicWriteBlock<T>,
): Promise<T>;
export async function atomicWrite<T>(
  fileName: string,
  tempDir: string | undefined | AtomicWriteBlock<T>,
  block?: AtomicWriteBlock<T>,
): Promise<T> {
  if (typeof tempDir === "function") {
    block = tempDir;
    tempDir = undefined;
  }
  tempDir ??= File.dirname(fileName);

  return await Tempfile.openAsync(`.${File.basename(fileName)}`, tempDir, async (tempFile) => {
    tempFile.binmode();
    const returnVal = await block!(tempFile);
    tempFile.close();

    const oldStat = (await File.isExistAsync(fileName))
      ? await File.statAsync(fileName)
      : await probeStatIn(File.dirname(fileName));

    if (oldStat) {
      try {
        await File.chownAsync(oldStat.uid, oldStat.gid, tempFile.path()!);
        await File.chmodAsync(oldStat.mode, tempFile.path()!);
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "EPERM" && code !== "EACCES") throw error;
      }
    }

    await File.renameAsync(tempFile.path()!, fileName);
    return returnVal;
  });
}

export async function probeStatIn(dir: string): Promise<FsStatResult | null> {
  const basename = [
    ".permissions_check",
    Math.floor(Math.random() * 1000000),
    Math.floor(Math.random() * 1000000),
    Math.floor(Math.random() * 1000000),
  ].join(".");

  let fileName: string | null = File.join(dir, basename);
  try {
    await FileUtils.touchAsync(fileName);
    return await File.statAsync(fileName);
  } catch (error) {
    if ((error as { code?: string }).code !== "ENOENT") throw error;
    fileName = null;
    return null;
  } finally {
    if (fileName) await FileUtils.rmFAsync(fileName);
  }
}
