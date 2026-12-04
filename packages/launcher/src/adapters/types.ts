export interface DoctorStatus {
  name: string;
  installed: boolean;
  version: string;
  authenticated: boolean | 'unknown' | 'n/a';
  sandboxed: boolean;
  notes: string;
}

export interface ParsedUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
}

export interface HarnessInvocation {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export interface HarnessAdapter {
  readonly name: string;
  readonly sandboxed: boolean;
  checkDoctor(): Promise<DoctorStatus>;
  buildInvocation(opts: {
    prompt: string;
    model: string;
    workDir: string;
    missionFile: string;
  }): HarnessInvocation;
  parseOutput(stdout: string, stderr: string): ParsedUsage;
}
