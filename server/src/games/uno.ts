import crypto from 'node:crypto';

export type UnoColor = 'red' | 'blue' | 'green' | 'yellow';
export type UnoCardColor = UnoColor | 'wild';
export type UnoValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  value: UnoValue;
}

export interface UnoPlayerInfo {
  userId: number;
  username: string;
  displayName: string;
  avatarColor: string;
  isBot?: boolean;
}

export interface UnoPlayer extends UnoPlayerInfo {
  hand: UnoCard[];
  saidUno: boolean;
}

export interface UnoPublicPlayer extends UnoPlayerInfo {
  cardCount: number;
  saidUno: boolean;
}

export interface UnoSettlement {
  winnerId: number;
  winnerName: string;
  winnerReward: number;
  winnerNewBalance: number;
  loserId: number | null;
  loserName: string | null;
  tabPaid: number;
  loserNewBalance: number | null;
  tabSummary: string;
}

export interface UnoPublicState {
  status: 'lobby' | 'playing' | 'finished';
  players: UnoPublicPlayer[];
  myHand: UnoCard[];
  stacking: boolean;
  direction: 1 | -1;
  currentTurnIndex: number;
  currentTurnUserId: number | null;
  activeColor: UnoColor;
  topCard: UnoCard | null;
  discardHistory: UnoCard[];
  lastPlayedBy: number | null;
  drawPileCount: number;
  pendingDraw: number;
  winnerId: number | null;
  loserId: number | null;
  handScores: Record<number, number>;
  settlement: UnoSettlement | null;
  lastAction: string;
}

export function calculateUnoCardPoints(card: UnoCard): number {
  if (card.value === 'wild' || card.value === 'wild4') return 50;
  if (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') return 20;
  return Number(card.value) || 0;
}

export function calculateHandPoints(hand: UnoCard[]): number {
  let total = 0;
  for (const c of hand) total += calculateUnoCardPoints(c);
  return total;
}

export const UNO_COLORS: readonly UnoColor[] = ['red', 'blue', 'green', 'yellow'];
const NUMBER_VALUES: readonly UnoValue[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function isValidUnoColor(val: unknown): val is UnoColor {
  return typeof val === 'string' && UNO_COLORS.includes(val as UnoColor);
}

export function createUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  const pushCard = (color: UnoCardColor, value: UnoValue) => {
    deck.push({ id: `c_${++seq}_${crypto.randomBytes(2).toString('hex')}`, color, value });
  };

  for (const color of UNO_COLORS) {
    pushCard(color, '0');
    const doubled: UnoValue[] = [
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      'skip',
      'reverse',
      'draw2',
    ];
    for (const val of doubled) {
      pushCard(color, val);
      pushCard(color, val);
    }
  }

  for (let i = 0; i < 4; i++) {
    pushCard('wild', 'wild');
    pushCard('wild', 'wild4');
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

const UNO_BOT_PROFILES = [
  { username: 'bot_osman', displayName: 'Barista Osman (Bot)', avatarColor: '#D97706' },
  { username: 'bot_huseyin', displayName: 'Tea Master Huseyin (Bot)', avatarColor: '#059669' },
  { username: 'bot_kemal', displayName: 'Master Kemal (Bot)', avatarColor: '#2563EB' },
  { username: 'bot_mehmet', displayName: 'Uncle Mehmet (Bot)', avatarColor: '#9333EA' },
  { username: 'bot_ali', displayName: 'Chef Ali (Bot)', avatarColor: '#DC2626' },
];

export class UnoGame {
  status: 'lobby' | 'playing' | 'finished' = 'lobby';
  players: UnoPlayer[] = [];
  stacking = false;
  direction: 1 | -1 = 1;
  currentTurnIndex = 0;
  activeColor: UnoColor = 'red';
  discardPile: UnoCard[] = [];
  drawPile: UnoCard[] = [];
  pendingDraw = 0;
  winnerId: number | null = null;
  loserId: number | null = null;
  lastPlayedBy: number | null = null;
  handScores: Record<number, number> = {};
  settlement: UnoSettlement | null = null;
  lastAction = '';

  join(user: UnoPlayerInfo): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Cannot join while a game is in progress.' };
    }
    if (this.players.some((p) => p.userId === user.userId)) {
      return { ok: true };
    }
    if (this.players.length >= 6) {
      return { ok: false, error: 'Room is full (max 6 players).' };
    }
    this.players.push({
      ...user,
      hand: [],
      saidUno: false,
    });
    this.lastAction = `${user.displayName} joined the lobby.`;
    return { ok: true };
  }

  addBot(): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Cannot add a bot while a game is in progress.' };
    }
    if (this.players.length >= 6) {
      return { ok: false, error: 'Room is full (max 6 players).' };
    }
    const existingBotIds = new Set(this.players.filter((p) => p.isBot).map((p) => p.userId));
    let botId = -1;
    while (existingBotIds.has(botId)) botId -= 1;
    const profile = UNO_BOT_PROFILES[(Math.abs(botId) - 1) % UNO_BOT_PROFILES.length];
    this.players.push({
      userId: botId,
      username: profile.username,
      displayName: profile.displayName,
      avatarColor: profile.avatarColor,
      isBot: true,
      hand: [],
      saidUno: false,
    });
    this.lastAction = `🤖 ${profile.displayName} sat at the table.`;
    return { ok: true };
  }

  removeBot(): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Cannot remove a bot while a game is in progress.' };
    }
    for (let i = this.players.length - 1; i >= 0; i--) {
      if (this.players[i].isBot) {
        const [removed] = this.players.splice(i, 1);
        this.lastAction = `🤖 ${removed.displayName} left the table.`;
        return { ok: true };
      }
    }
    return { ok: false, error: 'No bot to remove.' };
  }

  isCurrentTurnBot(): boolean {
    if (this.status !== 'playing') return false;
    return Boolean(this.players[this.currentTurnIndex]?.isBot);
  }

  playBotTurn(): { ok: boolean; finished?: boolean } {
    if (!this.isCurrentTurnBot()) return { ok: false };
    const bot = this.players[this.currentTurnIndex];
    const topCard = this.getTopCard();
    if (!topCard) return { ok: false };

    const playable = bot.hand.filter((card) => {
      if (this.pendingDraw > 0) {
        if (!this.stacking) return false;
        if (topCard.value === 'draw2') return card.value === 'draw2' || card.value === 'wild4';
        if (topCard.value === 'wild4') return card.value === 'wild4';
        return false;
      }
      return card.color === 'wild' || card.color === this.activeColor || card.value === topCard.value;
    });

    if (playable.length === 0) {
      const dr = this.drawCard(bot.userId);
      return { ok: dr.ok, finished: false };
    }

    // Prefer colored card over wild when possible
    const chosen = playable.find((c) => c.color !== 'wild') ?? playable[0];
    let chosenColor: UnoColor | undefined;
    if (chosen.color === 'wild') {
      const counts: Record<UnoColor, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
      for (const c of bot.hand) {
        if (c.color !== 'wild' && c.id !== chosen.id) counts[c.color] += 1;
      }
      chosenColor = (UNO_COLORS.slice().sort((a, b) => counts[b] - counts[a])[0]) ?? 'red';
    }

    if (bot.hand.length === 2) {
      this.callUno(bot.userId);
    }

    const res = this.playCard(bot.userId, chosen.id, chosenColor);
    return { ok: res.ok, finished: this.status === 'finished' };
  }

  leave(userId: number): { ok: boolean } {
    const idx = this.players.findIndex((p) => p.userId === userId);
    if (idx === -1) return { ok: true };

    const [removed] = this.players.splice(idx, 1);

    if (this.status === 'playing') {
      if (removed.hand.length > 0) {
        this.drawPile.push(...removed.hand);
        shuffle(this.drawPile);
      }

      if (this.players.length < 2) {
        if (this.players.length === 1) {
          this.status = 'finished';
          this.winnerId = this.players[0].userId;
          this.lastAction = `${removed.displayName} left. ${this.players[0].displayName} won!`;
        } else {
          this.reset();
        }
        return { ok: true };
      }

      if (idx < this.currentTurnIndex) {
        this.currentTurnIndex -= 1;
      } else if (this.currentTurnIndex >= this.players.length) {
        this.currentTurnIndex = 0;
      }
      this.lastAction = `${removed.displayName} left the game.`;
    } else {
      this.lastAction = `${removed.displayName} left the lobby.`;
    }

    return { ok: true };
  }

  setStacking(enabled: boolean): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Stacking can only be changed in the lobby.' };
    }
    this.stacking = Boolean(enabled);
    this.lastAction = this.stacking
      ? '+2/+4 stacking enabled.'
      : '+2/+4 stacking disabled.';
    return { ok: true };
  }

  start(requesterId: number): { ok: boolean; error?: string } {
    if (this.status !== 'lobby' && this.status !== 'finished') {
      return { ok: false, error: 'Game has already started.' };
    }
    if (!this.players.some((p) => p.userId === requesterId)) {
      return { ok: false, error: 'You must be in the lobby to start.' };
    }
    if (this.players.length < 2 || this.players.length > 6) {
      return { ok: false, error: 'UNO requires 2–6 players.' };
    }

    this.drawPile = shuffle(createUnoDeck());
    this.discardPile = [];
    this.direction = 1;
    this.currentTurnIndex = 0;
    this.pendingDraw = 0;
    this.winnerId = null;

    for (const p of this.players) {
      p.hand = [];
      p.saidUno = false;
      for (let i = 0; i < 7; i++) {
        const card = this.drawPile.pop();
        if (card) p.hand.push(card);
      }
    }

    // Flip a valid starting number card (0-9) so turn 0 starts fairly
    let startIdx = this.drawPile.findIndex(
      (c) => c.color !== 'wild' && NUMBER_VALUES.includes(c.value)
    );
    if (startIdx === -1) {
      startIdx = this.drawPile.findIndex((c) => c.value !== 'wild4');
    }
    const [firstCard] = this.drawPile.splice(startIdx >= 0 ? startIdx : 0, 1);
    this.discardPile.push(firstCard);
    this.activeColor = firstCard.color === 'wild' ? 'red' : firstCard.color;
    this.status = 'playing';
    this.lastAction = `Game started! It's ${this.players[0].displayName}'s turn.`;
    return { ok: true };
  }

  private drawOneFromPile(): UnoCard | null {
    if (this.drawPile.length === 0) {
      if (this.discardPile.length <= 1) return null;
      const top = this.discardPile.pop()!;
      this.drawPile = shuffle(this.discardPile);
      this.discardPile = [top];
    }
    return this.drawPile.pop() ?? null;
  }

  private advanceTurn(steps = 1): void {
    const n = this.players.length;
    if (n === 0) return;
    this.currentTurnIndex = (((this.currentTurnIndex + this.direction * steps) % n) + n) % n;
  }

  private getTopCard(): UnoCard | null {
    return this.discardPile.length > 0
      ? this.discardPile[this.discardPile.length - 1]
      : null;
  }

  playCard(
    userId: number,
    cardId: string,
    chosenColor?: UnoColor
  ): { ok: boolean; error?: string } {
    if (this.status !== 'playing') {
      return { ok: false, error: 'No active game.' };
    }
    const currentPlayer = this.players[this.currentTurnIndex];
    if (!currentPlayer || currentPlayer.userId !== userId) {
      return { ok: false, error: 'It is not your turn.' };
    }

    const cardIdx = currentPlayer.hand.findIndex((c) => c.id === cardId);
    if (cardIdx === -1) {
      return { ok: false, error: 'Card is not in your hand.' };
    }

    const card = currentPlayer.hand[cardIdx];
    const topCard = this.getTopCard();
    if (!topCard) {
      return { ok: false, error: 'Top discard card not found.' };
    }

    if (this.pendingDraw > 0) {
      if (!this.stacking) {
        return { ok: false, error: 'You must draw the penalty cards first.' };
      }
      const canStack =
        (topCard.value === 'draw2' && (card.value === 'draw2' || card.value === 'wild4')) ||
        (topCard.value === 'wild4' && card.value === 'wild4');
      if (!canStack) {
        return { ok: false, error: 'Cannot stack penalty with this card.' };
      }
    } else {
      const matches =
        card.color === 'wild' ||
        card.color === this.activeColor ||
        card.value === topCard.value;
      if (!matches) {
        return { ok: false, error: 'This card cannot be played.' };
      }
    }

    if (card.color === 'wild') {
      if (!isValidUnoColor(chosenColor)) {
        return { ok: false, error: 'You must choose a valid color for a Wild card.' };
      }
    }

    currentPlayer.hand.splice(cardIdx, 1);
    this.discardPile.push(card);
    this.lastPlayedBy = currentPlayer.userId;
    this.activeColor = card.color === 'wild' ? chosenColor! : card.color;

    if (currentPlayer.hand.length === 0) {
      this.status = 'finished';
      this.winnerId = currentPlayer.userId;
      this.pendingDraw = 0;
      this.handScores = {};
      let worstPlayer: UnoPlayer | null = null;
      let worstPoints = -1;
      for (const p of this.players) {
        const pts = calculateHandPoints(p.hand);
        this.handScores[p.userId] = pts;
        if (p.userId !== currentPlayer.userId) {
          if (
            !worstPlayer ||
            pts > worstPoints ||
            (pts === worstPoints && p.hand.length > worstPlayer.hand.length)
          ) {
            worstPlayer = p;
            worstPoints = pts;
          }
        }
      }
      this.loserId = worstPlayer ? worstPlayer.userId : null;
      this.lastAction = `🎉 ${currentPlayer.displayName} won UNO!`;
      return { ok: true };
    }

    if (currentPlayer.hand.length > 1) {
      currentPlayer.saidUno = false;
    }

    if (card.value === 'reverse') {
      if (this.players.length === 2) {
        this.advanceTurn(2);
        this.lastAction = `${currentPlayer.displayName} played Reverse (acts as Skip with 2 players!).`;
      } else {
        this.direction = (this.direction * -1) as 1 | -1;
        this.advanceTurn(1);
        this.lastAction = `${currentPlayer.displayName} reversed direction!`;
      }
    } else if (card.value === 'skip') {
      this.advanceTurn(2);
      this.lastAction = `${currentPlayer.displayName} skipped the next player!`;
    } else if (card.value === 'draw2') {
      this.pendingDraw += 2;
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} played +2 (pending: +${this.pendingDraw}).`;
    } else if (card.value === 'wild4') {
      this.pendingDraw += 4;
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} played +4 (${this.activeColor}, pending: +${this.pendingDraw}).`;
    } else if (card.value === 'wild') {
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} played Wild (${this.activeColor}).`;
    } else {
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} played ${card.color} ${card.value}.`;
    }

    return { ok: true };
  }

  drawCard(userId: number): { ok: boolean; error?: string; drawn?: UnoCard[] } {
    if (this.status !== 'playing') {
      return { ok: false, error: 'No active game.' };
    }
    const currentPlayer = this.players[this.currentTurnIndex];
    if (!currentPlayer || currentPlayer.userId !== userId) {
      return { ok: false, error: 'It is not your turn.' };
    }

    const count = this.pendingDraw > 0 ? this.pendingDraw : 1;
    const drawn: UnoCard[] = [];
    for (let i = 0; i < count; i++) {
      const card = this.drawOneFromPile();
      if (card) {
        currentPlayer.hand.push(card);
        drawn.push(card);
      }
    }

    this.pendingDraw = 0;
    currentPlayer.saidUno = false;
    this.advanceTurn(1);
    this.lastAction = `${currentPlayer.displayName} drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}.`;
    return { ok: true, drawn };
  }

  callUno(userId: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') {
      return { ok: false, error: 'No active game.' };
    }
    const player = this.players.find((p) => p.userId === userId);
    if (!player) {
      return { ok: false, error: 'Player not found.' };
    }
    if (player.hand.length > 2) {
      return { ok: false, error: 'You must have 1 or 2 cards to call UNO.' };
    }
    player.saidUno = true;
    this.lastAction = `🔥 ${player.displayName} called UNO!`;
    return { ok: true };
  }

  catchUno(catcherId: number, targetUserId: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') {
      return { ok: false, error: 'No active game.' };
    }
    if (catcherId === targetUserId) {
      return { ok: false, error: 'You cannot catch yourself.' };
    }
    const catcher = this.players.find((p) => p.userId === catcherId);
    const target = this.players.find((p) => p.userId === targetUserId);
    if (!catcher || !target) {
      return { ok: false, error: 'Player not found.' };
    }
    if (target.hand.length !== 1 || target.saidUno) {
      return { ok: false, error: 'This player cannot be caught.' };
    }

    for (let i = 0; i < 2; i++) {
      const c = this.drawOneFromPile();
      if (c) target.hand.push(c);
    }
    target.saidUno = false;
    this.lastAction = `🚨 ${catcher.displayName} caught ${target.displayName} not calling UNO (+2)!`;
    return { ok: true };
  }

  reset(): void {
    this.status = 'lobby';
    this.direction = 1;
    this.currentTurnIndex = 0;
    this.activeColor = 'red';
    this.discardPile = [];
    this.drawPile = [];
    this.pendingDraw = 0;
    this.winnerId = null;
    this.loserId = null;
    this.lastPlayedBy = null;
    this.handScores = {};
    this.settlement = null;
    for (const p of this.players) {
      p.hand = [];
      p.saidUno = false;
    }
    this.lastAction = 'Game reset.';
  }

  getPublicStateFor(userId: number): UnoPublicState {
    const me = this.players.find((p) => p.userId === userId);
    const current =
      this.status === 'playing' ? this.players[this.currentTurnIndex] : undefined;

    return {
      status: this.status,
      players: this.players.map((p) => ({
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        avatarColor: p.avatarColor,
        isBot: Boolean(p.isBot),
        cardCount: p.hand.length,
        saidUno: p.saidUno,
      })),
      myHand: me ? [...me.hand] : [],
      stacking: this.stacking,
      direction: this.direction,
      currentTurnIndex: this.currentTurnIndex,
      currentTurnUserId: current ? current.userId : null,
      activeColor: this.activeColor,
      topCard: this.getTopCard(),
      discardHistory: this.discardPile.slice(-5),
      lastPlayedBy: this.lastPlayedBy,
      drawPileCount: this.drawPile.length,
      pendingDraw: this.pendingDraw,
      winnerId: this.winnerId,
      loserId: this.loserId,
      handScores: { ...this.handScores },
      settlement: this.settlement ? { ...this.settlement } : null,
      lastAction: this.lastAction,
    };
  }
}
