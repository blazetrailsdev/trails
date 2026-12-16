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

export const IO: Record<string, { inputs: string[]; outputs: string[] }>;

export function stepHash(
  step: string[],
  packages?: string,
  memo?: Map<string, Promise<string>>,
): Promise<string | null>;

export function runCached(
  step: string[],
  run: (step: string[]) => Promise<number>,
  options?: {
    packages?: string;
    stamps?: string;
    log?: (line: string) => void;
    memo?: Map<string, Promise<string>>;
  },
): Promise<number>;
