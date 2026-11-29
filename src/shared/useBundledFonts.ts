import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import { theme } from "../theme.ts";
import { createRenderGate } from "./renderGate.ts";

const fontLoadCache = new Map<string, Promise<FontFace[][]>>();

/**
 * Load a set of CSS font specs (e.g. `["500 24px", "700 28px", "900 66px"]`) for `theme.fontFamily`
 * once per process, returning a cached promise.
 */
export function ensureBundledFontsLoaded(
  weightSizeSpecs: readonly string[],
  family: string = theme.fontFamily,
): Promise<FontFace[][]> {
  const key = family + "|" + weightSizeSpecs.join(",");
  let cached = fontLoadCache.get(key);
  if (!cached) {
    const quotedFamily = JSON.stringify(family);
    cached = Promise.all(weightSizeSpecs.map((spec) => document.fonts.load(`${spec} ${quotedFamily}`)));
    fontLoadCache.set(key, cached);
  }
  return cached;
}

/**
 * Remotion-safe font loader hook backed by `createRenderGate`. Acquires a `delayRender` handle
 * until every requested weight/size of the bundled font resolves and cleanly releases the handle on
 * unmount or React effect replay.
 */
export function useBundledFonts(
  weightSizeSpecs: readonly string[],
  label: string,
  family: string = theme.fontFamily,
): boolean {
  const [ready, setReady] = useState(false);
  const [gate] = useState(() =>
    createRenderGate(() => delayRender(label), continueRender, cancelRender),
  );
  const specKey = weightSizeSpecs.join(",");

  useEffect(() => {
    let active = true;
    gate.start();
    ensureBundledFontsLoaded(specKey.split(",").filter(Boolean), family)
      .then((sets) => {
        if (!active) return;
        if (!sets.every((s) => s.length > 0)) {
          throw new Error(`Bundled font failed to load (${label})`);
        }
        setReady(true);
        gate.release();
      })
      .catch((error) => {
        if (active) gate.fail(error);
      });
    return () => {
      active = false;
      gate.release();
    };
  }, [family, gate, label, specKey]);

  return ready;
}
