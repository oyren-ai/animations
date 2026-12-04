# Wire arena marks

The painter reads local SVG path data from `marks.json` and clips each avatar to a round face on Canvas.

- **Coding agents** — The atlas keys `qwen`, `codex`, and `claude` come from the Oyren `marketing-strategy` repository at commit `7ec346f1e5bc51ea0ce3445ac312b06e4470ba04`, under `pitch/public/agents/{qwen,codex,claude-code}.svg` respectively. The originals are LobeHub icons (MIT). The Qwen and Codex gradients use a single purple and periwinkle color respectively on the small moving badges. [Upstream license](https://github.com/lobehub/lobe-icons/blob/master/LICENSE) · [Bundled notice](licenses/LobeHub-LICENSE.txt)
- **Languages** — Python, Rust, and TypeScript use the monochrome paths from Simple Icons 15.0.0, distributed by jsDelivr. The painter supplies their colors. [Pinned SVGs](https://cdn.jsdelivr.net/npm/simple-icons@15.0.0/icons/) · [CC0 1.0 dedication](https://cdn.jsdelivr.net/npm/simple-icons@15.0.0/LICENSE.md)
- **Flags** — Japan, France, and Brazil use `jp.svg`, `fr.svg`, and `br.svg` from HatScripts circle-flags 1.0.2, distributed by jsDelivr. The canvas clip supplies the SVG roundel mask. [Pinned SVGs](https://cdn.jsdelivr.net/npm/circle-flags@1.0.2/flags/) · [Upstream MIT notice for 1.0.2](https://cdn.jsdelivr.net/npm/circle-flags@1.0.2/LICENSE.md) · [Bundled notice](licenses/circle-flags-LICENSE.md)
