import { createRequire } from "node:module";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

let installed = false;
export function registerStudioFont() {
  if (installed) return;
  const require = createRequire(import.meta.url);
  const font =
    require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
  if (!GlobalFonts.registerFromPath(font, "Inter Variable"))
    throw new Error("Failed to load bundled Inter.");

  // Skia 1.0 accepts named or hundred-step CSS weights in the font shorthand.
  // It otherwise parses the CSS weight 770 as a 770-pixel font size. Apply the
  // exact original weight on Inter's variable axis after setting the font size.
  const nativePrototype = Object.getPrototypeOf(
    createCanvas(1, 1).getContext("2d"),
  );
  const nativeFont = Object.getOwnPropertyDescriptor(nativePrototype, "font")!;
  Object.defineProperty(nativePrototype, "font", {
    ...nativeFont,
    set(value: string) {
      const numeric = /^(\d{1,4}) (\d+(?:\.\d+)?px .*)$/.exec(value);
      if (!numeric) {
        nativeFont.set!.call(this, value);
        this.fontVariationSettings = "normal";
        return;
      }
      const weight = Number(numeric[1]);
      nativeFont.set!.call(
        this,
        Math.max(100, Math.min(900, Math.round(weight / 100) * 100)) +
          " " +
          numeric[2],
      );
      this.fontVariationSettings = '"wght" ' + weight;
    },
  });
  installed = true;
}
