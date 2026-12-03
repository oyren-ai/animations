import type { MemeCaption, MemeImageProps, MemeLabel, MemeVideoProps } from "../src/meme/types.ts";

export function parseTimestampSec(value: string | number): number;
export function parseInlineCaption(raw: string, defaultPos?: "top" | "center" | "bottom"): MemeCaption;
export function parseInlineLabel(raw: string, defaultTheme?: "dark" | "light"): MemeLabel;
export function parseMemeCliArgs(argv: readonly string[]): Record<string, unknown>;
export function buildMemeRenderPlan(
  parsed: Record<string, unknown>,
  cwd?: string,
): {
  srcAbs: string;
  outAbs: string;
  outputKind: "image" | "video";
  imageFormat?: "png" | "jpeg";
  composition: "MemeImage" | "MemeVideo";
  crf: number;
  jpegQuality: number;
  props: MemeImageProps & Partial<MemeVideoProps>;
};
export function buildRemotionArgs(
  remotionCli: string,
  plan: ReturnType<typeof buildMemeRenderPlan>,
  propsJsonPath: string,
): string[];
