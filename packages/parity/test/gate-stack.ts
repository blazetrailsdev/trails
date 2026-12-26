import { parse } from "yaml";

export interface Task {
  id: string;
  after: string[];
  command: string;
}

export interface Step {
  name: string;
  run: string;
}

const SPEC_LINE = /^([\w.-]+)(?:\s+after\s+([\w.,-]+))?:\s+(.+)$/;

/** `scripts/ci/bg-gates.mjs`'s spec format: one `ID [after DEP,DEP]: COMMAND` per line. */
export function parseSpec(text: string): Task[] {
  const tasks: Task[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const match = SPEC_LINE.exec(line);
    if (!match) throw new Error(`gate-stack: unparseable spec line: ${line}`);
    tasks.push({ id: match[1], after: match[2] ? match[2].split(",") : [], command: match[3] });
  }
  return tasks;
}

interface Workflow {
  jobs: Record<string, { steps: { name?: string; run?: string }[] } | undefined>;
}

/** Every step of `job` that has a `run:`, in order. An unnamed step is named by its command. */
export function workflowSteps(workflow: string, job: string): Step[] {
  const steps = (parse(workflow) as Workflow).jobs[job]?.steps;
  if (!steps) throw new Error(`gate-stack: no job ${job} in the workflow`);
  return steps.flatMap(({ name, run }) =>
    run === undefined ? [] : [{ name: name ?? run.trimEnd(), run: run.trimEnd() }],
  );
}
