import crypto from 'node:crypto';

export type OkeyColor = 'red' | 'blue' | 'black' | 'yellow';

export interface OkeyTile {
  id: string;
  color: OkeyColor | 'joker';
  number: number; // 1..13, or 0 for false joker
  isFalseJoker: boolean;
}

export interface OkeyPlayerInfo {
  userId: number;
  username: string;
  displayName: string;
  avatarColor: string;
  isBot?: boolean;
}

export interface OkeyPlayer extends OkeyPlayerInfo {
  hand: OkeyTile[];
  hasOpened: boolean;
  openedByPairs: boolean;
  openedScore: number;
  discardPile: OkeyTile[];
}

export interface OkeyMeld {
  id: string;
  ownerId: number;
  ownerName: string;
  type: 'run' | 'set' | 'pair';
  tiles: OkeyTile[];
  points: number;
}

export interface OkeyPublicPlayer extends OkeyPlayerInfo {
  tileCount: number;
  hasOpened: boolean;
  openedByPairs: boolean;
  openedScore: number;
  lastDiscard: OkeyTile | null;
}

export interface OkeySettlement {
  winnerId: number;
  winnerName: string;
  winnerIsBot: boolean;
  winnerReward: number;
  winnerNewBalance: number | null;
  loserId: number | null;
  loserName: string | null;
  loserIsBot: boolean;
  tabPaid: number;
  loserNewBalance: number | null;
  tabSummary: string;
}

export interface Okey101PublicState {
  status: 'lobby' | 'playing' | 'finished';
  autoArrange: boolean;
  players: OkeyPublicPlayer[];
  myHand: OkeyTile[];
  indicator: OkeyTile | null;
  okeyColor: OkeyColor | null;
  okeyNumber: number | null;
  drawPileCount: number;
  tableMelds: OkeyMeld[];
  currentTurnIndex: number;
  currentTurnUserId: number | null;
  turnPhase: 'draw' | 'discard';
  winnerId: number | null;
  loserId: number | null;
  penalties: Record<number, number>;
  settlement: OkeySettlement | null;
  lastAction: string;
}

export const OKEY_COLORS: readonly OkeyColor[] = ['red', 'blue', 'black', 'yellow'];

const OKEY_BOT_PROFILES = [
  { username: 'okey_osman', displayName: 'Barista Osman (Bot)', avatarColor: '#D97706' },
  { username: 'okey_huseyin', displayName: 'Tea Master Huseyin (Bot)', avatarColor: '#059669' },
  { username: 'okey_kemal', displayName: 'Master Kemal (Bot)', avatarColor: '#2563EB' },
];

export function createOkeyDeck(): OkeyTile[] {
  const deck: OkeyTile[] = [];
  let seq = 0;
  for (let copy = 0; copy < 2; copy++) {
    for (const color of OKEY_COLORS) {
      for (let num = 1; num <= 13; num++) {
        deck.push({
          id: `t_${++seq}_${crypto.randomBytes(2).toString('hex')}`,
          color,
          number: num,
          isFalseJoker: false,
        });
      }
    }
  }
  // 2 False Jokers (Sahte Okey) -> 106 total tiles
  for (let i = 0; i < 2; i++) {
    deck.push({
      id: `fj_${++seq}_${crypto.randomBytes(2).toString('hex')}`,
      color: 'joker',
      number: 0,
      isFalseJoker: true,
    });
  }
  return deck;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function isActualOkey(
  tile: OkeyTile,
  okeyColor: OkeyColor,
  okeyNumber: number
): boolean {
  return !tile.isFalseJoker && tile.color === okeyColor && tile.number === okeyNumber;
}

export function getEffectiveColorAndNumber(
  tile: OkeyTile,
  okeyColor: OkeyColor,
  okeyNumber: number
): { color: OkeyColor; number: number; isWild: boolean } {
  if (isActualOkey(tile, okeyColor, okeyNumber)) {
    return { color: okeyColor, number: okeyNumber, isWild: true };
  }
  if (tile.isFalseJoker) {
    return { color: okeyColor, number: okeyNumber, isWild: false };
  }
  return { color: tile.color as OkeyColor, number: tile.number, isWild: false };
}

export function validateOkeyMeld(
  tiles: OkeyTile[],
  okeyColor: OkeyColor,
  okeyNumber: number
): { valid: true; type: 'run' | 'set'; points: number; ordered: OkeyTile[] } | { valid: false } {
  if (tiles.length < 3 || tiles.length > 13) return { valid: false };

  const mapped = tiles.map((t) => ({
    tile: t,
    ...getEffectiveColorAndNumber(t, okeyColor, okeyNumber),
  }));
  const wilds = mapped.filter((m) => m.isWild);
  const normals = mapped.filter((m) => !m.isWild);

  if (normals.length === 0) return { valid: false };

  // 1) Check Set (Per): 3 or 4 tiles, same number, distinct colors
  if (tiles.length <= 4) {
    const targetNum = normals[0].number;
    const sameNum = normals.every((n) => n.number === targetNum);
    const colors = new Set(normals.map((n) => n.color));
    if (sameNum && colors.size === normals.length && colors.size + wilds.length <= 4) {
      return {
        valid: true,
        type: 'set',
        points: targetNum * tiles.length,
        ordered: [...normals.map((n) => n.tile), ...wilds.map((w) => w.tile)],
      };
    }
  }

  // 2) Check Run (Seri): same color, consecutive numbers (supports 12-13-1 wrap)
  const targetColor = normals[0].color;
  if (!normals.every((n) => n.color === targetColor)) {
    return { valid: false };
  }

  // Try both normal Ace=1 and wrap Ace=14
  for (const aceHigh of [false, true]) {
    const nums = normals.map((n) => (aceHigh && n.number === 1 ? 14 : n.number));
    const uniqueNums = new Set(nums);
    if (uniqueNums.size !== normals.length) continue;

    const sortedNormals = normals
      .map((n) => ({
        tile: n.tile,
        val: aceHigh && n.number === 1 ? 14 : n.number,
      }))
      .sort((a, b) => a.val - b.val);

    const minV = sortedNormals[0].val;
    const maxV = sortedNormals[sortedNormals.length - 1].val;
    const span = maxV - minV + 1;
    if (span > tiles.length) continue;

    const neededInside = span - sortedNormals.length;
    if (neededInside > wilds.length) continue;

    // Place extra wilds at the ends without exceeding [1..14] (or [1..13] if !aceHigh)
    const maxBound = aceHigh ? 14 : 13;
    const minBound = aceHigh ? 2 : 1;
    if (minV < minBound || maxV > maxBound) continue;

    let extraWilds = wilds.length - neededInside;
    let startVal = minV;
    let endVal = maxV;

    while (extraWilds > 0 && endVal < maxBound) {
      endVal += 1;
      extraWilds -= 1;
    }
    while (extraWilds > 0 && startVal > minBound) {
      startVal -= 1;
      extraWilds -= 1;
    }
    if (extraWilds > 0) continue;

    // Build ordered tiles and compute exact point sum
    const normalByVal = new Map<number, OkeyTile>();
    for (const sn of sortedNormals) normalByVal.set(sn.val, sn.tile);

    const ordered: OkeyTile[] = [];
    let wildCursor = 0;
    let points = 0;
    for (let v = startVal; v <= endVal; v++) {
      const nt = normalByVal.get(v);
      if (nt) {
        ordered.push(nt);
      } else {
        ordered.push(wilds[wildCursor++].tile);
      }
      points += v === 14 ? 1 : v;
    }

    return {
      valid: true,
      type: 'run',
      points,
      ordered,
    };
  }

  return { valid: false };
}

export function validateOkeyPair(
  tiles: OkeyTile[],
  okeyColor: OkeyColor,
  okeyNumber: number
): boolean {
  if (tiles.length !== 2) return false;
  const a = getEffectiveColorAndNumber(tiles[0], okeyColor, okeyNumber);
  const b = getEffectiveColorAndNumber(tiles[1], okeyColor, okeyNumber);
  if (a.isWild || b.isWild) return true;
  return a.color === b.color && a.number === b.number;
}

export function calculateHandPenalty(
  player: OkeyPlayer,
  okeyColor: OkeyColor,
  okeyNumber: number
): number {
  if (player.hand.length === 0) return 0;
  if (!player.hasOpened) return 202;
  let sum = 0;
  for (const t of player.hand) {
    const eff = getEffectiveColorAndNumber(t, okeyColor, okeyNumber);
    sum += eff.isWild ? 25 : eff.number;
  }
  return sum;
}

export class Okey101Game {
  status: 'lobby' | 'playing' | 'finished' = 'lobby';
  autoArrange = true;
  players: OkeyPlayer[] = [];
  drawPile: OkeyTile[] = [];
  indicator: OkeyTile | null = null;
  okeyColor: OkeyColor | null = null;
  okeyNumber: number | null = null;
  tableMelds: OkeyMeld[] = [];
  currentTurnIndex = 0;
  turnPhase: 'draw' | 'discard' = 'discard';
  winnerId: number | null = null;
  loserId: number | null = null;
  penalties: Record<number, number> = {};
  settlement: OkeySettlement | null = null;
  lastAction = '';
  private meldSeq = 0;

  join(user: OkeyPlayerInfo): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Cannot sit at the table while a game is in progress.' };
    }
    if (this.players.some((p) => p.userId === user.userId)) {
      return { ok: true };
    }
    const humanCount = this.players.filter((p) => !p.isBot).length;
    if (humanCount >= 4) {
      return { ok: false, error: 'Okey 101 table is full (4 players).' };
    }
    // Remove a bot if table already has 4 with bots
    if (this.players.length >= 4) {
      const botIdx = this.players.findIndex((p) => p.isBot);
      if (botIdx !== -1) this.players.splice(botIdx, 1);
    }
    this.players.push({
      ...user,
      isBot: Boolean(user.isBot),
      hand: [],
      hasOpened: false,
      openedByPairs: false,
      openedScore: 0,
      discardPile: [],
    });
    this.lastAction = `${user.displayName} joined the Okey 101 table.`;
    return { ok: true };
  }

  setAutoArrange(enabled: boolean): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Arrange mode can only be changed in the lobby.' };
    }
    this.autoArrange = Boolean(enabled);
    this.lastAction = this.autoArrange
      ? 'Auto-arrange enabled.'
      : 'Manual arrange selected.';
    return { ok: true };
  }

  leave(userId: number): { ok: boolean } {
    const idx = this.players.findIndex((p) => p.userId === userId);
    if (idx === -1) return { ok: true };
    const [removed] = this.players.splice(idx, 1);
    if (this.status === 'playing') {
      this.reset();
      this.lastAction = `${removed.displayName} left the table; game reset.`;
    } else {
      this.lastAction = `${removed.displayName} left the table.`;
    }
    return { ok: true };
  }

  start(requesterId: number): { ok: boolean; error?: string } {
    if (this.status !== 'lobby' && this.status !== 'finished') {
      return { ok: false, error: 'Game is already in progress.' };
    }
    if (!this.players.some((p) => p.userId === requesterId)) {
      return { ok: false, error: 'You must sit at the table first to start.' };
    }

    // Remove old bots then fill up to 4 seats with bots
    this.players = this.players.filter((p) => !p.isBot);
    let botNum = 0;
    while (this.players.length < 4) {
      const profile = OKEY_BOT_PROFILES[botNum % OKEY_BOT_PROFILES.length];
      botNum += 1;
      this.players.push({
        userId: -100 - botNum,
        username: profile.username,
        displayName: profile.displayName,
        avatarColor: profile.avatarColor,
        isBot: true,
        hand: [],
        hasOpened: false,
        openedByPairs: false,
        openedScore: 0,
        discardPile: [],
      });
    }

    const deck = shuffle(createOkeyDeck());
    // Pick non-false-joker as indicator
    const indIdx = deck.findIndex((t) => !t.isFalseJoker);
    const [indicator] = deck.splice(indIdx, 1);
    this.indicator = indicator;
    this.okeyColor = indicator.color as OkeyColor;
    this.okeyNumber = (indicator.number % 13) + 1;

    this.tableMelds = [];
    this.winnerId = null;
    this.loserId = null;
    this.penalties = {};
    this.settlement = null;
    this.currentTurnIndex = 0;
    this.turnPhase = 'discard'; // First player receives 22 tiles and starts by discarding or opening

    for (let i = 0; i < this.players.length; i++) {
      const count = i === 0 ? 22 : 21;
      this.players[i].hand = deck.splice(0, count);
      this.players[i].hasOpened = false;
      this.players[i].openedByPairs = false;
      this.players[i].openedScore = 0;
      this.players[i].discardPile = [];
    }

    this.drawPile = deck;
    this.status = 'playing';
    this.lastAction = `🎲 Tiles dealt! Indicator: ${this.indicator.color} ${this.indicator.number} → Okey: ${this.okeyColor} ${this.okeyNumber}. It's ${this.players[0].displayName}'s turn.`;
    return { ok: true };
  }

  drawFromPile(userId: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'No active game.' };
    const cur = this.players[this.currentTurnIndex];
    if (!cur || cur.userId !== userId) return { ok: false, error: 'It is not your turn.' };
    if (this.turnPhase !== 'draw') return { ok: false, error: 'You must discard a tile now.' };

    const tile = this.drawPile.pop();
    if (!tile) {
      this.finishGame(null);
      return { ok: true };
    }
    cur.hand.push(tile);
    this.turnPhase = 'discard';
    this.lastAction = `${cur.displayName} drew a tile from the center pile.`;
    return { ok: true };
  }

  drawFromDiscard(userId: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'No active game.' };
    const cur = this.players[this.currentTurnIndex];
    if (!cur || cur.userId !== userId) return { ok: false, error: 'It is not your turn.' };
    if (this.turnPhase !== 'draw') return { ok: false, error: 'You must discard a tile now.' };

    const prevIdx = (this.currentTurnIndex + this.players.length - 1) % this.players.length;
    const prevPlayer = this.players[prevIdx];
    const tile = prevPlayer.discardPile.pop();
    if (!tile) return { ok: false, error: 'No discard tile available on the left.' };

    cur.hand.push(tile);
    this.turnPhase = 'discard';
    this.lastAction = `${cur.displayName} took ${prevPlayer.displayName}'s discarded tile.`;
    return { ok: true };
  }

  openMelds(
    userId: number,
    groups: string[][]
  ): { ok: boolean; error?: string; totalPoints?: number } {
    if (this.status !== 'playing' || !this.okeyColor || !this.okeyNumber) {
      return { ok: false, error: 'No active game.' };
    }
    const cur = this.players[this.currentTurnIndex];
    if (!cur || cur.userId !== userId) return { ok: false, error: 'It is not your turn.' };
    if (this.turnPhase !== 'discard') {
      return { ok: false, error: 'You must draw a tile first.' };
    }
    if (!Array.isArray(groups) || groups.length === 0) {
      return { ok: false, error: 'Select at least one set/run or 5 pairs.' };
    }

    const usedIds = new Set<string>();
    const tileById = new Map(cur.hand.map((t) => [t.id, t]));
    const resolvedGroups: OkeyTile[][] = [];

    for (const grp of groups) {
      if (!Array.isArray(grp) || grp.length < 2) {
        return { ok: false, error: 'Invalid tile group.' };
      }
      const tiles: OkeyTile[] = [];
      for (const id of grp) {
        if (usedIds.has(id)) return { ok: false, error: 'The same tile cannot be used in multiple groups.' };
        const t = tileById.get(id);
        if (!t) return { ok: false, error: 'Selected tile not found in your hand.' };
        usedIds.add(id);
        tiles.push(t);
      }
      resolvedGroups.push(tiles);
    }

    // Check if opening by pairs (all groups length 2 and >= 5 pairs)
    const allPairs = resolvedGroups.every((g) => g.length === 2);
    if (allPairs) {
      if (!cur.hasOpened && resolvedGroups.length < 5) {
        return { ok: false, error: 'At least 5 pairs are required to open by pairs.' };
      }
      for (const g of resolvedGroups) {
        if (!validateOkeyPair(g, this.okeyColor, this.okeyNumber)) {
          return { ok: false, error: 'One of the selected pairs is invalid.' };
        }
      }
      for (const g of resolvedGroups) {
        this.tableMelds.push({
          id: `m_${++this.meldSeq}`,
          ownerId: cur.userId,
          ownerName: cur.displayName,
          type: 'pair',
          tiles: g,
          points: 0,
        });
      }
      cur.hand = cur.hand.filter((t) => !usedIds.has(t.id));
      cur.hasOpened = true;
      cur.openedByPairs = true;
      this.lastAction = `✨ ${cur.displayName} opened with ${resolvedGroups.length} pairs!`;
      if (cur.hand.length === 0) this.finishGame(cur.userId);
      return { ok: true, totalPoints: 0 };
    }

    // Otherwise validate all groups as runs/sets
    let totalPoints = 0;
    const validated: Array<{ type: 'run' | 'set'; ordered: OkeyTile[]; points: number }> = [];
    for (const g of resolvedGroups) {
      const check = validateOkeyMeld(g, this.okeyColor, this.okeyNumber);
      if (!check.valid) {
        return { ok: false, error: 'One of the groups is not a valid set or run.' };
      }
      totalPoints += check.points;
      validated.push({ type: check.type, ordered: check.ordered, points: check.points });
    }

    if (!cur.hasOpened && totalPoints < 101) {
      return {
        ok: false,
        error: `At least 101 points are required for your initial meld (current: ${totalPoints} pts).`,
      };
    }

    for (const v of validated) {
      this.tableMelds.push({
        id: `m_${++this.meldSeq}`,
        ownerId: cur.userId,
        ownerName: cur.displayName,
        type: v.type,
        tiles: v.ordered,
        points: v.points,
      });
    }
    cur.hand = cur.hand.filter((t) => !usedIds.has(t.id));
    const wasFirstOpen = !cur.hasOpened;
    cur.hasOpened = true;
    cur.openedScore += totalPoints;
    this.lastAction = wasFirstOpen
      ? `🔥 ${cur.displayName} opened with ${totalPoints} points!`
      : `✨ ${cur.displayName} laid down melds worth +${totalPoints} points.`;

    if (cur.hand.length === 0) {
      this.finishGame(cur.userId);
    }
    return { ok: true, totalPoints };
  }

  layoffTile(userId: number, tileId: string, meldId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing' || !this.okeyColor || !this.okeyNumber) {
      return { ok: false, error: 'No active game.' };
    }
    const cur = this.players[this.currentTurnIndex];
    if (!cur || cur.userId !== userId) return { ok: false, error: 'It is not your turn.' };
    if (this.turnPhase !== 'discard') return { ok: false, error: 'You must draw a tile first.' };
    if (!cur.hasOpened) return { ok: false, error: 'You must open your hand before laying off tiles.' };

    const tileIdx = cur.hand.findIndex((t) => t.id === tileId);
    if (tileIdx === -1) return { ok: false, error: 'Tile is not in your hand.' };

    const meld = this.tableMelds.find((m) => m.id === meldId);
    if (!meld || meld.type === 'pair') {
      return { ok: false, error: 'Cannot lay off tiles onto this meld.' };
    }

    const candidate = [...meld.tiles, cur.hand[tileIdx]];
    const check = validateOkeyMeld(candidate, this.okeyColor, this.okeyNumber);
    if (!check.valid) {
      return { ok: false, error: 'This tile does not fit the selected meld.' };
    }

    meld.tiles = check.ordered;
    meld.points = check.points;
    cur.hand.splice(tileIdx, 1);
    this.lastAction = `🧩 ${cur.displayName} laid off a tile onto the table!`;

    if (cur.hand.length === 0) {
      this.finishGame(cur.userId);
    }
    return { ok: true };
  }

  discardTile(userId: number, tileId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'No active game.' };
    const cur = this.players[this.currentTurnIndex];
    if (!cur || cur.userId !== userId) return { ok: false, error: 'It is not your turn.' };
    if (this.turnPhase !== 'discard') return { ok: false, error: 'You must draw a tile first.' };

    const idx = cur.hand.findIndex((t) => t.id === tileId);
    if (idx === -1) return { ok: false, error: 'Tile is not in your hand.' };

    const [discarded] = cur.hand.splice(idx, 1);
    cur.discardPile.push(discarded);

    if (cur.hand.length === 0) {
      this.finishGame(cur.userId);
      return { ok: true };
    }

    if (this.drawPile.length === 0) {
      this.finishGame(null);
      return { ok: true };
    }

    this.currentTurnIndex = (this.currentTurnIndex + 1) % this.players.length;
    this.turnPhase = 'draw';
    this.lastAction = `${cur.displayName} discarded a tile. It's ${this.players[this.currentTurnIndex].displayName}'s turn.`;
    return { ok: true };
  }

  isCurrentTurnBot(): boolean {
    if (this.status !== 'playing') return false;
    return Boolean(this.players[this.currentTurnIndex]?.isBot);
  }

  playBotTurn(): { ok: boolean; finished?: boolean } {
    if (!this.isCurrentTurnBot() || !this.okeyColor || !this.okeyNumber) {
      return { ok: false };
    }
    const bot = this.players[this.currentTurnIndex];

    // 1. Draw phase: draw from center pile
    if (this.turnPhase === 'draw') {
      const dr = this.drawFromPile(bot.userId);
      if (!dr.ok || this.status !== 'playing') {
        return { ok: true, finished: this.status === 'finished' };
      }
    }

    // 2. Greedy meld finder (runs & sets) for honest rule-abiding bot play
    const foundGroups = this.findBotMelds(bot.hand);
    if (foundGroups.length > 0) {
      const totalPts = foundGroups.reduce((acc, g) => acc + g.points, 0);
      if (bot.hasOpened || totalPts >= 101) {
        // Keep at least 1 tile to discard if possible (or finish directly)
        this.openMelds(
          bot.userId,
          foundGroups.map((g) => g.tiles.map((t) => t.id))
        );
        if (this.status !== 'playing') {
          return { ok: true, finished: true };
        }
      }
    }

    // 3. If bot has opened, try laying off any fitting tiles onto tableMelds
    if (bot.hasOpened && bot.hand.length > 1) {
      for (const tile of [...bot.hand]) {
        if (bot.hand.length <= 1) break;
        for (const meld of this.tableMelds) {
          if (meld.type === 'pair') continue;
          const res = this.layoffTile(bot.userId, tile.id, meld.id);
          if (res.ok) break;
        }
      }
    }

    if (this.status !== 'playing' || bot.hand.length === 0) {
      return { ok: true, finished: this.status === 'finished' };
    }

    // 4. Discard highest isolated non-okey tile
    const candidates = [...bot.hand].sort((a, b) => {
      const aOkey = isActualOkey(a, this.okeyColor!, this.okeyNumber!) ? -100 : a.number;
      const bOkey = isActualOkey(b, this.okeyColor!, this.okeyNumber!) ? -100 : b.number;
      return bOkey - aOkey;
    });
    this.discardTile(bot.userId, candidates[0].id);
    return { ok: true, finished: (this.status as string) === 'finished' };
  }

  private findBotMelds(hand: OkeyTile[]): Array<{ tiles: OkeyTile[]; points: number }> {
    if (!this.okeyColor || !this.okeyNumber) return [];
    const remaining = [...hand];
    const result: Array<{ tiles: OkeyTile[]; points: number }> = [];

    // Find runs per color
    for (const color of OKEY_COLORS) {
      const sameColor = remaining
        .filter((t) => !t.isFalseJoker && !isActualOkey(t, this.okeyColor!, this.okeyNumber!) && t.color === color)
        .sort((a, b) => a.number - b.number);

      // Deduplicate by number for run scan
      const byNum = new Map<number, OkeyTile>();
      for (const t of sameColor) {
        if (!byNum.has(t.number)) byNum.set(t.number, t);
      }
      const uniqueNums = Array.from(byNum.keys()).sort((a, b) => a - b);
      let run: OkeyTile[] = [];
      for (let i = 0; i < uniqueNums.length; i++) {
        const t = byNum.get(uniqueNums[i])!;
        if (run.length === 0 || uniqueNums[i] === uniqueNums[i - 1] + 1) {
          run.push(t);
        } else {
          if (run.length >= 3) {
            const chk = validateOkeyMeld(run, this.okeyColor, this.okeyNumber);
            if (chk.valid) {
              result.push({ tiles: chk.ordered, points: chk.points });
              for (const rt of run) {
                const ri = remaining.findIndex((x) => x.id === rt.id);
                if (ri !== -1) remaining.splice(ri, 1);
              }
            }
          }
          run = [t];
        }
      }
      if (run.length >= 3) {
        const chk = validateOkeyMeld(run, this.okeyColor, this.okeyNumber);
        if (chk.valid) {
          result.push({ tiles: chk.ordered, points: chk.points });
          for (const rt of run) {
            const ri = remaining.findIndex((x) => x.id === rt.id);
            if (ri !== -1) remaining.splice(ri, 1);
          }
        }
      }
    }

    // Find sets by number
    for (let num = 13; num >= 1; num--) {
      const byColor = new Map<OkeyColor, OkeyTile>();
      for (const t of remaining) {
        if (!t.isFalseJoker && !isActualOkey(t, this.okeyColor, this.okeyNumber) && t.number === num) {
          const c = t.color as OkeyColor;
          if (!byColor.has(c)) byColor.set(c, t);
        }
      }
      if (byColor.size >= 3) {
        const setTiles = Array.from(byColor.values());
        const chk = validateOkeyMeld(setTiles, this.okeyColor, this.okeyNumber);
        if (chk.valid) {
          result.push({ tiles: chk.ordered, points: chk.points });
          for (const st of setTiles) {
            const ri = remaining.findIndex((x) => x.id === st.id);
            if (ri !== -1) remaining.splice(ri, 1);
          }
        }
      }
    }

    return result;
  }

  private finishGame(directWinnerId: number | null): void {
    this.status = 'finished';
    this.penalties = {};
    for (const p of this.players) {
      this.penalties[p.userId] =
        directWinnerId === p.userId
          ? 0
          : calculateHandPenalty(p, this.okeyColor!, this.okeyNumber!);
    }

    // Winner: direct finisher or lowest penalty
    let winner =
      directWinnerId !== null
        ? this.players.find((p) => p.userId === directWinnerId) ?? null
        : null;
    if (!winner) {
      winner = [...this.players].sort(
        (a, b) => (this.penalties[a.userId] ?? 0) - (this.penalties[b.userId] ?? 0)
      )[0] ?? null;
    }
    this.winnerId = winner ? winner.userId : null;

    // Loser: highest penalty among non-winners
    const losers = this.players
      .filter((p) => p.userId !== this.winnerId)
      .sort((a, b) => (this.penalties[b.userId] ?? 0) - (this.penalties[a.userId] ?? 0));
    this.loserId = losers[0]?.userId ?? null;

    this.lastAction = winner
      ? `🎉 ${winner.displayName} won Okey 101!`
      : 'Game over!';
  }

  reset(): void {
    this.status = 'lobby';
    this.players = this.players.filter((p) => !p.isBot);
    for (const p of this.players) {
      p.hand = [];
      p.hasOpened = false;
      p.openedByPairs = false;
      p.openedScore = 0;
      p.discardPile = [];
    }
    this.drawPile = [];
    this.indicator = null;
    this.okeyColor = null;
    this.okeyNumber = null;
    this.tableMelds = [];
    this.currentTurnIndex = 0;
    this.turnPhase = 'discard';
    this.winnerId = null;
    this.loserId = null;
    this.penalties = {};
    this.settlement = null;
    this.lastAction = 'Okey 101 table reset.';
  }

  getPublicStateFor(userId: number): Okey101PublicState {
    const me = this.players.find((p) => p.userId === userId);
    const cur = this.status === 'playing' ? this.players[this.currentTurnIndex] : undefined;

    return {
      status: this.status,
      autoArrange: this.autoArrange,
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarColor: p.avatarColor,
        isBot: Boolean(p.isBot),
        tileCount: p.hand.length,
        hasOpened: p.hasOpened,
        openedByPairs: p.openedByPairs,
        openedScore: p.openedScore,
        lastDiscard:
          p.discardPile.length > 0 ? p.discardPile[p.discardPile.length - 1] : null,
      })),
      myHand: me ? [...me.hand] : [],
      indicator: this.indicator,
      okeyColor: this.okeyColor,
      okeyNumber: this.okeyNumber,
      drawPileCount: this.drawPile.length,
      tableMelds: this.tableMelds.map((m) => ({ ...m, tiles: [...m.tiles] })),
      currentTurnIndex: this.currentTurnIndex,
      currentTurnUserId: cur ? cur.userId : null,
      turnPhase: this.turnPhase,
      winnerId: this.winnerId,
      loserId: this.loserId,
      penalties: { ...this.penalties },
      settlement: this.settlement ? { ...this.settlement } : null,
      lastAction: this.lastAction,
    };
  }
}
