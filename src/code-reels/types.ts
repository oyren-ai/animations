export type CodeReelSlug =
  | "code-reel-algo-race"
  | "code-reel-math-smash"
  | "code-reel-token-bucket";

export interface CodeLine {
  readonly tokens: ReadonlyArray<{
    readonly text: string;
    readonly color?: string;
  }>;
}

export interface CodeReelSpec {
  readonly id: string;
  readonly slug: CodeReelSlug;
  readonly title: string;
  readonly sourcePath: string;
  readonly questionPrefix: string;
  readonly questionHighlight: string;
  readonly ruleLine: string;
  readonly seed: number;
  readonly totalFrames: number;
  readonly payoffFrame: number;
  readonly holdFrames: number;
}

export interface CodeReelAudioResult {
  readonly wav: Uint8Array;
  readonly peakDb: number;
  readonly rmsDb: number;
}

export interface CodeReelModule<TTrace> {
  readonly spec: CodeReelSpec;
  simulate(): TTrace;
  paint(ctx: CanvasRenderingContext2D, trace: TTrace, frame: number): void;
  synthesizeAudio(trace: TTrace): CodeReelAudioResult;
}
