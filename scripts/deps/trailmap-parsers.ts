import { getFs } from "@blazetrails/ruby-compat/fs-adapter";

import { ROOT } from "./workspace.js";

export const COPY = "packages/parity/lib/sync-stats/trailmap";

/** `source.json` of {@link COPY}: the trailmap commit its files are copied from. */
export interface ParserSource {
  repository: string;
  directory: string;
  commit: string;
  sha256: Record<string, string>;
}

export interface ParserDrift extends Pick<ParserSource, "repository" | "commit"> {
  /** The files trailmap's `main` no longer holds as copied, or why it could not be read. */
  moved: string[] | Error;
}

/** A file's text on trailmap's `main`, `null` when it is gone. */
type ReadMain = (url: string) => Promise<string | null>;

const readMain: ReadMain = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
};

export async function parserDrift(read: ReadMain = readMain): Promise<ParserDrift> {
  const text = (file: string) => getFs().readFile(`${ROOT}/${COPY}/${file}`, "utf-8");
  const source = JSON.parse(await text("source.json")) as ParserSource;
  const { repository, directory, commit, sha256 } = source;
  const main = `https://raw.githubusercontent.com/${repository}/main/${directory}`;
  const files = Object.keys(sha256);
  try {
    const same = await Promise.all(
      files.map(async (file) => (await read(`${main}/${file}`)) === (await text(file))),
    );
    return { repository, commit, moved: files.filter((_, i) => !same[i]) };
  } catch (error) {
    return { repository, commit, moved: error instanceof Error ? error : new Error(String(error)) };
  }
}
