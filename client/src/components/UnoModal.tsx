import { useEffect, useMemo, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  AlertTriangle,
  Gamepad2,
  Layers,
  LogIn,
  LogOut,
  Play,
  RotateCcw,
  RotateCw,
  Trophy,
  X,
} from 'lucide-react';
import type { UnoCard, UnoColor, UnoState } from '../types';

interface UnoModalProps {
  open: boolean;
  onClose: () => void;
  socket: Socket | null;
  currentUserId: number;
  unoState: UnoState | null;
}

const COLOR_STYLES: Record<UnoColor, { bg: string; border: string; label: string; hex: string }> = {
  red: { bg: 'bg-[#E53935]', border: 'border-[#FF6F60]', label: 'Kırmızı', hex: '#E53935' },
  blue: { bg: 'bg-[#1E88E5]', border: 'border-[#6AB7FF]', label: 'Mavi', hex: '#1E88E5' },
  green: { bg: 'bg-[#43A047]', border: 'border-[#76D275]', label: 'Yeşil', hex: '#43A047' },
  yellow: { bg: 'bg-[#FBC02D]', border: 'border-[#FFF263]', label: 'Sarı', hex: '#FBC02D' },
};

function formatCardValue(val: UnoCard['value']): string {
  switch (val) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return val;
  }
}

function getCardBg(card: UnoCard): string {
  if (card.color === 'wild') {
    return 'bg-gradient-to-br from-[#E53935] via-[#1E88E5] to-[#43A047] border-white/60';
  }
  const st = COLOR_STYLES[card.color];
  return `${st.bg} ${st.border}`;
}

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
}: UnoModalProps) {
  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);

  useEffect(() => {
    if (!open || !socket) return;
    socket.emit('uno:get');
  }, [open, socket]);

  useEffect(() => {
    if (!open) setPendingWildCard(null);
  }, [open]);

  const topCard = useMemo(() => {
    if (!unoState) return null;
    if (unoState.topCard) return unoState.topCard;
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
    drawPileCount: 0,
    pendingDraw: 0,
    winnerId: null,
    lastAction: '',
    myHand: [],
  };

  const myPlayer = state.players.find((p) => p.userId === currentUserId) ?? null;
  const isJoined = myPlayer !== null;
  const currentTurnPlayer = state.players[state.currentTurnIndex] ?? null;
  const isMyTurn =
    state.status === 'playing' && currentTurnPlayer?.userId === currentUserId;
  const winner =
    state.winnerId !== null
      ? state.players.find((p) => p.userId === state.winnerId) ?? null
      : null;

  function handleCardClick(card: UnoCard) {
    if (!socket || !isMyTurn) return;
    if (
      !canPlayCardClient(
        card,
        topCard,
        state.activeColor,
        state.pendingDraw,
        state.stacking
      )
    ) {
      return;
    }
    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }
    socket.emit('uno:play', { cardId: card.id });
  }

  function handlePickWildColor(color: UnoColor) {
    if (!socket || !pendingWildCard) return;
    socket.emit('uno:play', { cardId: pendingWildCard.id, chosenColor: color });
    setPendingWildCard(null);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[var(--hz-bg-chat)] rounded-xl border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh] relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header / Games Hub */}
        <div className="px-5 py-3.5 bg-[var(--hz-bg-sidebar)] border-b border-black/25 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-[var(--hz-accent)]" />
              <h2 className="font-bold text-white text-base">Oyunlar</h2>
            </div>
            <div className="flex items-center gap-1 bg-[var(--hz-bg-rail)] p-0.5 rounded-lg">
              <span className="px-3 py-1 rounded-md bg-[var(--hz-accent)] text-white text-xs font-bold tracking-wide">
                UNO
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#949BA4] hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {state.lastAction && (
            <div className="text-xs text-center text-[#DBDEE1] bg-[var(--hz-bg-sidebar)] border border-white/5 rounded-lg px-3 py-1.5">
              {state.lastAction}
            </div>
          )}

          {/* LOBBY VIEW */}
          {state.status === 'lobby' && (
            <div className="space-y-4">
              <div className="bg-[var(--hz-bg-sidebar)] rounded-xl p-4 border border-white/5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white">UNO Lobisi</h3>
                    <p className="text-xs text-[#949BA4]">
                      2–6 oyuncu • Resmi 108 kartlık deste
                    </p>
                  </div>
                  <span className="text-xs font-mono bg-[var(--hz-bg-rail)] text-[#DBDEE1] px-2.5 py-1 rounded-md">
                    {state.players.length} / 6 Oyuncu
                  </span>
                </div>

                {state.players.length === 0 ? (
                  <div className="text-xs text-[#949BA4] text-center py-6 bg-[var(--hz-bg-rail)]/50 rounded-lg">
                    Henüz kimse katılmadı. İlk sen katıl!
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {state.players.map((p) => (
                      <div
                        key={p.userId}
                        className="flex items-center gap-2 bg-[var(--hz-bg-rail)] rounded-lg px-3 py-2 border border-white/5"
                      >
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        >
                          {(p.displayName || p.username).slice(0, 2).toUpperCase()}
                        </div>
                        <span className="text-xs font-medium text-white truncate">
                          {p.displayName || p.username}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Stacking toggle */}
                <label className="flex items-center justify-between gap-3 pt-2 border-t border-white/5 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      +2 / +4 Katlama (Stacking)
                    </div>
                    <div className="text-[11px] text-[#949BA4]">
                      Açık olursa +2 üstüne +2/+4, +4 üstüne +4 atılabilir.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.stacking}
                    onChange={(e) =>
                      socket?.emit('uno:settings', { stacking: e.target.checked })
                    }
                    className="w-4 h-4 accent-[var(--hz-accent)] cursor-pointer"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {isJoined ? (
                  <button
                    type="button"
                    onClick={() => socket?.emit('uno:leave')}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DA373C]/20 hover:bg-[#DA373C] text-[#FA777C] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Lobiden Ayrıl</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={state.players.length >= 6}
                    onClick={() => socket?.emit('uno:join')}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Oyuna Katıl</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!isJoined || state.players.length < 2}
                  onClick={() => socket?.emit('uno:start')}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#23A55A] hover:bg-[#1E8E4C] disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>Oyunu Başlat</span>
                </button>
              </div>
            </div>
          )}

          {/* PLAYING OR FINISHED VIEW */}
          {state.status !== 'lobby' && (
            <div className="space-y-4">
              {/* Winner Banner */}
              {state.status === 'finished' && (
                <div className="bg-[#23A55A]/20 border border-[#23A55A]/50 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Trophy className="w-7 h-7 text-[#FAA61A] shrink-0" />
                    <div>
                      <div className="text-base font-bold text-white">
                        {winner
                          ? `${winner.displayName || winner.username} kazandı!`
                          : 'Oyun bitti!'}
                      </div>
                      <div className="text-xs text-[#DBDEE1]">
                        Tebrikler! Yeni bir tur başlatabilirsiniz.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => socket?.emit('uno:reset')}
                    className="px-4 py-2 rounded-lg bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Yeni Oyun
                  </button>
                </div>
              )}

              {/* Opponents / All Players Bar */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {state.players.map((p, idx) => {
                  const isTurn =
                    state.status === 'playing' && idx === state.currentTurnIndex;
                  const canCatch =
                    state.status === 'playing' &&
                    p.userId !== currentUserId &&
                    p.cardCount === 1 &&
                    !p.saidUno;

                  return (
                    <div
                      key={p.userId}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all ${
                        isTurn
                          ? 'bg-[var(--hz-accent)]/25 border-[var(--hz-accent)] shadow-md'
                          : 'bg-[var(--hz-bg-sidebar)] border-white/5'
                      }`}
                    >
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                        style={{ backgroundColor: p.avatarColor }}
                      >
                        {(p.displayName || p.username).slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate max-w-[100px]">
                          {p.displayName || p.username}
                          {p.userId === currentUserId ? ' (Sen)' : ''}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-[#B5BAC1]">
                          <span>{p.cardCount} kart</span>
                          {p.saidUno && p.cardCount <= 2 && (
                            <span className="text-[10px] font-bold bg-[#FAA61A] text-black px-1 rounded">
                              UNO!
                            </span>
                          )}
                        </div>
                      </div>
                      {canCatch && (
                        <button
                          type="button"
                          onClick={() =>
                            socket?.emit('uno:catch', { targetUserId: p.userId })
                          }
                          className="ml-1 px-2 py-1 rounded bg-[#F23F43] hover:bg-[#C62828] text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer animate-pulse"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Yakala (+2)!</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Center Table: Draw Pile + Discard Pile + Active Color / Direction */}
              <div className="bg-[var(--hz-bg-sidebar)] rounded-xl p-5 border border-white/5 flex flex-col items-center gap-4">
                <div className="flex items-center gap-4 text-xs text-[#B5BAC1]">
                  <div className="flex items-center gap-1.5">
                    <span>Aktif Renk:</span>
                    {state.activeColor ? (
                      <span
                        className="inline-flex items-center gap-1.5 font-semibold text-white px-2 py-0.5 rounded-full text-[11px]"
                        style={{
                          backgroundColor: COLOR_STYLES[state.activeColor].hex,
                        }}
                      >
                        {COLOR_STYLES[state.activeColor].label}
                      </span>
                    ) : (
                      <span>—</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {state.direction === 1 ? (
                      <RotateCw className="w-4 h-4 text-[#23A55A]" />
                    ) : (
                      <RotateCcw className="w-4 h-4 text-[#FAA61A]" />
                    )}
                    <span>{state.direction === 1 ? 'Saat Yönü' : 'Ters Yön'}</span>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-6">
                  {/* Draw Pile */}
                  <button
                    type="button"
                    disabled={!isMyTurn}
                    onClick={() => socket?.emit('uno:draw')}
                    title={isMyTurn ? 'Kart Çek' : 'Sıra sende değil'}
                    className={`relative w-20 h-28 rounded-xl border-2 border-white/25 bg-[var(--hz-bg-rail)] flex flex-col items-center justify-center gap-1 shadow-lg transition-transform ${
                      isMyTurn
                        ? 'cursor-pointer hover:-translate-y-1 hover:border-[var(--hz-accent)]'
                        : 'opacity-70 cursor-not-allowed'
                    }`}
                  >
                    <Layers className="w-6 h-6 text-[#B5BAC1]" />
                    <span className="text-[11px] font-bold text-white">
                      {state.pendingDraw > 0 ? `+${state.pendingDraw} Çek` : 'Kart Çek'}
                    </span>
                    <span className="text-[10px] text-[#949BA4]">
                      {state.drawPileCount} kart
                    </span>
                    {state.pendingDraw > 0 && (
                      <span className="absolute -top-2 -right-2 bg-[#F23F43] text-white text-xs font-extrabold px-2 py-0.5 rounded-full shadow">
                        +{state.pendingDraw}
                      </span>
                    )}
                  </button>

                  {/* Discard Pile (Top Card) */}
                  {topCard && (
                    <div
                      className={`w-20 h-28 rounded-xl border-2 shadow-xl flex flex-col items-center justify-center select-none ${getCardBg(
                        topCard
                      )}`}
                    >
                      <span
                        className={`text-3xl font-black drop-shadow ${
                          topCard.color === 'yellow' ? 'text-black' : 'text-white'
                        }`}
                      >
                        {formatCardValue(topCard.value)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Turn indicator & UNO button */}
                <div className="flex items-center gap-3">
                  {state.status === 'playing' && (
                    <span
                      className={`text-xs font-semibold px-3 py-1 rounded-full ${
                        isMyTurn
                          ? 'bg-[#23A55A]/20 text-[#57F287] border border-[#23A55A]/40'
                          : 'bg-[var(--hz-bg-rail)] text-[#949BA4]'
                      }`}
                    >
                      {isMyTurn
                        ? 'Sıra SENDE!'
                        : `Sıra: ${currentTurnPlayer?.displayName || currentTurnPlayer?.username || '...'}`}
                    </span>
                  )}

                  {isJoined &&
                    state.status === 'playing' &&
                    state.myHand.length <= 2 &&
                    state.myHand.length >= 1 &&
                    !myPlayer?.saidUno && (
                      <button
                        type="button"
                        onClick={() => socket?.emit('uno:uno')}
                        className="px-4 py-1.5 rounded-full bg-[#FAA61A] hover:bg-[#E0910E] text-black text-xs font-black tracking-wider shadow-lg cursor-pointer animate-bounce"
                      >
                        UNO!
                      </button>
                    )}

                  {state.status === 'playing' && (
                    <button
                      type="button"
                      onClick={() => socket?.emit('uno:reset')}
                      className="text-[11px] text-[#949BA4] hover:text-white underline cursor-pointer"
                    >
                      Sıfırla
                    </button>
                  )}
                </div>
              </div>

              {/* Player's Hand */}
              {isJoined && state.status === 'playing' && (
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4] mb-2">
                    Senin Elin ({state.myHand.length} kart)
                  </div>
                  <div className="flex flex-wrap items-end justify-center gap-2 pb-1">
                    {state.myHand.map((card) => {
                      const playable =
                        isMyTurn &&
                        canPlayCardClient(
                          card,
                          topCard,
                          state.activeColor,
                          state.pendingDraw,
                          state.stacking
                        );

                      return (
                        <button
                          key={card.id}
                          type="button"
                          disabled={!playable}
                          onClick={() => handleCardClick(card)}
                          className={`w-16 h-24 rounded-xl border-2 flex items-center justify-center shadow-md transition-all select-none ${getCardBg(
                            card
                          )} ${
                            playable
                              ? 'cursor-pointer hover:-translate-y-2.5 hover:scale-105 ring-2 ring-white/80'
                              : 'opacity-45 cursor-not-allowed'
                          }`}
                        >
                          <span
                            className={`text-2xl font-black drop-shadow ${
                              card.color === 'yellow' ? 'text-black' : 'text-white'
                            }`}
                          >
                            {formatCardValue(card.value)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Wild Color Picker Overlay */}
        {pendingWildCard && (
          <div className="absolute inset-0 z-20 bg-black/75 flex items-center justify-center p-4">
            <div className="bg-[var(--hz-bg-sidebar)] border border-white/15 rounded-xl p-5 shadow-2xl space-y-3 text-center max-w-xs w-full">
              <h3 className="text-sm font-bold text-white">Renk Seç</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {(['red', 'blue', 'green', 'yellow'] as UnoColor[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handlePickWildColor(c)}
                    className={`py-3 rounded-lg font-bold text-sm shadow cursor-pointer hover:brightness-110 transition-all ${
                      COLOR_STYLES[c].bg
                    } ${c === 'yellow' ? 'text-black' : 'text-white'}`}
                  >
                    {COLOR_STYLES[c].label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPendingWildCard(null)}
                className="text-xs text-[#949BA4] hover:text-white cursor-pointer"
              >
                İptal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
