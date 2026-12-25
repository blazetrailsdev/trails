import { getChildProcessAsync } from "@blazetrails/ruby-compat/child-process-adapter";

import { extractFileReferences, type StoryReference } from "./stale-story-references.js";

async function git(root: string, args: string[], accepted: number[] = [0]): Promise<string> {
  const childProcess = await getChildProcessAsync();
  const [stdout, stderr, status] = await childProcess.capture3!("git", {}, args, "", root);
  if (status.error) throw status.error;
  if (!accepted.includes(status.status ?? -1))
    throw new Error(`git ${args[0]} exited ${status.status}: ${stderr.trim()}`);
  return typeof stdout === "string" ? stdout : new TextDecoder().decode(stdout);
}

interface Run {
  event?: string;
  base?: string;
}

/**
 * The commit whose citations a run does not answer for, or `null` to judge the
 * whole tree. A pull request without a base it can resolve throws.
 */
export async function resolveBase(root: string, { event, base }: Run): Promise<string | null> {
  if (event === undefined) {
    const mergeBase = await git(root, ["merge-base", "origin/main", "HEAD"], [0, 1, 128]);
    return mergeBase.trim() || null;
  }
  if (event !== "pull_request") return null;
  if (!base) throw new Error("this pull request run was given no base commit (STALE_STORY_BASE)");
  const args = ["rev-parse", "--verify", "--quiet", `${base}^{commit}`];
  const sha = (await git(root, args, [0, 1, 128])).trim();
  if (sha === "")
    throw new Error(`this pull request's base ${base} is not in the clone: fetch two commits`);
  return sha;
}

/** The citations of `slugs` in the tree at `base`, as `extract` reads them off a file. */
export async function baseReferences(
  root: string,
  base: string,
  slugs: ReadonlySet<string>,
  extract: typeof extractFileReferences = extractFileReferences,
): Promise<StoryReference[]> {
  if (slugs.size === 0) return [];
  const patterns = [...slugs].flatMap((slug) => ["-e", slug]);
  const args = [
    "grep",
    "-l",
    "-z",
    "-F",
    ...patterns,
    base,
    "--",
    "*.ts",
    "*.mjs",
    "*.md",
    "*.json",
  ];
  const files = (await git(root, args, [0, 1])).split("\0").filter(Boolean);
  const refs: StoryReference[] = [];
  for (const file of files) {
    const source = await git(root, ["show", file]);
    refs.push(...extract(source, file.slice(base.length + 1)));
  }
  return refs.filter((ref) => slugs.has(ref.slug));
}
