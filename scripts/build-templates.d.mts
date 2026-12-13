export const STEPS: string[][];

export function runScript(
  script: string,
  sh: (command: string) => Promise<number>,
  views: (argv: string[]) => Promise<number>,
): Promise<number>;

export function runSteps(
  steps: string[][],
  workers: { run(step: string[]): Promise<number> }[],
  log?: (line: string) => void,
): Promise<string[]>;
