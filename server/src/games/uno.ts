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
}

export interface UnoPlayer extends UnoPlayerInfo {
  hand: UnoCard[];
  saidUno: boolean;
}

export interface UnoPublicPlayer extends UnoPlayerInfo {
  cardCount: number;
  saidUno: boolean;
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
  drawPileCount: number;
  pendingDraw: number;
  winnerId: number | null;
  lastAction: string;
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
  lastAction = '';

  join(user: UnoPlayerInfo): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Oyun devam ederken katılamazsınız.' };
    }
    if (this.players.some((p) => p.userId === user.userId)) {
      return { ok: true };
    }
    if (this.players.length >= 6) {
      return { ok: false, error: 'Oda dolu (en fazla 6 oyuncu).' };
    }
    this.players.push({
      ...user,
      hand: [],
      saidUno: false,
    });
    this.lastAction = `${user.displayName} lobiye katıldı.`;
    return { ok: true };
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
          this.lastAction = `${removed.displayName} ayrıldı. ${this.players[0].displayName} kazandı!`;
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
      this.lastAction = `${removed.displayName} oyundan ayrıldı.`;
    } else {
      this.lastAction = `${removed.displayName} lobiden ayrıldı.`;
    }

    return { ok: true };
  }

  setStacking(enabled: boolean): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Katlama ayarı sadece lobide değiştirilebilir.' };
    }
    this.stacking = Boolean(enabled);
    this.lastAction = this.stacking
      ? '+2/+4 katlama açıldı.'
      : '+2/+4 katlama kapatıldı.';
    return { ok: true };
  }

  start(requesterId: number): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') {
      return { ok: false, error: 'Oyun zaten başlamış.' };
    }
    if (!this.players.some((p) => p.userId === requesterId)) {
      return { ok: false, error: 'Başlatmak için lobide olmalısınız.' };
    }
    if (this.players.length < 2 || this.players.length > 6) {
      return { ok: false, error: 'UNO için 2–6 oyuncu gereklidir.' };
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
    this.lastAction = `Oyun başladı! Sıra ${this.players[0].displayName} oyuncusunda.`;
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
      return { ok: false, error: 'Aktif oyun yok.' };
    }
    const currentPlayer = this.players[this.currentTurnIndex];
    if (!currentPlayer || currentPlayer.userId !== userId) {
      return { ok: false, error: 'Sıra sizde değil.' };
    }

    const cardIdx = currentPlayer.hand.findIndex((c) => c.id === cardId);
    if (cardIdx === -1) {
      return { ok: false, error: 'Kart elinizde değil.' };
    }

    const card = currentPlayer.hand[cardIdx];
    const topCard = this.getTopCard();
    if (!topCard) {
      return { ok: false, error: 'Masa kartı bulunamadı.' };
    }

    if (this.pendingDraw > 0) {
      if (!this.stacking) {
        return { ok: false, error: 'Önce ceza kartlarını çekmelisiniz.' };
      }
      const canStack =
        (topCard.value === 'draw2' && (card.value === 'draw2' || card.value === 'wild4')) ||
        (topCard.value === 'wild4' && card.value === 'wild4');
      if (!canStack) {
        return { ok: false, error: 'Bu kartla ceza katlanamaz.' };
      }
    } else {
      const matches =
        card.color === 'wild' ||
        card.color === this.activeColor ||
        card.value === topCard.value;
      if (!matches) {
        return { ok: false, error: 'Bu kart oynanamaz.' };
      }
    }

    if (card.color === 'wild') {
      if (!isValidUnoColor(chosenColor)) {
        return { ok: false, error: 'Joker için geçerli bir renk seçmelisiniz.' };
      }
    }

    currentPlayer.hand.splice(cardIdx, 1);
    this.discardPile.push(card);
    this.activeColor = card.color === 'wild' ? chosenColor! : card.color;

    if (currentPlayer.hand.length === 0) {
      this.status = 'finished';
      this.winnerId = currentPlayer.userId;
      this.pendingDraw = 0;
      this.lastAction = `🎉 ${currentPlayer.displayName} UNO'yu kazandı!`;
      return { ok: true };
    }

    if (currentPlayer.hand.length > 1) {
      currentPlayer.saidUno = false;
    }

    if (card.value === 'reverse') {
      if (this.players.length === 2) {
        this.advanceTurn(2);
        this.lastAction = `${currentPlayer.displayName} Yön Değiştir oynadı (2 kişide Pas!).`;
      } else {
        this.direction = (this.direction * -1) as 1 | -1;
        this.advanceTurn(1);
        this.lastAction = `${currentPlayer.displayName} yönü değiştirdi!`;
      }
    } else if (card.value === 'skip') {
      this.advanceTurn(2);
      this.lastAction = `${currentPlayer.displayName} sıradaki oyuncuyu atladı!`;
    } else if (card.value === 'draw2') {
      this.pendingDraw += 2;
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} +2 oynadı (bekleyen: +${this.pendingDraw}).`;
    } else if (card.value === 'wild4') {
      this.pendingDraw += 4;
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} +4 oynadı (${this.activeColor}, bekleyen: +${this.pendingDraw}).`;
    } else if (card.value === 'wild') {
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} Joker oynadı (${this.activeColor}).`;
    } else {
      this.advanceTurn(1);
      this.lastAction = `${currentPlayer.displayName} ${card.color} ${card.value} oynadı.`;
    }

    return { ok: true };
  }

  drawCard(userId: number): { ok: boolean; error?: string; drawn?: UnoCard[] } {
    if (this.status !== 'playing') {
      return { ok: false, error: 'Aktif oyun yok.' };
    }
    const currentPlayer = this.players[this.currentTurnIndex];
    if (!currentPlayer || currentPlayer.userId !== userId) {
      return { ok: false, error: 'Sıra sizde değil.' };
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
    this.lastAction = `${currentPlayer.displayName} ${drawn.length} kart çekti.`;
    return { ok: true, drawn };
  }

  callUno(userId: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') {
      return { ok: false, error: 'Aktif oyun yok.' };
    }
    const player = this.players.find((p) => p.userId === userId);
    if (!player) {
      return { ok: false, error: 'Oyuncu bulunamadı.' };
    }
    if (player.hand.length > 2) {
      return { ok: false, error: 'UNO demek için 1 veya 2 kartınız olmalı.' };
    }
    player.saidUno = true;
    this.lastAction = `🔥 ${player.displayName} UNO dedi!`;
    return { ok: true };
  }

  catchUno(catcherId: number, targetUserId: number): { ok: boolean; error?: string } {
    if (this.status !== 'playing') {
      return { ok: false, error: 'Aktif oyun yok.' };
    }
    if (catcherId === targetUserId) {
      return { ok: false, error: 'Kendinizi yakalayamazsınız.' };
    }
    const catcher = this.players.find((p) => p.userId === catcherId);
    const target = this.players.find((p) => p.userId === targetUserId);
    if (!catcher || !target) {
      return { ok: false, error: 'Oyuncu bulunamadı.' };
    }
    if (target.hand.length !== 1 || target.saidUno) {
      return { ok: false, error: 'Bu oyuncu yakalanamaz.' };
    }

    for (let i = 0; i < 2; i++) {
      const c = this.drawOneFromPile();
      if (c) target.hand.push(c);
    }
    target.saidUno = false;
    this.lastAction = `🚨 ${catcher.displayName}, ${target.displayName} oyuncusunu UNO demeden yakaladı (+2)!`;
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
    for (const p of this.players) {
      p.hand = [];
      p.saidUno = false;
    }
    this.lastAction = 'Oyun sıfırlandı.';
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
      drawPileCount: this.drawPile.length,
      pendingDraw: this.pendingDraw,
      winnerId: this.winnerId,
      lastAction: this.lastAction,
    };
  }
}
