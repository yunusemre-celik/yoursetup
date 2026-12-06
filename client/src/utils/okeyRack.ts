import type { OkeyColor, OkeyMeld, OkeyTile } from '../types';

export const RACK_COLS = 14;
export const RACK_SIZE = RACK_COLS * 2; // 28 slots (2 rows x 14 cols)

const OKEY_COLORS: readonly OkeyColor[] = ['red', 'blue', 'black', 'yellow'];

export function isActualOkeyClient(
  tile: OkeyTile,
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): boolean {
  return (
    !tile.isFalseJoker &&
    okeyColor !== null &&
    okeyNumber !== null &&
    tile.color === okeyColor &&
    tile.number === okeyNumber
  );
}

function effectiveTile(
  tile: OkeyTile,
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): { color: OkeyColor; number: number; isWild: boolean } {
  if (isActualOkeyClient(tile, okeyColor, okeyNumber)) {
    return { color: okeyColor!, number: okeyNumber!, isWild: true };
  }
  if (tile.isFalseJoker) {
    return { color: okeyColor ?? 'red', number: okeyNumber ?? 1, isWild: false };
  }
  return { color: tile.color as OkeyColor, number: tile.number, isWild: false };
}

export function validateClientMeld(
  tiles: OkeyTile[],
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): { valid: true; type: 'run' | 'set'; points: number } | { valid: false } {
  if (tiles.length < 3 || tiles.length > 13 || !okeyColor || !okeyNumber) {
    return { valid: false };
  }
  const mapped = tiles.map((t) => ({ tile: t, ...effectiveTile(t, okeyColor, okeyNumber) }));
  const wilds = mapped.filter((m) => m.isWild);
  const normals = mapped.filter((m) => !m.isWild);
  if (normals.length === 0) return { valid: false };

  // Set (Per)
  if (tiles.length <= 4) {
    const targetNum = normals[0].number;
    const sameNum = normals.every((n) => n.number === targetNum);
    const colors = new Set(normals.map((n) => n.color));
    if (sameNum && colors.size === normals.length && colors.size + wilds.length <= 4) {
      return { valid: true, type: 'set', points: targetNum * tiles.length };
    }
  }

  // Run (Seri)
  const targetColor = normals[0].color;
  if (!normals.every((n) => n.color === targetColor)) return { valid: false };

  for (const aceHigh of [false, true]) {
    const vals = normals.map((n) => (aceHigh && n.number === 1 ? 14 : n.number));
    if (new Set(vals).size !== normals.length) continue;
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const maxBound = aceHigh ? 14 : 13;
    const minBound = aceHigh ? 2 : 1;
    if (minV < minBound || maxV > maxBound) continue;
    const span = maxV - minV + 1;
    if (span > tiles.length) continue;
    const neededInside = span - normals.length;
    if (neededInside > wilds.length) continue;

    let extra = wilds.length - neededInside;
    let startVal = minV;
    let endVal = maxV;
    while (extra > 0 && endVal < maxBound) {
      endVal += 1;
      extra -= 1;
    }
    while (extra > 0 && startVal > minBound) {
      startVal -= 1;
      extra -= 1;
    }
    if (extra > 0) continue;

    let points = 0;
    for (let v = startVal; v <= endVal; v++) points += v === 14 ? 1 : v;
    return { valid: true, type: 'run', points };
  }

  return { valid: false };
}

export function validateClientPair(
  tiles: OkeyTile[],
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): boolean {
  if (tiles.length !== 2 || !okeyColor || !okeyNumber) return false;
  const a = effectiveTile(tiles[0], okeyColor, okeyNumber);
  const b = effectiveTile(tiles[1], okeyColor, okeyNumber);
  if (a.isWild || b.isWild) return true;
  return a.color === b.color && a.number === b.number;
}

export function insertTileIdAtSlot(
  rack: Array<string | null>,
  tileId: string,
  targetSlot: number
): Array<string | null> {
  const next = [...rack];
  if (targetSlot < 0 || targetSlot >= RACK_SIZE) return next;

  if (next[targetSlot] === null) {
    next[targetSlot] = tileId;
    return next;
  }

  const row = Math.floor(targetSlot / RACK_COLS);
  const rowStart = row * RACK_COLS;
  const rowEnd = rowStart + RACK_COLS - 1;

  // 1. Prefer shifting right from targetSlot to the first empty slot on the same row
  let emptyRight = -1;
  for (let i = targetSlot + 1; i <= rowEnd; i++) {
    if (next[i] === null) {
      emptyRight = i;
      break;
    }
  }
  if (emptyRight !== -1) {
    for (let i = emptyRight; i > targetSlot; i--) {
      next[i] = next[i - 1];
    }
    next[targetSlot] = tileId;
    return next;
  }

  // 2. No empty slot to the right on this row: shift left to nearest empty slot on the same row
  let emptyLeft = -1;
  for (let i = targetSlot - 1; i >= rowStart; i--) {
    if (next[i] === null) {
      emptyLeft = i;
      break;
    }
  }
  if (emptyLeft !== -1) {
    for (let i = emptyLeft; i < targetSlot; i++) {
      next[i] = next[i + 1];
    }
    next[targetSlot] = tileId;
    return next;
  }

  // 3. Entire row is full: push overflowing edge tile into nearest empty slot on the other row
  const otherRow = 1 - row;
  const otherStart = otherRow * RACK_COLS;
  const otherEnd = otherStart + RACK_COLS - 1;
  let otherEmpty = -1;
  let bestDist = Infinity;
  for (let i = otherStart; i <= otherEnd; i++) {
    if (next[i] === null) {
      const dist = Math.abs(i - otherStart - (RACK_COLS - 1));
      if (dist < bestDist) {
        bestDist = dist;
        otherEmpty = i;
      }
    }
  }
  if (otherEmpty !== -1) {
    const overflow = next[rowEnd];
    for (let i = rowEnd; i > targetSlot; i--) {
      next[i] = next[i - 1];
    }
    next[targetSlot] = tileId;
    next[otherEmpty] = overflow;
    return next;
  }

  return next;
}

export function insertTileInRack(
  rack: Array<string | null>,
  fromSlot: number,
  targetSlot: number
): Array<string | null> {
  if (
    fromSlot < 0 ||
    fromSlot >= RACK_SIZE ||
    targetSlot < 0 ||
    targetSlot >= RACK_SIZE ||
    fromSlot === targetSlot
  ) {
    return [...rack];
  }

  const tileId = rack[fromSlot];
  if (!tileId) return [...rack];

  const withoutSource = [...rack];
  withoutSource[fromSlot] = null;

  // Since withoutSource has at least one null (fromSlot), insertTileIdAtSlot always succeeds
  return insertTileIdAtSlot(withoutSource, tileId, targetSlot);
}

export function syncRackWithHand(
  prevRack: Array<string | null>,
  hand: OkeyTile[],
  preferredSlot: number | null = null
): Array<string | null> {
  const handIds = new Set(hand.map((t) => t.id));
  let next: Array<string | null> = Array.from({ length: RACK_SIZE }, (_, i) => {
    const id = prevRack[i] ?? null;
    return id && handIds.has(id) ? id : null;
  });

  const placed = new Set(next.filter((x): x is string => x !== null));
  let usedPreferred = false;

  for (const t of hand) {
    if (placed.has(t.id)) continue;
    if (
      !usedPreferred &&
      preferredSlot !== null &&
      preferredSlot >= 0 &&
      preferredSlot < RACK_SIZE
    ) {
      const beforeNulls = next.filter((x) => x === null).length;
      if (beforeNulls > 0) {
        next = insertTileIdAtSlot(next, t.id, preferredSlot);
        placed.add(t.id);
        usedPreferred = true;
        continue;
      }
    }
    const emptyIdx = next.findIndex((x) => x === null);
    if (emptyIdx !== -1) {
      next[emptyIdx] = t.id;
      placed.add(t.id);
    }
  }
  return next;
}

export function placeNewTileAtSlot(
  prevRack: Array<string | null>,
  hand: OkeyTile[],
  preferredSlot: number | null
): Array<string | null> {
  return syncRackWithHand(prevRack, hand, preferredSlot);
}

export function extractContiguousGroups(
  rack: Array<string | null>,
  tileById: Map<string, OkeyTile>
): OkeyTile[][] {
  const groups: OkeyTile[][] = [];
  for (let row = 0; row < 2; row++) {
    let cur: OkeyTile[] = [];
    for (let col = 0; col < RACK_COLS; col++) {
      const id = rack[row * RACK_COLS + col];
      const t = id ? tileById.get(id) : undefined;
      if (t) {
        cur.push(t);
      } else if (cur.length > 0) {
        groups.push(cur);
        cur = [];
      }
    }
    if (cur.length > 0) groups.push(cur);
  }
  return groups;
}

export function evaluateRackMelds(
  rack: Array<string | null>,
  tileById: Map<string, OkeyTile>,
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): {
  validSeriesGroups: OkeyTile[][];
  seriesPoints: number;
  validPairGroups: OkeyTile[][];
} {
  const contiguous = extractContiguousGroups(rack, tileById);
  const validSeriesGroups: OkeyTile[][] = [];
  let seriesPoints = 0;
  const validPairGroups: OkeyTile[][] = [];

  for (const g of contiguous) {
    if (g.length >= 3) {
      const chk = validateClientMeld(g, okeyColor, okeyNumber);
      if (chk.valid) {
        validSeriesGroups.push(g);
        seriesPoints += chk.points;
      }
    } else if (g.length === 2) {
      if (validateClientPair(g, okeyColor, okeyNumber)) {
        validPairGroups.push(g);
      }
    }
  }

  return { validSeriesGroups, seriesPoints, validPairGroups };
}

function packGroupsIntoRack(groups: OkeyTile[][], leftovers: OkeyTile[]): Array<string | null> {
  const rack: Array<string | null> = Array(RACK_SIZE).fill(null);
  let row = 0;
  let col = 0;

  const placeGroup = (grp: OkeyTile[]) => {
    if (col > 0 && col + grp.length > RACK_COLS) {
      row += 1;
      col = 0;
    }
    for (const t of grp) {
      if (row >= 2) break;
      rack[row * RACK_COLS + col] = t.id;
      col += 1;
      if (col >= RACK_COLS) {
        row += 1;
        col = 0;
      }
    }
    // 1-slot gap after each group if still on row
    if (row < 2 && col > 0 && col < RACK_COLS) {
      col += 1;
      if (col >= RACK_COLS) {
        row += 1;
        col = 0;
      }
    }
  };

  for (const g of groups) placeGroup(g);

  // Place leftovers in remaining slots
  for (const t of leftovers) {
    let placed = false;
    while (row < 2 && !placed) {
      const idx = row * RACK_COLS + col;
      if (rack[idx] === null) {
        rack[idx] = t.id;
        placed = true;
      }
      col += 1;
      if (col >= RACK_COLS) {
        row += 1;
        col = 0;
      }
    }
    if (!placed) {
      const fallback = rack.findIndex((x) => x === null);
      if (fallback !== -1) rack[fallback] = t.id;
    }
  }

  return rack;
}

export function autoArrangeSeriesRack(
  hand: OkeyTile[],
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): Array<string | null> {
  const remaining = [...hand];
  const groups: OkeyTile[][] = [];

  // 1) Runs per color
  for (const color of OKEY_COLORS) {
    const sameColor = remaining
      .filter((t) => !t.isFalseJoker && !isActualOkeyClient(t, okeyColor, okeyNumber) && t.color === color)
      .sort((a, b) => a.number - b.number);

    const byNum = new Map<number, OkeyTile>();
    for (const t of sameColor) {
      if (!byNum.has(t.number)) byNum.set(t.number, t);
    }
    const nums = Array.from(byNum.keys()).sort((a, b) => a - b);
    let run: OkeyTile[] = [];
    for (let i = 0; i < nums.length; i++) {
      const t = byNum.get(nums[i])!;
      if (run.length === 0 || nums[i] === nums[i - 1] + 1) {
        run.push(t);
      } else {
        if (run.length >= 3) {
          groups.push([...run]);
          for (const rt of run) {
            const ri = remaining.findIndex((x) => x.id === rt.id);
            if (ri !== -1) remaining.splice(ri, 1);
          }
        }
        run = [t];
      }
    }
    if (run.length >= 3) {
      groups.push([...run]);
      for (const rt of run) {
        const ri = remaining.findIndex((x) => x.id === rt.id);
        if (ri !== -1) remaining.splice(ri, 1);
      }
    }
  }

  // 2) Sets by number (high to low)
  for (let num = 13; num >= 1; num--) {
    const byColor = new Map<OkeyColor, OkeyTile>();
    for (const t of remaining) {
      if (!t.isFalseJoker && !isActualOkeyClient(t, okeyColor, okeyNumber) && t.number === num) {
        const c = t.color as OkeyColor;
        if (!byColor.has(c)) byColor.set(c, t);
      }
    }
    if (byColor.size >= 3) {
      const setTiles = Array.from(byColor.values());
      groups.push(setTiles);
      for (const st of setTiles) {
        const ri = remaining.findIndex((x) => x.id === st.id);
        if (ri !== -1) remaining.splice(ri, 1);
      }
    }
  }

  // Sort leftovers neatly by color/number
  remaining.sort((a, b) => {
    if (a.isFalseJoker !== b.isFalseJoker) return a.isFalseJoker ? 1 : -1;
    if (a.color !== b.color) return String(a.color).localeCompare(String(b.color));
    return a.number - b.number;
  });

  return packGroupsIntoRack(groups, remaining);
}

export function autoArrangePairsRack(
  hand: OkeyTile[],
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): Array<string | null> {
  const remaining = [...hand];
  const groups: OkeyTile[][] = [];

  for (let i = 0; i < remaining.length; i++) {
    const a = remaining[i];
    if (isActualOkeyClient(a, okeyColor, okeyNumber)) continue;
    const matchIdx = remaining.findIndex(
      (b, j) =>
        j > i &&
        !isActualOkeyClient(b, okeyColor, okeyNumber) &&
        b.isFalseJoker === a.isFalseJoker &&
        b.color === a.color &&
        b.number === a.number
    );
    if (matchIdx !== -1) {
      const [b] = remaining.splice(matchIdx, 1);
      const [aRemoved] = remaining.splice(i, 1);
      groups.push([aRemoved, b]);
      i -= 1;
    }
  }

  remaining.sort((a, b) => a.number - b.number);
  return packGroupsIntoRack(groups, remaining);
}

export function canTileLayoffAnyMeld(
  tile: OkeyTile,
  tableMelds: OkeyMeld[],
  okeyColor: OkeyColor | null,
  okeyNumber: number | null
): OkeyMeld | null {
  for (const meld of tableMelds) {
    if (meld.type === 'pair') continue;
    const chk = validateClientMeld([...meld.tiles, tile], okeyColor, okeyNumber);
    if (chk.valid) return meld;
  }
  return null;
}
