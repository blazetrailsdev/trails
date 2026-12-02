/**
 * Workspace packages that are tooling rather than ports. A gate that walks
 * `packages/*` measures the ports, not the tool doing the measuring, whose
 * sources and tests quote the very constructs the gates count.
 */
export const TOOLING_PACKAGES: ReadonlySet<string> = new Set(["parity"]);
