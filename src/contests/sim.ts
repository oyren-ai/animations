import { mulberry32 } from "../shared/prng.ts";
import { SWARM_DT, SWARM_FPS, SWARM_HOLD_FRAMES } from "../swarm/sim.ts";
import type {
  ContestArcCriteria,
  ContestDefinition,
  ContestElimination,
  ContestEvent,
  ContestTrace,
} from "./types.ts";

/**
 * Deterministic multi-team symmetric & trait-driven swarm-contest engine built on the
 * existing Oyren swarm primitives (`mulberry32`, 60 fps fixed timestep, spatial grid,
 * trig-free kinematics so Node WAV synthesis and Chromium Canvas replay bit-for-bit).
 */

export const CONTEST_ARENA = { width: 980, height: 974 } as const;
export const CONTEST_FPS = SWARM_FPS;
export const CONTEST_DT = SWARM_DT;
export const CONTEST_HOLD_FRAMES = SWARM_HOLD_FRAMES;

export const FLAG_MINI = 1;
export const FLAG_SHIELD = 2;

const INACTIVE_TEAM = 255;

const traceCache = new Map<string, ContestTrace>();

/** Precomputed exact rounded unit-circle anchors for symmetric 6-team and 8-team perimeter pods. */
function getPodAnchors(teamCount: number, W: number, H: number): { x: number; y: number }[] {
  const cx = W / 2;
  const cy = H / 2;
  const rx = W * 0.358;
  const ry = H * 0.358;
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < teamCount; k++) {
    // Round to 2 decimal places so trigonometric rounding never differs between runtimes.
    const angle = -Math.PI / 2 + (k * 2 * Math.PI) / teamCount;
    const x = Math.round((cx + Math.cos(angle) * rx) * 100) / 100;
    const y = Math.round((cy + Math.sin(angle) * ry) * 100) / 100;
    out.push({ x, y });
  }
  return out;
}

/**
 * Build non-overlapping, Voronoi-separated hex-lattice spawn slots for each team's perimeter pod.
 * Every team starts cleanly clustered on its own side with zero overlap between teams.
 */
function buildTeamPodSlots(definition: ContestDefinition): { x: number; y: number }[][] {
  const { width: W, height: H } = definition.arena;
  const K = definition.teams.length;
  const r = definition.baseRadius;
  const pad = r + 6;
  const anchors = getPodAnchors(K, W, H);

  const dx = 2.12 * r;
  const dy = dx * Math.sqrt(0.75);
  const voronoiMargin = 2.2 * r;

  const byTeam: { x: number; y: number; dist2: number }[][] = Array.from({ length: K }, () => []);

  for (let row = 0; ; row++) {
    const y = pad + row * dy;
    if (y > H - pad) break;
    const xOff = (row % 2) * (dx * 0.5);
    for (let col = 0; ; col++) {
      const x = pad + xOff + col * dx;
      if (x > W - pad) break;

      let bestK = 0;
      let bestD = Infinity;
      let secondD = Infinity;
      for (let k = 0; k < K; k++) {
        const d = Math.sqrt((x - anchors[k].x) ** 2 + (y - anchors[k].y) ** 2);
        if (d < bestD) {
          secondD = bestD;
          bestD = d;
          bestK = k;
        } else if (d < secondD) {
          secondD = d;
        }
      }
      // Strict Voronoi margin keeps every team's opening formation cleanly separated.
      if (secondD - bestD >= voronoiMargin) {
        byTeam[bestK].push({ x, y, dist2: bestD * bestD });
      }
    }
  }

  return byTeam.map((candidates) => {
    candidates.sort((a, b) => a.dist2 - b.dist2 || a.y - b.y || a.x - b.x);
    return candidates.map((p) => ({ x: p.x, y: p.y }));
  });
}

export function simulateContest(
  definition: ContestDefinition,
  options: { record?: boolean; seedOverride?: number; cacheKeySuffix?: string } = {},
): ContestTrace {
  const record = options.record ?? true;
  const seed = options.seedOverride ?? definition.seed;
  const key = `${definition.slug}|${seed}|${record ? "full" : "lite"}|${options.cacheKeySuffix ?? ""}`;
  if (!options.seedOverride && !options.cacheKeySuffix) {
    const cached = traceCache.get(key);
    if (cached) return cached;
  }
  const trace = runContest(definition, seed, record);
  if (!options.seedOverride && !options.cacheKeySuffix) {
    traceCache.set(key, trace);
  }
  return trace;
}

function runContest(definition: ContestDefinition, seed: number, record: boolean): ContestTrace {
  const K = definition.teams.length;
  const M = definition.maxSlots;
  const W = definition.arena.width;
  const H = definition.arena.height;
  const baseR = definition.baseRadius;
  const baseSpeed = definition.baseSpeed;
  const dt = CONTEST_DT;
  const rand = mulberry32(seed);

  const px = new Float64Array(M);
  const py = new Float64Array(M);
  const vx = new Float64Array(M);
  const vy = new Float64Array(M);
  const nvx = new Float64Array(M);
  const nvy = new Float64Array(M);
  const heading = new Float64Array(M);
  const personal = new Float64Array(M);
  const team = new Uint8Array(M).fill(INACTIVE_TEAM);
  const shield = new Uint8Array(M);
  const isMini = new Uint8Array(M);
  const cooldown = new Uint8Array(M);

  const podSlots = buildTeamPodSlots(definition);

  // Shuffle pod-to-team order deterministically so no team is locked to a fixed corner across seeds,
  // while keeping all pod centers geometrically symmetric around the arena center.
  const podOrder = Array.from({ length: K }, (_, k) => k);
  for (let i = K - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = podOrder[i];
    podOrder[i] = podOrder[j];
    podOrder[j] = tmp;
  }

  let nextSlot = 0;
  for (let k = 0; k < K; k++) {
    const tSpec = definition.teams[k];
    const available = podSlots[podOrder[k]];
    if (available.length < tSpec.trait.startCount) {
      throw new Error(
        `${definition.id}: pod ${podOrder[k]} only has ${available.length} slots for ${tSpec.name} (${tSpec.trait.startCount})`,
      );
    }
    const slots = available.slice(0, tSpec.trait.startCount);
    // Shuffle slot assignment inside each pod.
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = slots[i];
      slots[i] = slots[j];
      slots[j] = tmp;
    }
    const jitter = 0.04 * baseR;
    for (let s = 0; s < tSpec.trait.startCount; s++) {
      const idx = nextSlot++;
      if (idx >= M) throw new Error(`${definition.id}: initial sprites exceed maxSlots=${M}`);
      team[idx] = k;
      shield[idx] = tSpec.trait.maxShield;
      isMini[idx] = 0;
      cooldown[idx] = 0;
      const slot = slots[s];
      px[idx] = Math.min(W - baseR, Math.max(baseR, slot.x + (rand() * 2 - 1) * jitter));
      py[idx] = Math.min(H - baseR, Math.max(baseR, slot.y + (rand() * 2 - 1) * jitter));
      personal[idx] = 0.93 + rand() * 0.14;
    }
  }

  // Initial charge velocities aimed cleanly inward toward arena center + slight seeded spread so
  // first clashes erupt within 0.8–1.5 seconds.
  for (let i = 0; i < M; i++) {
    if (team[i] === INACTIVE_TEAM) continue;
    let rx = 0;
    let ry = 0;
    let r2 = 0;
    do {
      rx = rand() * 2 - 1;
      ry = rand() * 2 - 1;
      r2 = rx * rx + ry * ry;
    } while (r2 > 1 || r2 < 1e-6);
    const inv = 1 / Math.sqrt(r2);
    const cx = W / 2 - px[i];
    const cy = H / 2 - py[i];
    const cd = Math.sqrt(cx * cx + cy * cy) || 1;
    let dx = (cx / cd) * 0.92 + rx * inv * 0.24;
    let dy = (cy / cd) * 0.92 + ry * inv * 0.24;
    const dn = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= dn;
    dy /= dn;
    const sp = baseSpeed * definition.teams[team[i]].trait.speedScale * personal[i] * 1.32;
    vx[i] = dx * sp;
    vy[i] = dy * sp;
    heading[i] = Math.atan2(vy[i], vx[i]);
  }

  const radiusOf = (i: number): number => {
    const t = team[i];
    if (t === INACTIVE_TEAM) return baseR;
    return isMini[i] ? baseR * definition.teams[t].trait.miniRadiusScale : baseR;
  };

  const speedOf = (i: number): number => {
    const t = team[i];
    if (t === INACTIVE_TEAM) return baseSpeed;
    const tr = definition.teams[t].trait;
    return baseSpeed * (isMini[i] ? tr.miniSpeedScale : tr.speedScale) * personal[i];
  };

  const counts: number[] = [];
  const events: ContestEvent[] = [];
  const eliminations: ContestElimination[] = [];
  const snapX: Float32Array[] = [];
  const snapY: Float32Array[] = [];
  const snapA: Float32Array[] = [];
  const snapT: Uint8Array[] = [];
  const snapF: Uint8Array[] = [];

  const used = new Uint8Array(M);
  const cellX = new Int32Array(M);
  const cellY = new Int32Array(M);
  const cellStart = new Int32Array(32 * 32 + 2);
  const cellFill = new Int32Array(32 * 32 + 2);
  const items = new Int32Array(M);
  const typeCounts = new Int32Array(K);
  const prevAlive = new Uint8Array(K).fill(1);
  const localAllies = new Uint8Array(M);

  const snapshot = (frame: number) => {
    typeCounts.fill(0);
    for (let i = 0; i < M; i++) {
      if (team[i] !== INACTIVE_TEAM) typeCounts[team[i]]++;
    }
    for (let k = 0; k < K; k++) counts.push(typeCounts[k]);
    if (!record) return;
    const sx = new Float32Array(M);
    const sy = new Float32Array(M);
    const sa = new Float32Array(M);
    const sf = new Uint8Array(M);
    for (let i = 0; i < M; i++) {
      if (team[i] === INACTIVE_TEAM) continue;
      const target = Math.atan2(vy[i], vx[i]);
      let delta = target - heading[i];
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      heading[i] += frame === 0 ? delta : delta * 0.22;
      sx[i] = px[i];
      sy[i] = py[i];
      sa[i] = heading[i];
      sf[i] = (isMini[i] ? FLAG_MINI : 0) | (shield[i] >= 2 ? FLAG_SHIELD : 0);
    }
    snapX.push(sx);
    snapY.push(sy);
    snapA.push(sa);
    snapT.push(team.slice());
    snapF.push(sf);
  };

  const countAliveTeams = () => {
    let alive = 0;
    for (let k = 0; k < K; k++) if (typeCounts[k] > 0) alive++;
    return alive;
  };

  const findFreeSlot = (): number => {
    for (let i = 0; i < M; i++) {
      if (team[i] === INACTIVE_TEAM) return i;
    }
    return -1;
  };

  snapshot(0);
  let winFrame = -1;
  let frame = 0;

  // Physics constants tuned for lively 6-team and 8-team arenas finishing cleanly around 31–36 s.
  const baseSight = 165;
  const packRadius = 92;
  const packRadius2 = packRadius * packRadius;
  const steerRate = 4.8;
  const steer = Math.min(1, steerRate * dt);
  const wallMargin = 68;
  const wallWeight = 1.65;
  const rampStartSec = 25;
  const rampPerSec = 0.042;

  while (frame < definition.maxPlayFrames) {
    frame++;
    const sec = (frame - 1) * dt;
    const aggr = Math.max(0, sec - rampStartSec) * rampPerSec;
    const sight = baseSight * (1 + 2.2 * aggr);
    const sight2 = sight * sight;

    // Spatial grid over active sprites.
    const gw = Math.min(31, Math.max(1, Math.floor(W / sight)));
    const gh = Math.min(31, Math.max(1, Math.floor(H / sight)));
    const cellW = W / gw;
    const cellH = H / gh;
    const cells = gw * gh;
    cellFill.fill(0, 0, cells + 1);
    for (let i = 0; i < M; i++) {
      if (team[i] === INACTIVE_TEAM) continue;
      const cx = Math.min(gw - 1, Math.max(0, Math.floor(px[i] / cellW)));
      const cy = Math.min(gh - 1, Math.max(0, Math.floor(py[i] / cellH)));
      cellX[i] = cx;
      cellY[i] = cy;
      cellFill[cy * gw + cx + 1]++;
    }
    for (let c = 0; c < cells; c++) cellFill[c + 1] += cellFill[c];
    for (let c = 0; c <= cells; c++) cellStart[c] = cellFill[c];
    for (let i = 0; i < M; i++) {
      if (team[i] === INACTIVE_TEAM) continue;
      items[cellFill[cellY[i] * gw + cellX[i]]++] = i;
    }

    localAllies.fill(0);

    // Steering step.
    for (let i = 0; i < M; i++) {
      const ti = team[i];
      if (ti === INACTIVE_TEAM) continue;
      if (cooldown[i] > 0) cooldown[i]--;

      const ri = radiusOf(i);
      const tr = definition.teams[ti].trait;
      const xi = px[i];
      const yi = py[i];
      const sepDist = 2.18 * ri;
      const sepDist2 = sepDist * sepDist;

      let enemyD2 = Infinity;
      let enemyDx = 0;
      let enemyDy = 0;
      let sepX = 0;
      let sepY = 0;
      let flockX = 0;
      let flockY = 0;
      let flockCount = 0;
      let nearbyAllies = 0;
      let nearbyEnemies = 0;

      const cx0 = Math.max(0, cellX[i] - 1);
      const cx1 = Math.min(gw - 1, cellX[i] + 1);
      const cy0 = Math.max(0, cellY[i] - 1);
      const cy1 = Math.min(gh - 1, cellY[i] + 1);
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const c = cy * gw + cx;
          for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
            const j = items[k];
            if (j === i) continue;
            const dx = px[j] - xi;
            const dy = py[j] - yi;
            const d2 = dx * dx + dy * dy;
            if (d2 > sight2) continue;
            const tj = team[j];
            if (tj === ti) {
              if (d2 < packRadius2) nearbyAllies++;
              if (d2 < sepDist2 && d2 > 1e-9) {
                const d = Math.sqrt(d2);
                const push = (sepDist - d) / sepDist;
                sepX -= (dx / d) * push;
                sepY -= (dy / d) * push;
              } else if (tr.flockWeight > 0 && d2 < sight2 * 0.72) {
                flockX += dx;
                flockY += dy;
                flockCount++;
              }
            } else {
              if (d2 < packRadius2) nearbyEnemies++;
              if (d2 < enemyD2) {
                enemyD2 = d2;
                enemyDx = dx;
                enemyDy = dy;
              }
            }
          }
        }
      }
      localAllies[i] = Math.min(255, nearbyAllies);

      // Global fallback scan when no opponent is within local sight: guarantees zero dead wandering.
      if (enemyD2 === Infinity) {
        for (let j = 0; j < M; j++) {
          const tj = team[j];
          if (tj === INACTIVE_TEAM || tj === ti) continue;
          const dx = px[j] - xi;
          const dy = py[j] - yi;
          const d2 = dx * dx + dy * dy;
          if (d2 < enemyD2) {
            enemyD2 = d2;
            enemyDx = dx;
            enemyDy = dy;
          }
        }
      }

      const speedNow = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
      let ax = 0;
      let ay = 0;
      if (speedNow > 1e-9) {
        ax += vx[i] / speedNow;
        ay += vy[i] / speedNow;
      }

      const outnumbered = nearbyEnemies > nearbyAllies + 1 && sec < 28;
      if (enemyD2 < Infinity && enemyD2 > 1e-9) {
        const d = Math.sqrt(enemyD2);
        if (outnumbered && d < packRadius) {
          // Locally outnumbered sprite briefly kites/regroups rather than walking into a 1v4 trap.
          ax -= (0.95 * enemyDx) / d;
          ay -= (0.95 * enemyDy) / d;
        } else {
          const chaseW = 1.22 + 0.55 * aggr;
          ax += (chaseW * enemyDx) / d;
          ay += (chaseW * enemyDy) / d;
        }
      }

      if (flockCount > 0 && tr.flockWeight > 0) {
        const fx = flockX / flockCount;
        const fy = flockY / flockCount;
        const fd = Math.sqrt(fx * fx + fy * fy);
        if (fd > 1e-6) {
          ax += (tr.flockWeight * fx) / fd;
          ay += (tr.flockWeight * fy) / fd;
        }
      }

      ax += 1.08 * sepX;
      ay += 1.08 * sepY;
      ax += 0.34 * (rand() * 2 - 1);
      ay += 0.34 * (rand() * 2 - 1);

      if (xi < wallMargin) ax += wallWeight * (1 - xi / wallMargin);
      else if (xi > W - wallMargin) ax -= wallWeight * (1 - (W - xi) / wallMargin);
      if (yi < wallMargin) ay += wallWeight * (1 - yi / wallMargin);
      else if (yi > H - wallMargin) ay -= wallWeight * (1 - (H - yi) / wallMargin);

      const len = Math.sqrt(ax * ax + ay * ay);
      const targetSp = speedOf(i) * (1 + 0.16 + 0.72 * aggr);
      let dvx = vx[i];
      let dvy = vy[i];
      if (len > 1e-9) {
        dvx = (ax / len) * targetSp;
        dvy = (ay / len) * targetSp;
      }
      let nx = vx[i] + (dvx - vx[i]) * steer;
      let ny = vy[i] + (dvy - vy[i]) * steer;
      const cap = targetSp * 1.08;
      const sp = Math.sqrt(nx * nx + ny * ny);
      if (sp > cap) {
        nx = (nx / sp) * cap;
        ny = (ny / sp) * cap;
      }
      nvx[i] = nx;
      nvy[i] = ny;
    }

    // Position integration + elastic wall bounce.
    for (let i = 0; i < M; i++) {
      if (team[i] === INACTIVE_TEAM) continue;
      const ri = radiusOf(i);
      vx[i] = nvx[i];
      vy[i] = nvy[i];
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      if (px[i] < ri) {
        px[i] = ri;
        vx[i] = Math.abs(vx[i]);
      } else if (px[i] > W - ri) {
        px[i] = W - ri;
        vx[i] = -Math.abs(vx[i]);
      }
      if (py[i] < ri) {
        py[i] = ri;
        vy[i] = Math.abs(vy[i]);
      } else if (py[i] > H - ri) {
        py[i] = H - ri;
        vy[i] = -Math.abs(vy[i]);
      }
    }

    // Contact resolution against step-start teams (no same-frame chaining).
    used.fill(0);
    const pendingConversions: {
      winnerIdx: number;
      loserIdx: number;
      winnerTeam: number;
      loserTeam: number;
      mx: number;
      my: number;
      nx: number;
      ny: number;
    }[] = [];

    for (let i = 0; i < M; i++) {
      const ti = team[i];
      if (ti === INACTIVE_TEAM || used[i] || cooldown[i] > 0) continue;
      const ri = radiusOf(i);
      const tri = definition.teams[ti].trait;
      const cx0 = Math.max(0, cellX[i] - 1);
      const cx1 = Math.min(gw - 1, cellX[i] + 1);
      const cy0 = Math.max(0, cellY[i] - 1);
      const cy1 = Math.min(gh - 1, cellY[i] + 1);

      for (let cy = cy0; cy <= cy1 && !used[i]; cy++) {
        for (let cx = cx0; cx <= cx1 && !used[i]; cx++) {
          const c = cy * gw + cx;
          for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
            const j = items[k];
            if (j <= i || used[j] || cooldown[j] > 0) continue;
            const tj = team[j];
            if (tj === INACTIVE_TEAM || tj === ti) continue;

            const rj = radiusOf(j);
            const trj = definition.teams[tj].trait;
            const reach = (ri + rj) * Math.max(tri.reachScale, trj.reachScale);
            const dx = px[j] - px[i];
            const dy = py[j] - py[i];
            const d2 = dx * dx + dy * dy;
            if (d2 >= reach * reach) continue;

            const d = Math.sqrt(Math.max(1e-6, d2));
            const nx = dx / d;
            const ny = dy / d;

            // Symmetric momentum + capped local pack support + seeded duel roll.
            const closeI = Math.max(0, (vx[i] * nx + vy[i] * ny) / baseSpeed);
            const closeJ = Math.max(0, -(vx[j] * nx + vy[j] * ny) / baseSpeed);
            const packScale = 0.036 + 0.04 * aggr;
            const packI = Math.min(3, localAllies[i]) * packScale * tri.packBonusScale;
            const packJ = Math.min(3, localAllies[j]) * packScale * trj.packBonusScale;
            const miniPenI = isMini[i] ? tri.miniClashPenalty : 0;
            const miniPenJ = isMini[j] ? trj.miniClashPenalty : 0;
            const shieldPenI = shield[i] >= 2 ? tri.shieldOffensePenalty : 0;
            const shieldPenJ = shield[j] >= 2 ? trj.shieldOffensePenalty : 0;

            const scoreI =
              closeI * 0.22 * tri.momentumScale + packI - miniPenI - shieldPenI + rand() * 1.1;
            const scoreJ =
              closeJ * 0.22 * trj.momentumScale + packJ - miniPenJ - shieldPenJ + rand() * 1.1;

            const iWins = scoreI >= scoreJ;
            const winnerIdx = iWins ? i : j;
            const loserIdx = iWins ? j : i;
            used[i] = 1;
            used[j] = 1;

            pendingConversions.push({
              winnerIdx,
              loserIdx,
              winnerTeam: team[winnerIdx],
              loserTeam: team[loserIdx],
              mx: (px[i] + px[j]) / 2,
              my: (py[i] + py[j]) / 2,
              nx: iWins ? nx : -nx,
              ny: iWins ? ny : -ny,
            });
            break;
          }
        }
      }
    }

    for (const clash of pendingConversions) {
      const { winnerIdx, loserIdx, winnerTeam, loserTeam, mx, my, nx, ny } = clash;
      const winTrait = definition.teams[winnerTeam].trait;

      // Physical recoil impulse on contact so clashes feel tactile and prevent overlap stickiness.
      const bounce = baseSpeed * 0.65;
      vx[winnerIdx] -= nx * bounce * 0.45;
      vy[winnerIdx] -= ny * bounce * 0.45;
      vx[loserIdx] += nx * bounce;
      vy[loserIdx] += ny * bounce;

      if (shield[loserIdx] >= 2) {
        // 2-hit shield absorbs the first loss without converting!
        shield[loserIdx] = 1;
        cooldown[winnerIdx] = 20;
        cooldown[loserIdx] = 22;
        events.push({
          frame,
          kind: "shield-crack",
          sprite: loserIdx,
          by: winnerIdx,
          x: mx,
          y: my,
          winner: winnerTeam,
          loser: loserTeam,
        });
        continue;
      }

      if (isMini[loserIdx]) {
        // Defeated mini-worker pops out cleanly so total population stays balanced.
        team[loserIdx] = INACTIVE_TEAM;
        isMini[loserIdx] = 0;
        shield[loserIdx] = 0;
        cooldown[winnerIdx] = winTrait.winCooldownFrames;
        events.push({
          frame,
          kind: "pop-out",
          sprite: loserIdx,
          by: winnerIdx,
          x: mx,
          y: my,
          winner: winnerTeam,
          loser: loserTeam,
        });
        continue;
      }

      // Standard conversion: loser joins winner's team.
      team[loserIdx] = winnerTeam;
      isMini[loserIdx] = 0;
      shield[loserIdx] = winTrait.maxShield;
      cooldown[winnerIdx] = winTrait.winCooldownFrames;
      cooldown[loserIdx] = 24;
      events.push({
        frame,
        kind: "convert",
        sprite: loserIdx,
        by: winnerIdx,
        x: mx,
        y: my,
        winner: winnerTeam,
        loser: loserTeam,
      });

      // Go trait ("splits in two"): a full-size winner divides into two nimble mini-workers!
      if (winTrait.splitsOnWin && !isMini[winnerIdx]) {
        const freeSlot = findFreeSlot();
        if (freeSlot >= 0) {
          isMini[winnerIdx] = 1;
          shield[winnerIdx] = 1;

          team[freeSlot] = winnerTeam;
          isMini[freeSlot] = 1;
          shield[freeSlot] = 1;
          cooldown[freeSlot] = 14;
          personal[freeSlot] = 0.94 + rand() * 0.12;

          // Perpendicular twin split off the winner's position.
          const perpX = -ny;
          const perpY = nx;
          const miniR = baseR * winTrait.miniRadiusScale;
          const offset = miniR * 0.95;
          px[freeSlot] = Math.min(W - miniR, Math.max(miniR, px[winnerIdx] + perpX * offset));
          py[freeSlot] = Math.min(H - miniR, Math.max(miniR, py[winnerIdx] + perpY * offset));
          px[winnerIdx] = Math.min(W - miniR, Math.max(miniR, px[winnerIdx] - perpX * offset));
          py[winnerIdx] = Math.min(H - miniR, Math.max(miniR, py[winnerIdx] - perpY * offset));

          const sp = speedOf(freeSlot) * 1.1;
          vx[freeSlot] = perpX * sp;
          vy[freeSlot] = perpY * sp;
          vx[winnerIdx] = -perpX * sp;
          vy[winnerIdx] = -perpY * sp;
          heading[freeSlot] = Math.atan2(vy[freeSlot], vx[freeSlot]);

          events.push({
            frame,
            kind: "split",
            sprite: freeSlot,
            by: winnerIdx,
            x: px[winnerIdx],
            y: py[winnerIdx],
            winner: winnerTeam,
            loser: loserTeam,
          });
        }
      }
    }

    snapshot(frame);

    // Record exact elimination frames whenever a team transitions from alive -> 0.
    const aliveNow = countAliveTeams();
    let remainingCursor = aliveNow;
    const newlyOut: number[] = [];
    for (let k = 0; k < K; k++) {
      if (prevAlive[k] && typeCounts[k] === 0) {
        prevAlive[k] = 0;
        newlyOut.push(k);
      }
    }
    if (newlyOut.length > 0) {
      for (let idx = 0; idx < newlyOut.length; idx++) {
        const rank = aliveNow + newlyOut.length - idx;
        eliminations.push({
          frame,
          team: newlyOut[idx],
          remainingAlive: remainingCursor,
          rank,
        });
      }
    }

    if (winFrame < 0 && aliveNow <= 1) {
      winFrame = frame;
      break;
    }
  }

  let finished = winFrame >= 0 && countAliveTeams() === 1;
  if (!finished) winFrame = frame;
  const totalFrames = winFrame + definition.holdFrames;

  // Victory hold: surviving sprites fan out gently across the arena with zero further clashes.
  const holdSep = 3.1 * baseR;
  const holdSep2 = holdSep * holdSep;
  while (frame < totalFrames - 1) {
    frame++;
    for (let i = 0; i < M; i++) {
      if (team[i] === INACTIVE_TEAM) continue;
      const ri = radiusOf(i);
      const sp = speedOf(i) * 1.15;
      let ax = vx[i];
      let ay = vy[i];
      for (let j = 0; j < M; j++) {
        if (j === i || team[j] === INACTIVE_TEAM) continue;
        const dx = px[i] - px[j];
        const dy = py[i] - py[j];
        const d2 = dx * dx + dy * dy;
        if (d2 < holdSep2 && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = ((holdSep - d) / holdSep) * baseSpeed * 0.42;
          ax += (dx / d) * push;
          ay += (dy / d) * push;
        }
      }
      ax += (rand() * 2 - 1) * baseSpeed * 0.25;
      ay += (rand() * 2 - 1) * baseSpeed * 0.25;
      const mag = Math.sqrt(ax * ax + ay * ay);
      if (mag > 1e-9) {
        vx[i] = (ax / mag) * sp;
        vy[i] = (ay / mag) * sp;
      }
    }
    for (let i = 0; i < M; i++) {
      if (team[i] === INACTIVE_TEAM) continue;
      const ri = radiusOf(i);
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      if (px[i] < ri) {
        px[i] = ri;
        vx[i] = Math.abs(vx[i]);
      } else if (px[i] > W - ri) {
        px[i] = W - ri;
        vx[i] = -Math.abs(vx[i]);
      }
      if (py[i] < ri) {
        py[i] = ri;
        vy[i] = Math.abs(vy[i]);
      } else if (py[i] > H - ri) {
        py[i] = H - ri;
        vy[i] = -Math.abs(vy[i]);
      }
    }
    snapshot(frame);
  }

  let winner = 0;
  let best = -1;
  for (let k = 0; k < K; k++) {
    if (typeCounts[k] > best) {
      best = typeCounts[k];
      winner = k;
    }
  }

  const eventStart = new Uint32Array(totalFrames + 1);
  let cursor = 0;
  for (let f = 0; f <= totalFrames; f++) {
    while (cursor < events.length && events[cursor].frame < f) cursor++;
    eventStart[f] = cursor;
  }

  const x = new Float32Array(record ? totalFrames * M : 0);
  const y = new Float32Array(record ? totalFrames * M : 0);
  const angle = new Float32Array(record ? totalFrames * M : 0);
  const teamAll = new Uint8Array(record ? totalFrames * M : 0);
  const flagsAll = new Uint8Array(record ? totalFrames * M : 0);
  if (record) {
    for (let f = 0; f < totalFrames; f++) {
      x.set(snapX[f], f * M);
      y.set(snapY[f], f * M);
      angle.set(snapA[f], f * M);
      teamAll.set(snapT[f], f * M);
      flagsAll.set(snapF[f], f * M);
    }
  }

  return {
    definition,
    seed,
    maxSlots: M,
    teamCount: K,
    winFrame,
    totalFrames,
    winner,
    finished,
    x,
    y,
    angle,
    team: teamAll,
    flags: flagsAll,
    counts: Uint16Array.from(counts.slice(0, totalFrames * K)),
    events,
    eventStart,
    eliminations,
  };
}

export interface ContestMetrics {
  readonly leadChanges: number;
  readonly firstContactSec: number;
  readonly winnerMinShare: number;
  readonly winnerMinFrame: number;
  readonly winSeconds: number;
  readonly totalSeconds: number;
  readonly totalWithEndCardSeconds: number;
  readonly winnerTrailedLate: boolean;
  readonly eliminationCount: number;
  readonly finalTwoDurationSec: number;
}

export function analyzeContest(trace: ContestTrace): ContestMetrics {
  const { counts, teamCount: K, totalFrames, winFrame, winner, events, eliminations } = trace;
  const totalAt = (f: number) => {
    let s = 0;
    for (let k = 0; k < K; k++) s += counts[f * K + k];
    return Math.max(1, s);
  };

  let leader = 0;
  for (let k = 1; k < K; k++) if (counts[k] > counts[leader]) leader = k;
  let leadChanges = 0;

  for (let f = 1; f <= winFrame; f++) {
    const N = totalAt(f);
    const margin = Math.max(3, Math.round(N * 0.045));
    let top = leader;
    for (let k = 0; k < K; k++) {
      if (counts[f * K + k] > counts[f * K + top]) top = k;
    }
    if (top !== leader && counts[f * K + top] >= counts[f * K + leader] + margin) {
      leader = top;
      leadChanges++;
    }
  }

  const lateFrame = Math.floor(winFrame * 0.62);
  let lateLeader = 0;
  for (let k = 1; k < K; k++) {
    if (counts[lateFrame * K + k] > counts[lateFrame * K + lateLeader]) lateLeader = k;
  }

  const from = Math.floor(winFrame * 0.22);
  let winnerMinShare = 1;
  let winnerMinFrame = from;
  for (let f = from; f <= winFrame; f++) {
    const share = counts[f * K + winner] / totalAt(f);
    if (share < winnerMinShare) {
      winnerMinShare = share;
      winnerMinFrame = f;
    }
  }

  const finalTwoElim = eliminations.find((e) => e.remainingAlive === 2);
  const finalTwoDurationSec = finalTwoElim ? (winFrame - finalTwoElim.frame) / CONTEST_FPS : 0;

  return {
    leadChanges,
    firstContactSec: events.length > 0 ? events[0].frame / CONTEST_FPS : Infinity,
    winnerMinShare,
    winnerMinFrame,
    winSeconds: winFrame / CONTEST_FPS,
    totalSeconds: totalFrames / CONTEST_FPS,
    totalWithEndCardSeconds: totalFrames / CONTEST_FPS + 3,
    winnerTrailedLate: lateLeader !== winner,
    eliminationCount: eliminations.length,
    finalTwoDurationSec,
  };
}

export function scoreContestArc(
  trace: ContestTrace,
  metrics: ContestMetrics,
  criteria: ContestArcCriteria,
): { ok: boolean; score: number } {
  const ok =
    trace.finished &&
    metrics.firstContactSec > 0 &&
    metrics.firstContactSec <= 1.65 &&
    metrics.winSeconds >= criteria.minWinSeconds &&
    metrics.winSeconds <= criteria.maxWinSeconds &&
    metrics.leadChanges >= criteria.minLeadChanges &&
    metrics.leadChanges <= criteria.maxLeadChanges &&
    metrics.winnerMinShare <= criteria.maxComebackShare &&
    metrics.finalTwoDurationSec >= 2.2;
  if (!ok) return { ok, score: -1 };

  const leads = Math.min(metrics.leadChanges, 10) * 0.8;
  const comeback = Math.max(0, 1 - metrics.winnerMinShare / criteria.maxComebackShare) * 3.5;
  const timing = 2.5 - Math.min(2.5, Math.abs(metrics.winSeconds - criteria.targetWinSeconds) / 2.5);
  const lateTwist = metrics.winnerTrailedLate ? 2.2 : 0;
  const finalDuel = Math.min(2.0, metrics.finalTwoDurationSec / 3.5);
  return { ok, score: leads + comeback + timing + lateTwist + finalDuel };
}
