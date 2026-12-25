import { getFs } from "@blazetrails/ruby-compat/fs-adapter";

import { ROOT } from "./workspace.js";

export const COPY = "packages/parity/lib/sync-stats/trailmap";

export interface ParserDrift {
  repository: string;
  commit: string;
  /** The files trailmap's `main` no longer holds as copied, or why it could not be read. */
  moved: string[] | Error;
}

type ReadMain = (url: string) => Promise<string | null>;

const readMain: ReadMain = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
};

export async function parserDrift(read: ReadMain = readMain): Promise<ParserDrift> {
  const text = (file: string) => getFs().readFile(`${ROOT}/${COPY}/${file}`, "utf-8");
  const { repository, directory, commit, sha256 } = JSON.parse(await text("source.json"));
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
