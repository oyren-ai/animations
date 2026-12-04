#!/usr/bin/env python3
"""
Offline automated contour extraction + continuous Eulerian path ordering for Fourier portraits.

Reads a public-domain portrait image and produces ONE continuous closed outline path using
only classical image processing and graph algorithms (zero hand-tracing):
  1. Resize to working resolution with Lanczos resampling.
  2. Bilateral filter (Tomasi & Manduchi 1998) to smooth low-contrast background brushwork
     while preserving crisp portrait boundaries.
  3. Luminance + RGB Sobel gradients with exact non-maximum suppression and hysteresis
     thresholding (Canny), combined with a Difference-of-Gaussians (DoG) dark-ridge pass
     for subtle facial contours (eyes, nose, lips, beard, collar).
  4. Morphological 3x3 close + Zhang-Suen skeleton thinning to a 1-pixel edge graph,
     plus short spur pruning and single-linkage outlier speckle removal.
  5. Prim's Minimum Spanning Tree to link contour components at exact closest pixels.
  6. Chinese Postman odd-degree parity augmentation (multi-source Dijkstra shortest paths
     along existing contours) followed by Hierholzer's Eulerian circuit starting at the
     topmost contour pixel (crown of head).
  7. Uniform arc-length resampling into M evenly spaced points in normalized [0, 1] x [0, 1]
     painting coordinates, written to src/fourier-portrait/portraitPath.ts.

Usage:
  python3 scripts/extract-portrait-path.py
"""
import heapq
import math
import os
from pathlib import Path
from PIL import Image, ImageFilter

REPO_ROOT = Path(__file__).resolve().parent.parent
INPUT_IMAGE = REPO_ROOT / "public" / "images" / "van-gogh-self-portrait-1889.jpg"
OUTPUT_TS = REPO_ROOT / "src" / "fourier-portrait" / "portraitPath.ts"

# Source artwork metadata (verified public domain on Wikimedia Commons)
SOURCE_URL = "https://commons.wikimedia.org/wiki/File:Vincent_van_Gogh_-_Self-Portrait_-_Google_Art_Project.jpg"

# Deterministic classical pipeline parameters
WORK_WIDTH = 260
BILATERAL_RADIUS = 4
BILATERAL_SIGMA_S = 3.6
BILATERAL_SIGMA_R = 35.0
CANNY_LOW = 12.5
CANNY_HIGH = 29.0
DOG_SIGMA = 1.05
DOG_K = 1.8
DOG_THRESH = 7.2
BORDER_MARGIN = 5
FALLOFF_X = 0.48
FALLOFF_Y = 0.18
CENTER_Y = 0.52
MIN_COMPONENT_PIXELS = 12
MAX_COMPONENTS = 50
MAX_OUTLIER_BRIDGE = 22.0
MIN_FAR_COMPONENT = 80
MAX_SPUR_LEN = 5
SAMPLE_COUNT = 2048

NEIGHBORS8 = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1)]


def bilateral_filter_rgb(img: Image.Image, radius: int, sigma_s: float, sigma_r: float) -> Image.Image:
    w, h = img.size
    px = list(img.get_flattened_data())
    out = [(0, 0, 0)] * (w * h)
    inv_2s2 = 1.0 / (2.0 * sigma_s * sigma_s)
    inv_2r2 = 1.0 / (2.0 * sigma_r * sigma_r)
    sp = [
        (dx, dy, math.exp(-(dx * dx + dy * dy) * inv_2s2))
        for dy in range(-radius, radius + 1)
        for dx in range(-radius, radius + 1)
    ]
    rtab = [math.exp(-(i * 16.0) * inv_2r2) for i in range(12200)]

    for y in range(h):
        row = y * w
        for x in range(w):
            r0, g0, b0 = px[row + x]
            sr = sg = sb = sw = 0.0
            for dx, dy, ws in sp:
                nx = x + dx
                ny = y + dy
                if 0 <= nx < w and 0 <= ny < h:
                    r1, g1, b1 = px[ny * w + nx]
                    dr = r1 - r0
                    dg = g1 - g0
                    db = b1 - b0
                    d2 = dr * dr + dg * dg + db * db
                    wt = ws * rtab[d2 >> 4]
                    sr += r1 * wt
                    sg += g1 * wt
                    sb += b1 * wt
                    sw += wt
            inv = 1.0 / sw
            out[row + x] = (int(sr * inv), int(sg * inv), int(sb * inv))

    res = Image.new("RGB", (w, h))
    res.putdata(out)
    return res


def dilate_cross(buf: bytearray, w: int, h: int) -> bytearray:
    out = bytearray(w * h)
    for y in range(1, h - 1):
        row = y * w
        rm1 = (y - 1) * w
        rp1 = (y + 1) * w
        for x in range(1, w - 1):
            if buf[row + x] or buf[row + x - 1] or buf[row + x + 1] or buf[rm1 + x] or buf[rp1 + x]:
                out[row + x] = 1
    return out


def zhang_suen_thin(img: bytearray, w: int, h: int) -> bytearray:
    buf = bytearray(img)
    changed = True
    while changed:
        changed = False
        for step in (0, 1):
            to_del = []
            for y in range(1, h - 1):
                row = y * w
                rm1 = (y - 1) * w
                rp1 = (y + 1) * w
                for x in range(1, w - 1):
                    if not buf[row + x]:
                        continue
                    p2 = buf[rm1 + x]
                    p3 = buf[rm1 + x + 1]
                    p4 = buf[row + x + 1]
                    p5 = buf[rp1 + x + 1]
                    p6 = buf[rp1 + x]
                    p7 = buf[rp1 + x - 1]
                    p8 = buf[row + x - 1]
                    p9 = buf[rm1 + x - 1]
                    b_count = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
                    if b_count < 2 or b_count > 6:
                        continue
                    a_count = (
                        (p2 == 0 and p3 == 1)
                        + (p3 == 0 and p4 == 1)
                        + (p4 == 0 and p5 == 1)
                        + (p5 == 0 and p6 == 1)
                        + (p6 == 0 and p7 == 1)
                        + (p7 == 0 and p8 == 1)
                        + (p8 == 0 and p9 == 1)
                        + (p9 == 0 and p2 == 1)
                    )
                    if a_count != 1:
                        continue
                    if step == 0:
                        if p2 * p4 * p6 == 0 and p4 * p6 * p8 == 0:
                            to_del.append(row + x)
                    else:
                        if p2 * p4 * p8 == 0 and p2 * p6 * p8 == 0:
                            to_del.append(row + x)
            if to_del:
                changed = True
                for i in to_del:
                    buf[i] = 0
    return buf


def filter_components(binary: bytearray, w: int, h: int, min_size: int) -> bytearray:
    visited = bytearray(w * h)
    out = bytearray(w * h)
    for i in range(w * h):
        if binary[i] and not visited[i]:
            comp = []
            stack = [i]
            visited[i] = 1
            while stack:
                cur = stack.pop()
                comp.append(cur)
                y, x = divmod(cur, w)
                for dx, dy in NEIGHBORS8:
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = ny * w + nx
                        if binary[ni] and not visited[ni]:
                            visited[ni] = 1
                            stack.append(ni)
            if len(comp) >= min_size:
                for p in comp:
                    out[p] = 1
    return out


def extract_skeleton(img: Image.Image) -> bytearray:
    w, h = img.size
    sm = bilateral_filter_rgb(img, BILATERAL_RADIUS, BILATERAL_SIGMA_S, BILATERAL_SIGMA_R)
    sm_g = sm.filter(ImageFilter.GaussianBlur(radius=0.75))
    px = list(sm_g.get_flattened_data())
    r_ch = [p[0] for p in px]
    g_ch = [p[1] for p in px]
    b_ch = [p[2] for p in px]
    l_ch = [0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] for p in px]

    mag = [0.0] * (w * h)
    gx_arr = [0.0] * (w * h)
    gy_arr = [0.0] * (w * h)
    for y in range(1, h - 1):
        row = y * w
        rm1 = (y - 1) * w
        rp1 = (y + 1) * w
        ny = (y - h * CENTER_Y) / (h * 0.5)
        for x in range(1, w - 1):
            best_m2 = -1.0
            bgx = bgy = 0.0
            sum_m2 = 0.0
            for ch, wt in ((l_ch, 1.0), (r_ch, 0.5), (g_ch, 0.5), (b_ch, 0.5)):
                gx = (
                    -ch[rm1 + x - 1] + ch[rm1 + x + 1]
                    - 2 * ch[row + x - 1] + 2 * ch[row + x + 1]
                    - ch[rp1 + x - 1] + ch[rp1 + x + 1]
                ) * 0.25
                gy = (
                    -ch[rm1 + x - 1] - 2 * ch[rm1 + x] - ch[rm1 + x + 1]
                    + ch[rp1 + x - 1] + 2 * ch[rp1 + x] + ch[rp1 + x + 1]
                ) * 0.25
                m2 = (gx * gx + gy * gy) * wt
                sum_m2 += m2
                if m2 > best_m2:
                    best_m2 = m2
                    bgx, bgy = gx, gy
            m = math.sqrt(sum_m2 / 2.5)
            nx = (x - w * 0.5) / (w * 0.5)
            m *= math.exp(-(FALLOFF_X * nx * nx + FALLOFF_Y * ny * ny))
            mag[row + x] = m
            gx_arr[row + x] = bgx
            gy_arr[row + x] = bgy

    nms = [0.0] * (w * h)
    for y in range(BORDER_MARGIN, h - BORDER_MARGIN):
        row = y * w
        for x in range(BORDER_MARGIN, w - BORDER_MARGIN):
            m = mag[row + x]
            if m <= 0:
                continue
            gx = gx_arr[row + x]
            gy = gy_arr[row + x]
            ax, ay = abs(gx), abs(gy)
            if ax > ay * 2.41421356:
                m1, m2 = mag[row + x - 1], mag[row + x + 1]
            elif ay > ax * 2.41421356:
                m1, m2 = mag[(y - 1) * w + x], mag[(y + 1) * w + x]
            elif (gx > 0) == (gy > 0):
                m1, m2 = mag[(y - 1) * w + x - 1], mag[(y + 1) * w + x + 1]
            else:
                m1, m2 = mag[(y - 1) * w + x + 1], mag[(y + 1) * w + x - 1]
            if m >= m1 and m >= m2:
                nms[row + x] = m

    edge = bytearray(w * h)
    stack = []
    for i, v in enumerate(nms):
        if v >= CANNY_HIGH:
            edge[i] = 2
            stack.append(i)
        elif v >= CANNY_LOW:
            edge[i] = 1
    while stack:
        idx = stack.pop()
        y, x = divmod(idx, w)
        for dy in (-1, 0, 1):
            ny = y + dy
            if ny <= 0 or ny >= h - 1:
                continue
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                ni = ny * w + x + dx
                if edge[ni] == 1:
                    edge[ni] = 2
                    stack.append(ni)

    # Difference-of-Gaussians dark-ridge pass for subtle interior facial features
    gray = sm.convert("L")
    g1 = list(gray.filter(ImageFilter.GaussianBlur(radius=DOG_SIGMA)).get_flattened_data())
    g2 = list(gray.filter(ImageFilter.GaussianBlur(radius=DOG_SIGMA * DOG_K)).get_flattened_data())
    dog_bin = bytearray(w * h)
    for y in range(BORDER_MARGIN, h - BORDER_MARGIN):
        row = y * w
        ny = (y - h * CENTER_Y) / (h * 0.5)
        for x in range(BORDER_MARGIN, w - BORDER_MARGIN):
            nx = (x - w * 0.5) / (w * 0.5)
            d = (g2[row + x] - g1[row + x]) * math.exp(-(FALLOFF_X * nx * nx + FALLOFF_Y * ny * ny))
            if d > DOG_THRESH:
                dog_bin[row + x] = 1
    dog_thin = zhang_suen_thin(dog_bin, w, h)
    for i in range(w * h):
        if dog_thin[i]:
            edge[i] = 2

    binary = bytearray(1 if v == 2 else 0 for v in edge)
    binary = filter_components(binary, w, h, MIN_COMPONENT_PIXELS)
    binary = dilate_cross(binary, w, h)
    binary = zhang_suen_thin(binary, w, h)
    binary = filter_components(binary, w, h, MIN_COMPONENT_PIXELS)
    return binary


def prune_spurs(adj: list[list[int]], max_spur: int) -> list[bool]:
    n = len(adj)
    deg = [len(a) for a in adj]
    alive = [True] * n
    for start in range(n):
        if not alive[start] or deg[start] != 1:
            continue
        chain = [start]
        cur = start
        prev = -1
        while len(chain) <= max_spur:
            nbs = [nb for nb in adj[cur] if alive[nb] and nb != prev]
            if len(nbs) != 1:
                break
            nxt = nbs[0]
            if deg[nxt] >= 3:
                for v in chain:
                    alive[v] = False
                    for nb in adj[v]:
                        if alive[nb]:
                            deg[nb] -= 1
                break
            chain.append(nxt)
            prev, cur = cur, nxt
    return alive


def build_euler_path(binary: bytearray, w: int, h: int) -> tuple[list[tuple[int, int]], int, float]:
    visited = bytearray(w * h)
    comps: list[list[tuple[int, int]]] = []
    for i in range(w * h):
        if binary[i] and not visited[i]:
            comp = []
            stack = [i]
            visited[i] = 1
            while stack:
                cur = stack.pop()
                comp.append(cur)
                y, x = divmod(cur, w)
                for dx, dy in NEIGHBORS8:
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = ny * w + nx
                        if binary[ni] and not visited[ni]:
                            visited[ni] = 1
                            stack.append(ni)
            if len(comp) >= MIN_COMPONENT_PIXELS:
                comps.append([(p % w, p // w) for p in comp])

    comps.sort(key=len, reverse=True)
    comps = comps[:MAX_COMPONENTS]
    if not comps:
        raise RuntimeError("No contour components extracted from image")

    # Single-linkage cluster filter to drop disconnected background speckles
    kept_comps = [comps[0]]
    remaining = list(comps[1:])
    changed = True
    while changed and remaining:
        changed = False
        best_idx = -1
        best_d2 = 1e18
        for idx, c in enumerate(remaining):
            min_d2 = 1e18
            for kc in kept_comps:
                for vx, vy in c[::2]:
                    for ux, uy in kc[::2]:
                        d2 = (ux - vx) ** 2 + (uy - vy) ** 2
                        if d2 < min_d2:
                            min_d2 = d2
            if min_d2 < best_d2:
                best_d2 = min_d2
                best_idx = idx
        d = math.sqrt(best_d2)
        c = remaining[best_idx]
        if d <= MAX_OUTLIER_BRIDGE or len(c) >= MIN_FAR_COMPONENT:
            kept_comps.append(c)
            remaining.pop(best_idx)
            changed = True
        else:
            big_idx = [i for i, rc in enumerate(remaining) if len(rc) >= MIN_FAR_COMPONENT]
            if big_idx:
                kept_comps.append(remaining.pop(big_idx[0]))
                changed = True
            else:
                break

    pix_to_id: dict[tuple[int, int], int] = {}
    coords: list[tuple[int, int]] = []
    for comp in kept_comps:
        for x, y in comp:
            pix_to_id[(x, y)] = len(coords)
            coords.append((x, y))

    n_pix = len(coords)
    raw_adj: list[set[int]] = [set() for _ in range(n_pix)]
    for pid, (x, y) in enumerate(coords):
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nb = pix_to_id.get((x + dx, y + dy))
            if nb is not None:
                raw_adj[pid].add(nb)
    for pid, (x, y) in enumerate(coords):
        for dx, dy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            nb = pix_to_id.get((x + dx, y + dy))
            if nb is not None:
                if pix_to_id.get((x + dx, y)) is None and pix_to_id.get((x, y + dy)) is None:
                    raw_adj[pid].add(nb)

    adj_list = [sorted(s) for s in raw_adj]
    alive = prune_spurs(adj_list, MAX_SPUR_LEN)

    old_to_new: dict[int, int] = {}
    new_coords: list[tuple[int, int]] = []
    for i in range(n_pix):
        if alive[i]:
            old_to_new[i] = len(new_coords)
            new_coords.append(coords[i])

    n_nodes = len(new_coords)
    coords = new_coords
    edges: list[tuple[int, int, float]] = []
    adj_w: list[list[tuple[int, float]]] = [[] for _ in range(n_nodes)]
    seen_e: set[tuple[int, int]] = set()
    for oi, nbs in enumerate(adj_list):
        if oi not in old_to_new:
            continue
        u = old_to_new[oi]
        ux, uy = coords[u]
        for oj in nbs:
            if oj not in old_to_new:
                continue
            v = old_to_new[oj]
            if u < v and (u, v) not in seen_e:
                seen_e.add((u, v))
                wt = math.hypot(coords[v][0] - ux, coords[v][1] - uy)
                edges.append((u, v, wt))
                adj_w[u].append((v, wt))
                adj_w[v].append((u, wt))

    cid = [-1] * n_nodes
    comp_nodes: list[list[int]] = []
    for i in range(n_nodes):
        if cid[i] == -1:
            c_idx = len(comp_nodes)
            nodes = []
            st = [i]
            cid[i] = c_idx
            while st:
                u = st.pop()
                nodes.append(u)
                for v, _ in adj_w[u]:
                    if cid[v] == -1:
                        cid[v] = c_idx
                        st.append(v)
            if len(nodes) >= 2:
                comp_nodes.append(nodes)

    # Prim's Minimum Spanning Tree linking components at exact closest pixels
    k_comps = len(comp_nodes)
    in_tree = [False] * k_comps
    in_tree[0] = True
    tree_nodes = list(comp_nodes[0])
    bridge_len = 0.0
    for _ in range(k_comps - 1):
        best_d2 = 1e18
        best_u = best_v = best_ci = -1
        for ci in range(k_comps):
            if in_tree[ci]:
                continue
            for v in comp_nodes[ci]:
                vx, vy = coords[v]
                for u in tree_nodes:
                    ux, uy = coords[u]
                    d2 = (ux - vx) ** 2 + (uy - vy) ** 2
                    if d2 < best_d2:
                        best_d2 = d2
                        best_u, best_v, best_ci = u, v, ci
        in_tree[best_ci] = True
        tree_nodes.extend(comp_nodes[best_ci])
        wt = math.sqrt(best_d2)
        bridge_len += wt
        edges.append((best_u, best_v, wt))
        adj_w[best_u].append((best_v, wt))
        adj_w[best_v].append((best_u, wt))

    # Chinese Postman odd-degree vertex pairing along shortest graph paths
    deg = [0] * n_nodes
    for u, v, _ in edges:
        deg[u] += 1
        deg[v] += 1
    odds = [i for i in range(n_nodes) if deg[i] % 2 == 1]
    odd_set = set(odds)

    def dijkstra_to_odds(src: int) -> tuple[dict[int, float], list[int]]:
        dist_map = [1e18] * n_nodes
        parent = [-1] * n_nodes
        dist_map[src] = 0.0
        pq: list[tuple[float, int]] = [(0.0, src)]
        found: dict[int, float] = {}
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist_map[u]:
                continue
            if u != src and u in odd_set:
                found[u] = d
                if len(found) >= 20:
                    break
            for v, w_e in adj_w[u]:
                nd = d + w_e
                if nd < dist_map[v]:
                    dist_map[v] = nd
                    parent[v] = u
                    heapq.heappush(pq, (nd, v))
        return found, parent

    pair_candidates: list[tuple[float, int, int]] = []
    parents_cache: dict[int, list[int]] = {}
    for u in odds:
        found, par = dijkstra_to_odds(u)
        parents_cache[u] = par
        for v, d in found.items():
            if u < v:
                pair_candidates.append((d, u, v))
    pair_candidates.sort()

    matched: set[int] = set()
    extra_edges: list[tuple[int, int, float]] = []
    for _, u, v in pair_candidates:
        if u in matched or v in matched:
            continue
        matched.add(u)
        matched.add(v)
        par = parents_cache[u]
        cur = v
        while cur != u and cur != -1:
            prv = par[cur]
            wt = math.hypot(coords[cur][0] - coords[prv][0], coords[cur][1] - coords[prv][1])
            extra_edges.append((prv, cur, wt))
            cur = prv

    rem = [u for u in odds if u not in matched]
    while len(rem) >= 2:
        u = rem.pop(0)
        dist_map = [1e18] * n_nodes
        parent = [-1] * n_nodes
        dist_map[u] = 0.0
        pq = [(0.0, u)]
        rem_set = set(rem)
        target = -1
        while pq:
            d, cur = heapq.heappop(pq)
            if d > dist_map[cur]:
                continue
            if cur in rem_set:
                target = cur
                break
            for v, w_e in adj_w[cur]:
                nd = d + w_e
                if nd < dist_map[v]:
                    dist_map[v] = nd
                    parent[v] = cur
                    heapq.heappush(pq, (nd, v))
        rem.remove(target)
        cur = target
        while cur != u and cur != -1:
            prv = parent[cur]
            wt = math.hypot(coords[cur][0] - coords[prv][0], coords[cur][1] - coords[prv][1])
            extra_edges.append((prv, cur, wt))
            cur = prv

    all_edges = edges + extra_edges
    used_e = [False] * len(all_edges)
    inc: list[list[tuple[int, int]]] = [[] for _ in range(n_nodes)]
    for ei, (u, v, _) in enumerate(all_edges):
        inc[u].append((v, ei))
        inc[v].append((u, ei))

    # Hierholzer's Eulerian circuit starting at the topmost vertex (crown of head)
    start_v = min(comp_nodes[0], key=lambda v: (coords[v][1], coords[v][0]))
    stack = [start_v]
    circuit: list[int] = []
    while stack:
        u = stack[-1]
        prev_v = stack[-2] if len(stack) >= 2 else -1
        ux, uy = coords[u]
        px, py = coords[prev_v] if prev_v >= 0 else (ux, uy)
        vx0, vy0 = ux - px, uy - py
        n0 = math.hypot(vx0, vy0)
        alive_inc = [(v, ei) for (v, ei) in inc[u] if not used_e[ei]]
        inc[u] = alive_inc
        if not alive_inc:
            circuit.append(stack.pop())
            continue
        best_i = 0
        best_score = -1e18
        for k, (v, ei) in enumerate(alive_inc):
            vx1, vy1 = coords[v][0] - ux, coords[v][1] - uy
            n1 = math.hypot(vx1, vy1)
            dot = (vx0 * vx1 + vy0 * vy1) / (n0 * n1) if (n0 > 1e-6 and n1 > 1e-6) else 0.0
            score = dot - 0.04 * n1
            if score > best_score:
                best_score = score
                best_i = k
        v, ei = alive_inc[best_i]
        used_e[ei] = True
        stack.append(v)

    circuit.reverse()
    return [coords[v] for v in circuit], k_comps, bridge_len


def resample_closed(pts: list[tuple[int, int]], sample_count: int) -> tuple[list[tuple[float, float]], float]:
    n = len(pts)
    cum = [0.0]
    for i in range(n):
        p0 = pts[i]
        p1 = pts[(i + 1) % n]
        cum.append(cum[-1] + math.hypot(p1[0] - p0[0], p1[1] - p0[1]))
    total = cum[-1]
    out: list[tuple[float, float]] = []
    j = 0
    for m in range(sample_count):
        target = (m / sample_count) * total
        while j < n - 1 and cum[j + 1] < target:
            j += 1
        seg = cum[j + 1] - cum[j]
        t = (target - cum[j]) / seg if seg > 1e-9 else 0.0
        p0 = pts[j]
        p1 = pts[(j + 1) % n]
        out.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
    return out, total


def write_typescript_module(
    norm_pts: list[tuple[float, float]],
    image_w: int,
    image_h: int,
    work_w: int,
    work_h: int,
    components: int,
    total_len: float,
    bridge_len: float,
) -> None:
    OUTPUT_TS.parent.mkdir(parents=True, exist_ok=True)
    flat_vals = []
    for x, y in norm_pts:
        flat_vals.append(f"{x:.5f}")
        flat_vals.append(f"{y:.5f}")

    # Pack 12 numbers (6 points) per line for compact, readable git diffs
    lines = []
    for i in range(0, len(flat_vals), 12):
        lines.append("  " + ", ".join(flat_vals[i : i + 12]) + ",")

    bridge_pct = (bridge_len / max(1.0, total_len)) * 100.0
    content = "\n".join(
        [
            "/**",
            " * Auto-generated continuous closed portrait outline extracted offline from",
            " * public/images/van-gogh-self-portrait-1889.jpg by scripts/extract-portrait-path.py.",
            " *",
            " * Pipeline: Bilateral filter -> Luminance+RGB Canny & DoG dark-ridge detection ->",
            " * morphological close + Zhang-Suen thinning -> Prim's MST -> Chinese Postman odd-degree",
            " * matching -> Hierholzer Eulerian circuit -> uniform arc-length resampling.",
            " * Zero hand-tracing; every coordinate comes directly from the painting's pixels.",
            " */",
            "export const PORTRAIT_META = {",
            '  id: "FourierPortraitVanGogh",',
            '  slug: "fourier-portrait-van-gogh",',
            '  title: "Self-Portrait",',
            '  artist: "Vincent van Gogh",',
            '  year: "1889",',
            '  museum: "Musée d\'Orsay",',
            '  licence: "Public domain",',
            f'  sourceUrl: "{SOURCE_URL}",',
            '  image: "images/van-gogh-self-portrait-1889.jpg",',
            f"  imageW: {image_w},",
            f"  imageH: {image_h},",
            f"  workW: {work_w},",
            f"  workH: {work_h},",
            f"  sampleCount: {len(norm_pts)},",
            f"  componentsLinked: {components},",
            f"  pathLengthPx: {total_len:.1f},",
            f"  bridgeLengthPx: {bridge_len:.1f},",
            f"  bridgePercent: {bridge_pct:.2f},",
            "} as const;",
            "",
            "/** Interleaved [x0, y0, x1, y1, ...] in normalized painting coordinates [0, 1] x [0, 1]. */",
            "export const PORTRAIT_PATH_XY: readonly number[] = [",
            *lines,
            "];",
            "",
        ]
    )
    OUTPUT_TS.write_text(content, encoding="utf-8")


def main() -> None:
    if not INPUT_IMAGE.exists():
        raise FileNotFoundError(f"Missing input painting: {INPUT_IMAGE}")
    orig = Image.open(INPUT_IMAGE).convert("RGB")
    image_w, image_h = orig.size
    work_h = round(image_h * WORK_WIDTH / image_w)
    work = orig.resize((WORK_WIDTH, work_h), Image.Resampling.LANCZOS)

    binary = extract_skeleton(work)
    raw_path, components, bridge_len = build_euler_path(binary, WORK_WIDTH, work_h)
    resampled, total_len = resample_closed(raw_path, SAMPLE_COUNT)
    norm_pts = [(x / WORK_WIDTH, y / work_h) for (x, y) in resampled]

    write_typescript_module(norm_pts, image_w, image_h, WORK_WIDTH, work_h, components, total_len, bridge_len)
    print(
        f"Extracted {len(norm_pts)} points from {INPUT_IMAGE.name} "
        f"({WORK_WIDTH}x{work_h}, {components} components, length={total_len:.1f}px, "
        f"bridges={bridge_len:.1f}px = {bridge_len / total_len * 100:.2f}%) -> {OUTPUT_TS.relative_to(REPO_ROOT)}"
    )


if __name__ == "__main__":
    main()
