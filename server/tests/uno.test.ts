import { describe, expect, it } from 'vitest';
import { createUnoDeck, UnoGame } from '../src/games/uno.js';

const p1 = { userId: 1, username: 'alice', displayName: 'Alice', avatarColor: '#5865F2' };
const p2 = { userId: 2, username: 'bob', displayName: 'Bob', avatarColor: '#57F287' };
const p3 = { userId: 3, username: 'charlie', displayName: 'Charlie', avatarColor: '#EB459E' };

describe('Official UNO Game Engine (TDD)', () => {
  it('builds an official 108-card UNO deck', () => {
    const deck = createUnoDeck();
    expect(deck).toHaveLength(108);

    const zeros = deck.filter((c) => c.value === '0');
    const wilds = deck.filter((c) => c.value === 'wild');
    const wild4s = deck.filter((c) => c.value === 'wild4');
    const draw2s = deck.filter((c) => c.value === 'draw2');
    const skips = deck.filter((c) => c.value === 'skip');
    const reverses = deck.filter((c) => c.value === 'reverse');

    expect(zeros).toHaveLength(4);
    expect(wilds).toHaveLength(4);
    expect(wild4s).toHaveLength(4);
    expect(draw2s).toHaveLength(8);
    expect(skips).toHaveLength(8);
    expect(reverses).toHaveLength(8);
  });

  it('requires 2-6 players to start, deals 7 cards each, and hides hands from other players', () => {
    const game = new UnoGame();
    expect(game.join(p1).ok).toBe(true);
    expect(game.start(p1.userId).ok).toBe(false); // only 1 player

    expect(game.join(p2).ok).toBe(true);
    expect(game.start(p1.userId).ok).toBe(true);

    const stateForP1 = game.getPublicStateFor(p1.userId);
    const stateForP2 = game.getPublicStateFor(p2.userId);
    const stateForSpectator = game.getPublicStateFor(999);

    expect(stateForP1.status).toBe('playing');
    expect(stateForP1.myHand).toHaveLength(7);
    expect(stateForP2.myHand).toHaveLength(7);
    expect(stateForSpectator.myHand).toHaveLength(0);
    expect(stateForP1.players.every((p) => p.cardCount === 7)).toBe(true);
    // Hands must be disjoint card IDs
    const p1Ids = new Set(stateForP1.myHand.map((c) => c.id));
    for (const c of stateForP2.myHand) {
      expect(p1Ids.has(c.id)).toBe(false);
    }
  });

  it('treats Reverse as Skip in a 2-player game', () => {
    const game = new UnoGame();
    game.join(p1);
    game.join(p2);
    game.start(p1.userId);

    // Force deterministic top card and hand for p1
    game.activeColor = 'red';
    game.discardPile = [{ id: 'top', color: 'red', value: '5' }];
    game.players[0].hand = [
      { id: 'rev-1', color: 'red', value: 'reverse' },
      { id: 'keep-1', color: 'blue', value: '3' },
    ];
    game.currentTurnIndex = 0;

    const res = game.playCard(p1.userId, 'rev-1');
    expect(res.ok).toBe(true);
    // In 2-player UNO, Reverse acts as Skip -> still p1's turn!
    expect(game.currentTurnIndex).toBe(0);
  });

  it('enforces pendingDraw without stacking and allows Draw2 stacking when enabled', () => {
    const game = new UnoGame();
    game.join(p1);
    game.join(p2);
    game.join(p3);
    game.setStacking(false);
    game.start(p1.userId);

    game.activeColor = 'blue';
    game.discardPile = [{ id: 'top', color: 'blue', value: '4' }];
    game.players[0].hand = [
      { id: 'd2-1', color: 'blue', value: 'draw2' },
      { id: 'k1', color: 'red', value: '1' },
    ];
    game.players[1].hand = [
      { id: 'd2-2', color: 'green', value: 'draw2' },
      { id: 'k2', color: 'blue', value: '7' },
    ];
    game.currentTurnIndex = 0;

    expect(game.playCard(p1.userId, 'd2-1').ok).toBe(true);
    expect(game.pendingDraw).toBe(2);
    expect(game.currentTurnIndex).toBe(1);

    // Stacking disabled -> p2 cannot stack draw2
    expect(game.playCard(p2.userId, 'd2-2').ok).toBe(false);

    // Enable stacking and retry
    game.stacking = true;
    expect(game.playCard(p2.userId, 'd2-2').ok).toBe(true);
    expect(game.pendingDraw).toBe(4);
    expect(game.currentTurnIndex).toBe(2);

    // p3 draws 4 cards and pendingDraw resets
    const before = game.players[2].hand.length;
    const drawRes = game.drawCard(p3.userId);
    expect(drawRes.ok).toBe(true);
    expect(game.players[2].hand.length).toBe(before + 4);
    expect(game.pendingDraw).toBe(0);
    expect(game.currentTurnIndex).toBe(0);
  });

  it('supports callUno, catchUno (+2 penalty), reshuffling empty drawPile, and win detection', () => {
    const game = new UnoGame();
    game.join(p1);
    game.join(p2);
    game.start(p1.userId);

    // Setup p1 with 2 cards and p2 with 2 cards
    game.activeColor = 'green';
    game.discardPile = [
      { id: 'old-1', color: 'red', value: '1' },
      { id: 'old-2', color: 'blue', value: '2' },
      { id: 'old-3', color: 'yellow', value: '3' },
      { id: 'top', color: 'green', value: '9' },
    ];
    game.drawPile = []; // Force reshuffle on draw!
    game.players[0].hand = [
      { id: 'g-5', color: 'green', value: '5' },
      { id: 'g-8', color: 'green', value: '8' },
    ];
    game.players[0].saidUno = false;
    game.currentTurnIndex = 0;

    // p1 plays without calling UNO -> now has 1 card and !saidUno
    expect(game.playCard(p1.userId, 'g-5').ok).toBe(true);
    expect(game.players[0].hand).toHaveLength(1);

    // p2 catches p1 -> p1 gets +2 cards (reshuffled from discardPile!)
    expect(game.catchUno(p2.userId, p1.userId).ok).toBe(true);
    expect(game.players[0].hand).toHaveLength(3);

    // p1 calls UNO when down to 1 card and cannot be caught
    game.players[0].hand = [{ id: 'win-card', color: 'green', value: '8' }];
    expect(game.callUno(p1.userId).ok).toBe(true);
    expect(game.catchUno(p2.userId, p1.userId).ok).toBe(false);

    // p1 plays last card -> wins!
    game.currentTurnIndex = 0;
    expect(game.playCard(p1.userId, 'win-card').ok).toBe(true);
    expect(game.status).toBe('finished');
    expect(game.winnerId).toBe(p1.userId);
  });
});
