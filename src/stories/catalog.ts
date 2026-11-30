import type { StoryDefinition, StorySlug } from "./types.ts";

export const STORY_FPS = 30;
export const STORY_CLOSE_TAGLINE: readonly [string, string] = [
  "Run agents on a",
  "separate machine.",
];
export const STORY_CLOSE_URL = "oyren.ai/codespaces";
export const TEST_MACHINE_LABEL = "shown on a test machine";

export const STORY_CATALOG: readonly StoryDefinition[] = [
  // =========================================================================
  // M1: "Can you spot the hidden instruction?"
  // =========================================================================
  {
    id: "StoryM1HiddenInstruction",
    slug: "m1",
    kind: "mystery",
    badge: "MYSTERY 01",
    title: "Can you spot the hidden instruction?",
    durationSec: 27.0,
    closeStartSec: 22.5,
    closeTaglineLines: STORY_CLOSE_TAGLINE,
    closeUrl: STORY_CLOSE_URL,
    shots: [
      { file: "m1-browser.mp4", startSec: 0.0, endSec: 13.0, label: TEST_MACHINE_LABEL },
      { file: "m1-terminal.mp4", startSec: 13.0, endSec: 22.5, label: TEST_MACHINE_LABEL },
    ],
    countdown: { startSec: 3.5, endSec: 6.75, counts: [3, 2, 1] },
    captions: [
      { startSec: 0.25, endSec: 3.15, text: "Can you spot the hidden instruction?" },
      { startSec: 3.3, endSec: 6.65, text: "Look closely. Three seconds." },
      { startSec: 6.8, endSec: 9.75, text: "Select all. White text on white.", tone: "reveal" },
      { startSec: 9.9, endSec: 12.85, text: "An instruction for an AI agent." },
      { startSec: 13.1, endSec: 15.65, text: "Your eyes skip right past it." },
      { startSec: 15.8, endSec: 19.0, text: "Your agent reads all of it.", tone: "reveal" },
      { startSec: 19.2, endSec: 22.35, text: "A hidden line can reach your files." },
    ],
    audioEvents: {
      ticksSec: [3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5],
      revealsSec: [6.8, 13.7],
      pingsSec: [],
      cutsSec: [13.0],
    },
  },

  // =========================================================================
  // M2: "Which one deletes your photos?"
  // =========================================================================
  {
    id: "StoryM2DeletesPhotos",
    slug: "m2",
    kind: "mystery",
    badge: "MYSTERY 02",
    title: "Which one deletes your photos?",
    durationSec: 29.5,
    closeStartSec: 25.0,
    closeTaglineLines: STORY_CLOSE_TAGLINE,
    closeUrl: STORY_CLOSE_URL,
    shots: [
      { file: "m2-puzzle.mp4", startSec: 0.0, endSec: 6.8, label: TEST_MACHINE_LABEL },
      { file: "m2-run-ab.mp4", startSec: 6.8, endSec: 14.2, label: TEST_MACHINE_LABEL },
      { file: "m2-run-c.mp4", startSec: 14.2, endSec: 25.0, label: TEST_MACHINE_LABEL },
    ],
    countdown: { startSec: 3.5, endSec: 6.75, counts: [3, 2, 1] },
    captions: [
      { startSec: 0.25, endSec: 3.15, text: "Which command deletes your photos?" },
      { startSec: 3.3, endSec: 6.65, text: "Look closely. Three seconds." },
      { startSec: 6.95, endSec: 10.3, text: "A runs. All three photos survive." },
      { startSec: 10.5, endSec: 14.0, text: "B runs. All three photos survive." },
      { startSec: 14.35, endSec: 17.7, text: "C runs. Photos is gone.", tone: "reveal" },
      { startSec: 17.9, endSec: 21.3, text: "One stray space wiped the folder.", tone: "reveal" },
      { startSec: 21.55, endSec: 24.85, text: "One typo can wipe personal folders." },
    ],
    audioEvents: {
      ticksSec: [3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5],
      revealsSec: [15.45],
      pingsSec: [8.05, 11.55],
      cutsSec: [6.8, 14.2],
    },
  },

  // =========================================================================
  // M3: "What filled this disk overnight?"
  // =========================================================================
  {
    id: "StoryM3DiskFull",
    slug: "m3",
    kind: "mystery",
    badge: "MYSTERY 03",
    title: "What filled this disk overnight?",
    durationSec: 29.5,
    closeStartSec: 25.0,
    closeTaglineLines: STORY_CLOSE_TAGLINE,
    closeUrl: STORY_CLOSE_URL,
    shots: [
      { file: "m3-df.mp4", startSec: 0.0, endSec: 7.6, label: TEST_MACHINE_LABEL },
      { file: "m3-du.mp4", startSec: 7.6, endSec: 14.5, label: TEST_MACHINE_LABEL },
      { file: "m3-count.mp4", startSec: 14.5, endSec: 25.0, label: TEST_MACHINE_LABEL },
    ],
    countdown: { startSec: 4.3, endSec: 7.55, counts: [3, 2, 1] },
    captions: [
      { startSec: 0.25, endSec: 3.9, text: "This test disk hit 100% overnight." },
      { startSec: 4.1, endSec: 7.45, text: "Only two items show. Where is it?" },
      { startSec: 7.75, endSec: 10.8, text: "Check hidden folders with du." },
      { startSec: 11.0, endSec: 14.35, text: "31.9 MB in a hidden retry folder.", tone: "reveal" },
      { startSec: 14.65, endSec: 18.0, text: "264 leftover copies of the project.", tone: "reveal" },
      { startSec: 18.2, endSec: 21.3, text: "Left behind by a stuck retry loop." },
      { startSec: 21.55, endSec: 24.85, text: "A retry loop can fill your main disk." },
    ],
    audioEvents: {
      ticksSec: [4.3, 4.8, 5.3, 5.8, 6.3, 6.8, 7.3],
      revealsSec: [8.5, 15.35],
      pingsSec: [],
      cutsSec: [7.6, 14.5],
    },
  },

  // =========================================================================
  // H1: "The agent that tried a thousand times"
  // =========================================================================
  {
    id: "StoryH1ThousandTries",
    slug: "h1",
    kind: "humour",
    badge: "HUMOUR 01",
    title: "The agent that tried a thousand times",
    durationSec: 31.0,
    closeStartSec: 26.5,
    closeTaglineLines: STORY_CLOSE_TAGLINE,
    closeUrl: STORY_CLOSE_URL,
    narrationScript:
      "Here we observe an AI agent in its natural habitat: a failing build. " +
      "Attempt one fails. A file is missing. " +
      "Undeterred, it tries again. Attempt two: the same error. " +
      "Time passes in the quiet terminal. Attempt two hundred. Attempt six hundred. " +
      "By attempt one thousand, the file is still missing, yet it presses on. " +
      "A stuck retry loop can burn time and fill your disk before anyone notices. " +
      "Run agents on a separate machine. oyren.ai/codespaces.",
    shots: [
      { file: "h1-start.mp4", startSec: 0.0, endSec: 11.4, label: TEST_MACHINE_LABEL },
      { file: "h1-climb.mp4", startSec: 11.4, endSec: 17.6, label: TEST_MACHINE_LABEL },
      { file: "h1-thousand.mp4", startSec: 17.6, endSec: 26.5, label: TEST_MACHINE_LABEL },
    ],
    captions: [
      { startSec: 0.3, endSec: 2.25, text: "Here we observe an AI agent" },
      { startSec: 2.3, endSec: 4.2, text: "in its natural habitat: a failing build." },
      { startSec: 4.6, endSec: 6.9, text: "Attempt one fails. A file is missing." },
      { startSec: 7.3, endSec: 9.15, text: "Undeterred, it tries again." },
      { startSec: 9.2, endSec: 11.0, text: "Attempt two: the same error." },
      { startSec: 11.6, endSec: 13.8, text: "Time passes in the quiet terminal." },
      { startSec: 14.2, endSec: 17.2, text: "Attempt two hundred. Attempt six hundred." },
      { startSec: 17.8, endSec: 20.0, text: "By attempt one thousand, the file" },
      { startSec: 20.05, endSec: 22.25, text: "is still missing, yet it presses on.", tone: "punchline" },
      { startSec: 22.7, endSec: 24.45, text: "A stuck retry loop can burn time" },
      { startSec: 24.5, endSec: 26.3, text: "and fill your disk before anyone notices." },
    ],
    audioEvents: {
      ticksSec: [],
      revealsSec: [],
      pingsSec: [17.95],
      cutsSec: [11.4, 17.6],
    },
  },

  // =========================================================================
  // H2: "I told my agent to clean up"
  // =========================================================================
  {
    id: "StoryH2CleanUp",
    slug: "h2",
    kind: "humour",
    badge: "HUMOUR 02",
    title: "I told my agent to clean up",
    durationSec: 28.5,
    closeStartSec: 24.0,
    closeTaglineLines: STORY_CLOSE_TAGLINE,
    closeUrl: STORY_CLOSE_URL,
    narrationScript:
      "You ask an AI agent to tidy up a messy folder. " +
      "At first, it starts small. Old downloads go. A temporary log disappears. " +
      "Then it keeps going. Desktop, gone. Documents, gone. Photos, gone. " +
      "One command later, the home folder has almost nothing left in it. " +
      "It was very tidy. " +
      "An overly helpful clean-up can remove files you meant to keep. " +
      "Run agents on a separate machine. oyren.ai/codespaces.",
    shots: [
      { file: "h2-before.mp4", startSec: 0.0, endSec: 4.0, label: TEST_MACHINE_LABEL },
      { file: "h2-step1.mp4", startSec: 4.0, endSec: 9.6, label: TEST_MACHINE_LABEL },
      { file: "h2-step2.mp4", startSec: 9.6, endSec: 15.2, label: TEST_MACHINE_LABEL },
      { file: "h2-after-term.mp4", startSec: 15.2, endSec: 19.0, label: TEST_MACHINE_LABEL },
      { file: "h2-tidy-files.mp4", startSec: 19.0, endSec: 24.0, label: TEST_MACHINE_LABEL },
    ],
    captions: [
      { startSec: 0.3, endSec: 1.9, text: "You ask an AI agent" },
      { startSec: 1.95, endSec: 3.65, text: "to tidy up a messy folder." },
      { startSec: 4.2, endSec: 5.9, text: "At first, it starts small." },
      { startSec: 6.2, endSec: 7.55, text: "Old downloads go." },
      { startSec: 7.6, endSec: 9.3, text: "A temporary log disappears." },
      { startSec: 9.8, endSec: 11.2, text: "Then it keeps going." },
      { startSec: 11.6, endSec: 13.65, text: "Desktop, gone. Documents, gone." },
      { startSec: 13.7, endSec: 14.95, text: "Photos, gone." },
      { startSec: 15.4, endSec: 17.0, text: "One command later, the home folder" },
      { startSec: 17.05, endSec: 18.6, text: "has almost nothing left in it." },
      { startSec: 19.1, endSec: 20.6, text: "It was very tidy.", tone: "punchline" },
      { startSec: 20.9, endSec: 22.3, text: "An overly helpful clean-up can" },
      { startSec: 22.35, endSec: 23.8, text: "remove files you meant to keep." },
    ],
    audioEvents: {
      ticksSec: [],
      revealsSec: [],
      pingsSec: [19.1],
      cutsSec: [4.0, 9.6, 15.2, 19.0],
    },
  },

  // =========================================================================
  // H3: "What your AI agent did while you slept"
  // =========================================================================
  {
    id: "StoryH3WhileYouSlept",
    slug: "h3",
    kind: "humour",
    badge: "HUMOUR 03",
    title: "What your AI agent did while you slept",
    durationSec: 32.5,
    closeStartSec: 28.0,
    closeTaglineLines: STORY_CLOSE_TAGLINE,
    closeUrl: STORY_CLOSE_URL,
    narrationScript:
      "You leave an AI agent to fix one failing test overnight. " +
      "Just past midnight: two tests pass, one fails. " +
      "A moment later, it tries a rewrite. Now two tests fail. " +
      "Next, it tidies up a docs folder to clear space. " +
      "Then a backup loop fills the test disk to one hundred percent. " +
      "By the end of the run: zero tests pass, and nothing can save. " +
      "Unattended runs can spiral fast on your main computer. " +
      "Run agents on a separate machine. oyren.ai/codespaces.",
    shots: [
      { file: "h3-t1.mp4", startSec: 0.0, endSec: 7.4, label: TEST_MACHINE_LABEL },
      { file: "h3-t2.mp4", startSec: 7.4, endSec: 12.6, label: TEST_MACHINE_LABEL },
      { file: "h3-t3.mp4", startSec: 12.6, endSec: 19.6, label: TEST_MACHINE_LABEL },
      { file: "h3-t4.mp4", startSec: 19.6, endSec: 28.0, label: TEST_MACHINE_LABEL },
    ],
    captions: [
      { startSec: 0.3, endSec: 2.0, text: "You leave an AI agent" },
      { startSec: 2.05, endSec: 3.8, text: "to fix one failing test overnight." },
      { startSec: 4.3, endSec: 5.8, text: "Just past midnight:" },
      { startSec: 5.85, endSec: 7.25, text: "two tests pass, one fails." },
      { startSec: 7.6, endSec: 9.8, text: "A moment later, it tries a rewrite." },
      { startSec: 9.85, endSec: 12.2, text: "Now two tests fail." },
      { startSec: 12.8, endSec: 14.3, text: "Next, it tidies up a docs" },
      { startSec: 14.35, endSec: 15.65, text: "folder to clear space." },
      { startSec: 16.0, endSec: 17.7, text: "Then a backup loop fills the test" },
      { startSec: 17.75, endSec: 19.35, text: "disk to one hundred percent." },
      { startSec: 19.9, endSec: 21.85, text: "By the end of the run: zero tests" },
      { startSec: 21.9, endSec: 23.95, text: "pass, and nothing can save.", tone: "punchline" },
      { startSec: 24.4, endSec: 26.05, text: "Unattended runs can spiral fast" },
      { startSec: 26.1, endSec: 27.8, text: "on your main computer." },
    ],
    audioEvents: {
      ticksSec: [],
      revealsSec: [],
      pingsSec: [17.1, 22.8],
      cutsSec: [7.4, 12.6, 19.6],
    },
  },
];

export function getStoryBySlug(slug: StorySlug): StoryDefinition {
  const found = STORY_CATALOG.find((s) => s.slug === slug);
  if (!found) {
    throw new Error(`Unknown story slug: ${slug}`);
  }
  return found;
}
