let opener: ((path: string) => void) | null = null;

export function onOpen(fn: (path: string) => void): void {
  opener = fn;
}

export default async function open(target: string): Promise<{ exitCode: number }> {
  const { protocol, pathname } = new URL(target, "file:///");
  if (protocol !== "file:" || opener === null)
    throw new Error("a playground tab opens files of the app only");
  opener(decodeURIComponent(pathname));
  return { exitCode: 0 };
}

export const openApp = open;
