import { useEffect, useMemo, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  AlertTriangle,
  LogIn,
  LogOut,
  Play,
  RotateCcw,
  RotateCw,
  Trophy,
} from 'lucide-react';
import type { CafeItemId, TableCafeState, UnoCard, UnoColor, UnoState } from '../types';
import { PixelUnoCard } from './pixel/PixelUnoCard';
import { PixelGameTable, type TableSeatPlayer } from './pixel/PixelGameTable';
import { gameSounds, type TableSfxEvent } from '../sounds';

interface UnoModalProps {
  open: boolean;
  onClose: () => void;
  socket: Socket | null;
  currentUserId: number;
  unoState: UnoState | null;
  cafeState: TableCafeState | null;
}

const COLOR_LABELS: Record<UnoColor, { label: string; bg: string; hex: string }> = {
  red: { label: 'Red', bg: 'bg-[#E51919]', hex: '#E51919' },
  blue: { label: 'Blue', bg: 'bg-[#1238FF]', hex: '#1238FF' },
  green: { label: 'Green', bg: 'bg-[#38D600]', hex: '#38D600' },
  yellow: { label: 'Yellow', bg: 'bg-[#FFE600]', hex: '#FFE600' },
};

const STACK_ANGLES = [-9, 6, -4, 8, -2];

function canPlayCardClient(
  card: UnoCard,
  topCard: UnoCard | null,
  activeColor: UnoColor | null,
  pendingDraw: number,
  stacking: boolean
): boolean {
  if (pendingDraw > 0) {
    if (!stacking) return false;
    if (topCard?.value === 'draw2') {
      return card.value === 'draw2' || card.value === 'wild4';
    }
    if (topCard?.value === 'wild4') {
      return card.value === 'wild4';
    }
    return false;
  }
  if (card.color === 'wild') return true;
  if (activeColor && card.color === activeColor) return true;
  if (topCard && card.value === topCard.value) return true;
  return false;
}

export function UnoModal({
  open,
  onClose,
  socket,
  currentUserId,
  unoState,
  cafeState,
}: UnoModalProps) {
  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);

  useEffect(() => {
    if (!open || !socket) return;
    socket.emit('uno:get');
    socket.emit('cafe:get', { tableId: 'uno' });

    const onTableSfx = (evt: TableSfxEvent) => {
      if (evt.tableId !== 'uno') return;
      gameSounds.playTableSfx(evt);
    };
    socket.on('table:sfx', onTableSfx);
    return () => {
      socket.off('table:sfx', onTableSfx);
    };
  }, [open, socket]);

  useEffect(() => {
    if (!open) setPendingWildCard(null);
  }, [open]);

  const topCard = useMemo(() => {
    if (!unoState) return null;
    if (unoState.topCard) return unoState.topCard;
    if (unoState.discardHistory && unoState.discardHistory.length > 0) {
      return unoState.discardHistory[unoState.discardHistory.length - 1];
    }
    if (unoState.discardPile && unoState.discardPile.length > 0) {
      return unoState.discardPile[unoState.discardPile.length - 1];
    }
    return null;
  }, [unoState]);

  if (!open) return null;

  const state: UnoState = unoState ?? {
    status: 'lobby',
    players: [],
    stacking: false,
    direction: 1,
    currentTurnIndex: 0,
    activeColor: null,
    topCard: null,
    discardHistory: [],
    drawPileCount: 0,
    pendingDraw: 0,
    winnerId: null,
    loserId: null,
    settlement: null,
    lastAction: '',
    myHand: [],
  };

  const meInGame = state.players.some((p) => p.userId === currentUserId);
  const myPlayer = state.players.find((p) => p.userId === currentUserId) ?? null;
  const currentTurnPlayer =
    state.status === 'playing' ? state.players[state.currentTurnIndex] ?? null : null;
  const isMyTurn =
    state.status === 'playing' && currentTurnPlayer?.userId === currentUserId;
  const winner =
    state.winnerId !== null
      ? state.players.find((p) => p.userId === state.winnerId) ?? null
      : null;

  const discardStack: UnoCard[] =
    state.discardHistory && state.discardHistory.length > 0
      ? state.discardHistory
      : topCard
        ? [topCard]
        : [];

  const canCallUno =
    state.status === 'playing' &&
    meInGame &&
    !myPlayer?.saidUno &&
    (state.myHand.length === 1 || (isMyTurn && state.myHand.length === 2));

  function handleJoin() {
    socket?.emit('uno:join');
  }
  function handleLeave() {
    socket?.emit('uno:leave');
  }
  function handleAddBot() {
    socket?.emit('uno:add_bot');
  }
  function handleRemoveBot() {
    socket?.emit('uno:remove_bot');
  }
  function handleToggleStacking() {
    socket?.emit('uno:settings', { stacking: !state.stacking });
  }
  function handleStart() {
    socket?.emit('uno:start');
  }
  function handleReset() {
    setPendingWildCard(null);
    socket?.emit('uno:reset');
  }
  function handleDraw() {
    if (!isMyTurn) return;
    socket?.emit('uno:draw');
  }
  function handleCallUno() {
    socket?.emit('uno:uno');
  }
  function handleCatchUno(targetUserId: number) {
    socket?.emit('uno:catch', { targetUserId });
  }
  function handleCardClick(card: UnoCard) {
    if (!isMyTurn) return;
    if (!canPlayCardClient(card, topCard, state.activeColor, state.pendingDraw, state.stacking)) {
      return;
    }
    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }
    socket?.emit('uno:play', { cardId: card.id });
  }
  function handleChooseWildColor(color: UnoColor) {
    if (!pendingWildCard) return;
    socket?.emit('uno:play', { cardId: pendingWildCard.id, chosenColor: color });
    setPendingWildCard(null);
  }
  function handleOrderCafe(itemId: CafeItemId) {
    socket?.emit('cafe:order', { tableId: 'uno', itemId });
  }
  function handleConsumeCafe() {
    socket?.emit('cafe:consume', { tableId: 'uno' });
  }

  // Seats around the table (everyone except current user)
  const opponentSeats: TableSeatPlayer[] = state.players
    .filter((p) => p.userId !== currentUserId)
    .map((p) => {
      const idx = state.players.findIndex((pl) => pl.userId === p.userId);
      const isTurn = state.status === 'playing' && idx === state.currentTurnIndex;
      const catchable = state.status === 'playing' && p.cardCount === 1 && !p.saidUno;
      return {
        userId: p.userId,
        displayName: p.displayName,
        avatarColor: p.avatarColor,
        badgeText:
          state.status === 'lobby'
            ? 'Seated'
            : p.saidUno && p.cardCount === 1
              ? '🔥 UNO!'
              : `${p.cardCount} ${p.cardCount === 1 ? 'card' : 'cards'}`,
        isCurrentTurn: isTurn,
        highlightWarning: catchable,
        extraAction: catchable ? (
          <button
            type="button"
            onClick={() => handleCatchUno(p.userId)}
            className="px-1.5 py-0.5 bg-[#E51919] hover:bg-[#FF3B3B] text-white border border-[#111] font-pixel text-[10px] font-bold cursor-pointer"
          >
            CATCH +2
          </button>
        ) : undefined,
      };
    });

  const headerRight = (
    <>
      {state.status !== 'lobby' && (
        <button
          type="button"
          onClick={handleReset}
          className="px-2 py-1 bg-[#6B5046] hover:bg-[#7D5E52] text-[#F7E9B8] border-2 border-[#111] font-pixel text-xs cursor-pointer"
        >
          Reset
        </button>
      )}
    </>
  );

  // ─── Center Felt Content ──────────────────────────────────────────────
  let centerContent;
  if (state.status === 'lobby') {
    const potentialReward = 50 * Math.max(2, state.players.length);
    centerContent = (
      <div className="w-full max-w-lg bg-[#2E6F4E]/90 border-4 border-[#111] shadow-[4px_4px_0_#111] p-5 text-center space-y-4">
        <div>
          <div className="font-pixel text-2xl font-bold text-[#FFE600] tracking-wider drop-shadow-[2px_2px_0_#111]">
            CAFE UNO TABLE
          </div>
          <p className="font-pixel text-xs text-[#F7E9B8] mt-1">
            Standard 108 cards · Winner gets +{potentialReward} ₺ · Loser pays the tab!
          </p>
        </div>

        {/* Stacking toggle */}
        <label className="inline-flex items-center gap-2.5 bg-[#4A352D] border-2 border-[#111] px-3 py-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={state.stacking}
            onChange={handleToggleStacking}
            className="w-4 h-4 accent-[#FFE600] cursor-pointer"
          />
          <span className="font-pixel text-xs text-[#F7E9B8]">
            +2 / +4 Stacking {state.stacking ? 'ON' : 'OFF'}
          </span>
        </label>

        {/* Lobby Actions */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {!meInGame ? (
            <button
              type="button"
              onClick={handleJoin}
              className="px-4 py-2 bg-[#23A55A] hover:bg-[#2DC26B] text-white border-2 border-[#111] shadow-[3px_3px_0_#111] font-pixel text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Take a Seat ({state.players.length}/6)</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleStart}
                disabled={state.players.length < 2}
                className="px-5 py-2 bg-[#FFE600] hover:bg-[#FFF04D] disabled:opacity-45 text-[#111] border-2 border-[#111] shadow-[3px_3px_0_#111] font-pixel text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Play className="w-4 h-4" />
                <span>Deal Cards ({state.players.length} Players)</span>
              </button>
              <button
                type="button"
                onClick={handleAddBot}
                disabled={state.players.length >= 6}
                className="px-3 py-2 bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-40 text-white border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs font-bold cursor-pointer"
              >
                + Add Bot
              </button>
              {state.players.some((p) => p.isBot) && (
                <button
                  type="button"
                  onClick={handleRemoveBot}
                  className="px-3 py-2 bg-[#7A1B1B] hover:bg-[#991B1B] text-white border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs cursor-pointer"
                >
                  - Remove Bot
                </button>
              )}
              <button
                type="button"
                onClick={handleLeave}
                className="px-3 py-2 bg-[#6B5046] hover:bg-[#826155] text-[#F7E9B8] border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Leave Table</span>
              </button>
            </>
          )}
        </div>

        {meInGame && state.players.length < 2 && (
          <div className="font-pixel text-xs text-[#F7E9B8]/80">
            Playing solo? Click &quot;+ Add Bot&quot; to start right away!
          </div>
        )}
      </div>
    );
  } else if (state.status === 'finished') {
    const s = state.settlement;
    centerContent = (
      <div className="w-full max-w-md bg-[#F7E9B8] text-[#111] border-4 border-[#111] shadow-[6px_6px_0_#000] p-5 space-y-3 text-center">
        <div className="flex items-center justify-center gap-2 text-[#B45309]">
          <Trophy className="w-7 h-7" />
          <span className="font-pixel text-2xl font-bold">GAME OVER!</span>
        </div>

        <div className="font-pixel text-base font-bold text-[#15803D]">
          🏆 {s?.winnerName ?? winner?.displayName ?? 'Winner'} won! (+{s?.winnerReward ?? 100} ₺)
        </div>

        {s && s.loserName && (
          <div className="border-t-2 border-b-2 border-dashed border-[#111] py-2.5 space-y-1 font-pixel text-xs">
            <div className="font-bold text-[#B91C1C] text-sm">
              🧾 PAYING THE TAB: {s.loserName}
            </div>
            <div>Tab: {s.tabSummary}</div>
            <div className="text-sm font-bold">
              Tab Paid:{' '}
              <span className="text-[#B91C1C]">
                {s.tabPaid > 0 ? `-${s.tabPaid} ₺` : '0 ₺ (No orders)'}
              </span>
            </div>
            {s.loserNewBalance !== null && (
              <div>
                New Balance:{' '}
                <span className={s.loserNewBalance < 0 ? 'text-[#B91C1C] font-bold' : 'font-bold'}>
                  {s.loserNewBalance} ₺
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleStart}
            disabled={!meInGame || state.players.length < 2}
            className="px-4 py-2 bg-[#2E6F4E] hover:bg-[#38865E] disabled:opacity-40 text-[#F7E9B8] border-2 border-[#111] shadow-[3px_3px_0_#111] font-pixel text-sm font-bold cursor-pointer"
          >
            Start New Round
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="px-3 py-2 bg-[#6B5046] hover:bg-[#7D5E52] text-[#F7E9B8] border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs cursor-pointer"
          >
            Back to Lobby
          </button>
        </div>
      </div>
    );
  } else {
    // Active Playing Table Center: Draw Pile + Stacked Animated Discard Pile + Turn Info
    centerContent = (
      <div className="flex flex-col items-center gap-3 w-full">
        {/* Active Color, Direction & Pending Draw Strip */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#1D3E2E] border-2 border-[#111] font-pixel text-xs text-[#F7E9B8]">
            {state.direction === 1 ? (
              <RotateCw className="w-3.5 h-3.5 text-[#FFE600]" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5 text-[#FFE600]" />
            )}
            <span>{state.direction === 1 ? 'Clockwise' : 'Counter-Clockwise'}</span>
          </div>

          {state.activeColor && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#1D3E2E] border-2 border-[#111] font-pixel text-xs text-[#F7E9B8]">
              <span
                className="w-3.5 h-3.5 border border-[#111] inline-block"
                style={{ backgroundColor: COLOR_LABELS[state.activeColor].hex }}
              />
              <span>Color: {COLOR_LABELS[state.activeColor].label}</span>
            </div>
          )}

          {state.pendingDraw > 0 && (
            <div className="flex items-center gap-1 px-2.5 py-1 bg-[#E51919] border-2 border-[#111] font-pixel text-xs font-bold text-white animate-bounce">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>PENALTY: +{state.pendingDraw} CARDS!</span>
            </div>
          )}
        </div>

        {/* Center Felt Deck + Stacked Animated Discard Pile */}
        <div className="flex items-center justify-center gap-8 sm:gap-12 py-2">
          {/* Draw Pile */}
          <button
            type="button"
            onClick={handleDraw}
            disabled={!isMyTurn}
            className={`group relative flex flex-col items-center gap-1.5 transition-transform ${
              isMyTurn ? 'cursor-pointer hover:-translate-y-1 active:translate-y-0.5' : 'opacity-80 cursor-not-allowed'
            }`}
            title={isMyTurn ? 'Draw a card from the deck' : 'Not your turn'}
          >
            <div className="relative">
              {/* 3D pixel deck stack thickness */}
              <div className="absolute top-1.5 left-1.5 opacity-70 pointer-events-none">
                <PixelUnoCard faceDown size="lg" />
              </div>
              <div className="relative shadow-[4px_4px_0_rgba(0,0,0,0.6)]">
                <PixelUnoCard faceDown size="lg" />
              </div>
            </div>
            <span className="font-pixel text-xs font-bold px-2 py-0.5 bg-[#111] text-[#F7E9B8]">
              {state.pendingDraw > 0 && isMyTurn
                ? `Draw +${state.pendingDraw}`
                : `Deck (${state.drawPileCount})`}
            </span>
          </button>

          {/* Stacked Discard Pile (Cards fly on top of each other!) */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="relative w-[96px] h-[132px] flex items-center justify-center">
              {discardStack.map((card, i) => {
                const isTop = i === discardStack.length - 1;
                const rot = STACK_ANGLES[i % STACK_ANGLES.length];
                return (
                  <div
                    key={card.id}
                    style={{
                      ['--card-rot' as string]: `${rot}deg`,
                      transform: isTop ? undefined : `rotate(${rot}deg)`,
                      zIndex: i + 1,
                    }}
                    className={`absolute ${
                      isTop
                        ? 'animate-card-fly drop-shadow-[4px_5px_0_rgba(0,0,0,0.65)]'
                        : 'opacity-85'
                    }`}
                  >
                    <PixelUnoCard
                      card={card}
                      size="lg"
                      activeWildColor={isTop ? state.activeColor : null}
                    />
                  </div>
                );
              })}
            </div>
            <span className="font-pixel text-xs font-bold px-2 py-0.5 bg-[#1D3E2E] border border-[#111] text-[#FFE600]">
              {isMyTurn
                ? 'YOUR TURN!'
                : `Turn: ${currentTurnPlayer?.displayName ?? '—'}`}
            </span>
          </div>
        </div>

        {/* Wild Color Picker Overlay */}
        {pendingWildCard && (
          <div className="bg-[#4A352D] border-4 border-[#111] shadow-[4px_4px_0_#000] px-4 py-3 flex flex-wrap items-center justify-center gap-2">
            <span className="font-pixel text-xs font-bold text-[#F7E9B8] mr-1">
              PICK A COLOR:
            </span>
            {(['red', 'blue', 'green', 'yellow'] as UnoColor[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => handleChooseWildColor(c)}
                className={`px-3 py-1.5 ${COLOR_LABELS[c].bg} ${
                  c === 'yellow' ? 'text-[#111]' : 'text-white'
                } border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs font-bold cursor-pointer hover:-translate-y-0.5`}
              >
                {COLOR_LABELS[c].label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingWildCard(null)}
              className="px-2 py-1.5 bg-[#2B201C] text-[#F7E9B8] border-2 border-[#111] font-pixel text-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    );
  }

  // ─── Bottom Hand Content ──────────────────────────────────────────────
  const bottomContent =
    state.status === 'playing' && meInGame ? (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="font-pixel text-xs font-bold text-[#F7E9B8]">
            YOUR HAND ({state.myHand.length} {state.myHand.length === 1 ? 'card' : 'cards'}){' '}
            {isMyTurn && (
              <span className="ml-1 px-1.5 py-0.5 bg-[#FFE600] text-[#111] border border-[#111]">
                PLAY
              </span>
            )}
          </div>
          {canCallUno && (
            <button
              type="button"
              onClick={handleCallUno}
              className="px-3 py-1 bg-[#E51919] hover:bg-[#FF3333] text-white border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs font-bold animate-bounce cursor-pointer"
            >
              🔥 CALL UNO!
            </button>
          )}
        </div>

        {/* Overlapping Fan Hand */}
        <div className="flex items-end overflow-x-auto pb-2 pt-3 px-1">
          {state.myHand.map((card, idx) => {
            const playable =
              isMyTurn &&
              canPlayCardClient(card, topCard, state.activeColor, state.pendingDraw, state.stacking);
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleCardClick(card)}
                disabled={!playable}
                style={{ marginLeft: idx === 0 ? 0 : '-16px', zIndex: idx + 1 }}
                className={`relative animate-card-draw transition-all duration-150 focus:outline-none ${
                  playable
                    ? 'cursor-pointer hover:-translate-y-4 hover:z-30 hover:drop-shadow-[0_6px_0_#111] -translate-y-1'
                    : 'opacity-65 cursor-not-allowed translate-y-1'
                }`}
              >
                <PixelUnoCard card={card} size="md" />
              </button>
            );
          })}
        </div>
      </div>
    ) : (
      <div className="font-pixel text-xs text-[#F7E9B8]/85 py-2">
        {meInGame
          ? 'You are seated — your cards will appear here once the game starts. Meanwhile, feel free to order tea or toast on the right!'
          : 'You are spectating. Take a seat to play, or order a tea while you watch.'}
      </div>
    );

  return (
    <PixelGameTable
      title="UNO TABLE"
      subtitle={state.status === 'playing' ? `Deck: ${state.drawPileCount}` : 'Cafe'}
      onClose={onClose}
      headerRight={headerRight}
      opponents={opponentSeats}
      currentUserId={currentUserId}
      cafeState={cafeState}
      onOrderItem={handleOrderCafe}
      onConsumeItem={handleConsumeCafe}
      centerContent={centerContent}
      bottomContent={bottomContent}
      statusBanner={state.lastAction || undefined}
    />
  );
}
