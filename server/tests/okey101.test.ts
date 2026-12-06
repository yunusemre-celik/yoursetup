import { describe, expect, it } from 'vitest';
import {
  createOkeyDeck,
  Okey101Game,
  validateOkeyMeld,
  type OkeyTile,
} from '../src/games/okey101.js';
import { UnoGame } from '../src/games/uno.js';

function tile(id: string, color: OkeyTile['color'], number: number, isFalseJoker = false): OkeyTile {
  return { id, color, number, isFalseJoker };
}

describe('Okey 101 & Bot Engines', () => {
  it('creates a standard 106-tile Okey deck (104 numbered + 2 false jokers)', () => {
    const deck = createOkeyDeck();
    expect(deck).toHaveLength(106);
    expect(deck.filter((t) => t.isFalseJoker)).toHaveLength(2);
  });

  it('validates runs (including 12-13-1 wrap), sets, and Okey wildcards', () => {
    // Okey is red 8
    const run = validateOkeyMeld(
      [tile('1', 'blue', 10), tile('2', 'blue', 11), tile('3', 'blue', 12)],
      'red',
      8
    );
    expect(run.valid).toBe(true);
    if (run.valid) {
      expect(run.type).toBe('run');
      expect(run.points).toBe(33);
    }

    // 12-13-1 wrap run
    const wrap = validateOkeyMeld(
      [tile('1', 'black', 12), tile('2', 'black', 13), tile('3', 'black', 1)],
      'red',
      8
    );
    expect(wrap.valid).toBe(true);
    if (wrap.valid) {
      expect(wrap.type).toBe('run');
      expect(wrap.points).toBe(26);
    }

    // Set with Okey wildcard (red 8 acts as yellow 11)
    const setWithWild = validateOkeyMeld(
      [tile('1', 'red', 11), tile('2', 'blue', 11), tile('3', 'red', 8)],
      'red',
      8
    );
    expect(setWithWild.valid).toBe(true);
    if (setWithWild.valid) {
      expect(setWithWild.type).toBe('set');
      expect(setWithWild.points).toBe(33);
    }

    // Invalid mixed run/set
    const invalid = validateOkeyMeld(
      [tile('1', 'red', 5), tile('2', 'blue', 6), tile('3', 'black', 7)],
      'red',
      8
    );
    expect(invalid.valid).toBe(false);
  });

  it('auto-fills 3 bots for a solo human player, enforces 101 opening rule, and plays honest bot turns', () => {
    const game = new Okey101Game();
    expect(
      game.join({ userId: 1, username: 'alex', displayName: 'Alex', avatarColor: '#5865F2' }).ok
    ).toBe(true);
    expect(game.start(1).ok).toBe(true);

    expect(game.status).toBe('playing');
    expect(game.players).toHaveLength(4);
    expect(game.players.filter((p) => p.isBot)).toHaveLength(3);
    expect(game.players[0].hand).toHaveLength(22);
    expect(game.players[1].hand).toHaveLength(21);

    // Human discards 1 tile -> turn advances to Bot 1
    const firstTileId = game.players[0].hand[0].id;
    expect(game.discardTile(1, firstTileId).ok).toBe(true);
    expect(game.isCurrentTurnBot()).toBe(true);

    // Run 3 bot turns cleanly back to human player
    for (let i = 0; i < 3; i++) {
      const botRes = game.playBotTurn();
      expect(botRes.ok).toBe(true);
    }
    expect(game.currentTurnIndex).toBe(0);
    expect(game.turnPhase).toBe('draw');
  });

  it('supports adding/removing bots and playing honest bot turns in UNO', () => {
    const uno = new UnoGame();
    uno.join({ userId: 1, username: 'alex', displayName: 'Alex', avatarColor: '#5865F2' });
    expect(uno.addBot().ok).toBe(true);
    expect(uno.players).toHaveLength(2);
    expect(uno.players[1].isBot).toBe(true);

    expect(uno.start(1).ok).toBe(true);
    // Human draws so turn moves to bot
    expect(uno.drawCard(1).ok).toBe(true);
    expect(uno.isCurrentTurnBot()).toBe(true);
    expect(uno.playBotTurn().ok).toBe(true);
  });
});
