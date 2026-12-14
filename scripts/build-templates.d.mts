export const STEPS: string[][];

export function runScript(
  script: string,
  sh: (command: string) => Promise<number>,
  views: (argv: string[]) => Promise<number>,
): Promise<number>;

export interface StepWorker {
  run(step: string[]): Promise<number>;
  stop(): void;
}

export function startWorker(file?: string): StepWorker;

export function runSteps(
  steps: string[][],
  workers: Pick<StepWorker, "run">[],
  log?: (line: string) => void,
): Promise<string[]>;
