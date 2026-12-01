import type ts from "typescript-5";

export interface TscDiagnosticPosition {
  line: number;
  character: number;
}

export interface TscDiagnostic {
  fileName?: string;
  pos: number;
  end: number;
  startPosition?: TscDiagnosticPosition;
  endPosition?: TscDiagnosticPosition;
  sourceLines?: { line: number; text: string }[];
  code: number;
  category: number;
  text: string;
  messageChain?: TscDiagnostic[];
  relatedInformation?: TscDiagnostic[];
}

export enum ExitStatus {
  Success = 0,
  DiagnosticsPresent_OutputsSkipped = 1,
  DiagnosticsPresent_OutputsGenerated = 2,
  InvalidProject_OutputsSkipped = 3,
  ProjectReferenceCycle_OutputsSkipped = 4,
}

export function fromTs5Diagnostic(d: ts.Diagnostic): TscDiagnostic {
  const chain = typeof d.messageText === "string" ? undefined : d.messageText;
  const out: TscDiagnostic = {
    pos: d.start ?? 0,
    end: (d.start ?? 0) + (d.length ?? 0),
    code: d.code,
    category: d.category,
    text: chain ? chain.messageText : (d.messageText as string),
    messageChain: chain?.next?.map(fromTs5MessageChain),
    relatedInformation: d.relatedInformation?.map((ri) => fromTs5Diagnostic(ri)),
  };
  if (!d.file || d.start == null) return out;
  const start = d.file.getLineAndCharacterOfPosition(d.start);
  const end = d.file.getLineAndCharacterOfPosition(out.end);
  const lineStarts = d.file.getLineStarts();
  const sourceLines = [];
  for (let line = start.line; line <= end.line; line++) {
    sourceLines.push({ line, text: d.file.text.slice(lineStarts[line], lineStarts[line + 1]) });
  }
  return { ...out, fileName: d.file.fileName, startPosition: start, endPosition: end, sourceLines };
}

function fromTs5MessageChain(chain: ts.DiagnosticMessageChain): TscDiagnostic {
  return {
    pos: 0,
    end: 0,
    code: chain.code,
    category: chain.category,
    text: chain.messageText,
    messageChain: chain.next?.map(fromTs5MessageChain),
  };
}
