import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Socket } from 'socket.io-client';
import {
  Coffee,
  LogIn,
  LogOut,
  Play,
  Receipt,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import type {
  CafeItemId,
  Okey101State,
  OkeyColor,
  OkeyPublicPlayer,
  OkeyTile,
  TableCafeState,
} from '../types';
import { gameSounds, type TableSfxEvent } from '../sounds';
import { PixelOkeyTile } from './pixel/PixelOkeyTile';
import { PixelCafeSprite } from './pixel/PixelCafeItems';
import {
  autoArrangePairsRack,
  autoArrangeSeriesRack,
  canTileLayoffAnyMeld,
  evaluateRackMelds,
  insertTileIdAtSlot,
  insertTileInRack,
  isActualOkeyClient,
  placeNewTileAtSlot,
  RACK_COLS,
  RACK_SIZE,
  validateClientMeld,
} from '../utils/okeyRack';

interface Okey101ModalProps {
  open: boolean;
  onClose: () => void;
  socket: Socket | null;
  currentUserId: number;
  okeyState: Okey101State | null;
  cafeState: TableCafeState | null;
}

type DragSource =
  | { kind: 'rack'; fromSlot: number; tileId: string; tile: OkeyTile }
  | { kind: 'draw-pile' }
  | { kind: 'left-discard'; tile: OkeyTile };

type HoverTarget =
  | { kind: 'rack-slot'; slotIdx: number }
  | { kind: 'discard-slot' }
  | { kind: 'meld'; meldId: string }
  | null;

interface ActiveDrag {
  source: DragSource;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  activated: boolean;
  hoverTarget: HoverTarget;
}

const DRAG_THRESHOLD_PX = 6;
const INCOMING_DRAG_ID = '__INCOMING_DRAG__';

function sameHoverTarget(a: HoverTarget, b: HoverTarget): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'rack-slot' && b.kind === 'rack-slot') return a.slotIdx === b.slotIdx;
  if (a.kind === 'meld' && b.kind === 'meld') return a.meldId === b.meldId;
  return true;
}

function hitTestDropZone(
  x: number,
  y: number,
  sourceKind: DragSource['kind'],
  canDiscard: boolean,
  myOpened: boolean
): HoverTarget {
  const els = document.elementsFromPoint(x, y);
  let fallbackRackArea = false;

  for (const el of els) {
    const zone = el.getAttribute?.('data-drop-zone');
    if (!zone) continue;

    if (zone === 'rack-slot') {
      const raw = el.getAttribute('data-slot-index');
      const slotIdx = raw !== null ? Number(raw) : -1;
      if (Number.isInteger(slotIdx) && slotIdx >= 0 && slotIdx < RACK_SIZE) {
        return { kind: 'rack-slot', slotIdx };
      }
    } else if (zone === 'discard-slot') {
      if (sourceKind === 'rack' && canDiscard) {
        return { kind: 'discard-slot' };
      }
    } else if (zone === 'meld') {
      if (sourceKind === 'rack' && canDiscard && myOpened) {
        const meldId = el.getAttribute('data-meld-id');
        if (meldId) {
          return { kind: 'meld', meldId };
        }
      }
    } else if (zone === 'rack-area') {
      if (sourceKind === 'draw-pile' || sourceKind === 'left-discard') {
        fallbackRackArea = true;
      }
    }
  }

  if (fallbackRackArea) {
    return { kind: 'rack-slot', slotIdx: -1 };
  }
  return null;
}

function floatingTileTransform(x: number, y: number): string {
  return `translate3d(${x - 20}px, ${y - 28}px, 0) scale(1.08) rotate(-2deg)`;
}

const COLOR_TR: Record<OkeyColor, string> = {
  red: 'Red',
  blue: 'Blue',
  black: 'Black',
  yellow: 'Yellow',
};

export function Okey101Modal({
  open,
  onClose,
  socket,
  currentUserId,
  okeyState,
  cafeState,
}: Okey101ModalProps) {
  const [rack, setRack] = useState<Array<string | null>>(() => Array(RACK_SIZE).fill(null));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [sippingAnim, setSippingAnim] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const dragRef = useRef<ActiveDrag | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const preferredDrawSlotRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);

  const state: Okey101State = okeyState ?? {
    status: 'lobby',
    autoArrange: true,
    players: [],
    myHand: [],
    indicator: null,
    okeyColor: null,
    okeyNumber: null,
    drawPileCount: 0,
    tableMelds: [],
    currentTurnIndex: 0,
    currentTurnUserId: null,
    turnPhase: 'discard',
    winnerId: null,
    loserId: null,
    penalties: {},
    settlement: null,
    lastAction: '',
  };

  const myHand = state.myHand;
  const okeyColor = state.okeyColor;
  const okeyNumber = state.okeyNumber;
  const tableMelds = state.tableMelds;
  const autoArrangeEnabled = state.autoArrange !== false;

  const meInGame = state.players.some((p) => p.userId === currentUserId);
  const myIndex = state.players.findIndex((p) => p.userId === currentUserId);
  const anchorIdx = myIndex >= 0 ? myIndex : 0;

  const seatAt = (offset: number): OkeyPublicPlayer | null =>
    state.players.length > offset
      ? state.players[(anchorIdx + offset) % state.players.length]
      : null;

  const bottomPlayer = seatAt(0);
  const rightPlayer = seatAt(1);
  const topPlayer = seatAt(2);
  const leftPlayer = seatAt(3);

  const isMyTurn =
    state.status === 'playing' && state.currentTurnUserId === currentUserId;
  const canDraw = isMyTurn && state.turnPhase === 'draw';
  const canDiscard = isMyTurn && state.turnPhase === 'discard';
  const myOpened = Boolean(bottomPlayer?.hasOpened);

  useEffect(() => {
    if (!open || !socket) return;
    socket.emit('okey:get');
    socket.emit('cafe:get', { tableId: 'okey101' });
  }, [open, socket]);

  // Listen for broadcast table SFX events
  useEffect(() => {
    if (!open || !socket) return;
    const onTableSfx = (evt: TableSfxEvent) => {
      if (evt.tableId !== 'okey101') return;
      if (evt.kind === 'tile_clack' && evt.byUserId === currentUserId) return;
      gameSounds.playTableSfx(evt);
    };
    socket.on('table:sfx', onTableSfx);
    return () => {
      socket.off('table:sfx', onTableSfx);
    };
  }, [open, socket, currentUserId]);

  useEffect(() => {
    if (!open) {
      setSelectedSlot(null);
      dragRef.current = null;
      suppressNextClickRef.current = false;
      setActiveDrag(null);
      preferredDrawSlotRef.current = null;
      setMenuOpen(false);
      setReceiptOpen(false);
      setToast(null);
    }
  }, [open]);

  // Cancel any in-flight drag if the game leaves playing state
  useEffect(() => {
    if (state.status !== 'playing' && dragRef.current) {
      dragRef.current = null;
      suppressNextClickRef.current = false;
      setActiveDrag(null);
    }
  }, [state.status]);

  // Keep user's manual slot arrangement in sync as tiles are drawn/played
  useEffect(() => {
    setRack((prev) => {
      const prevIds = new Set(prev.filter((x): x is string => x !== null));
      const hasNewTile = myHand.some((t) => !prevIds.has(t.id));
      const preferred = hasNewTile ? preferredDrawSlotRef.current : null;
      if (hasNewTile && preferredDrawSlotRef.current !== null) {
        preferredDrawSlotRef.current = null;
      }
      return placeNewTileAtSlot(prev, myHand, preferred);
    });
  }, [myHand]);

  const tileById = useMemo(() => {
    const map = new Map<string, OkeyTile>();
    for (const t of myHand) map.set(t.id, t);
    return map;
  }, [myHand]);

  const rackEval = useMemo(
    () => evaluateRackMelds(rack, tileById, okeyColor, okeyNumber),
    [rack, tileById, okeyColor, okeyNumber]
  );

  // Live preview rack while dragging (pushing neighboring tiles aside in real time)
  const displayRack = useMemo(() => {
    if (!activeDrag || !activeDrag.activated) return rack;
    if (activeDrag.source.kind === 'rack') {
      if (activeDrag.hoverTarget?.kind === 'rack-slot') {
        return insertTileInRack(rack, activeDrag.source.fromSlot, activeDrag.hoverTarget.slotIdx);
      }
      return rack;
    }
    if (
      (activeDrag.source.kind === 'draw-pile' || activeDrag.source.kind === 'left-discard') &&
      activeDrag.hoverTarget?.kind === 'rack-slot' &&
      activeDrag.hoverTarget.slotIdx >= 0
    ) {
      return insertTileIdAtSlot(rack, INCOMING_DRAG_ID, activeDrag.hoverTarget.slotIdx);
    }
    return rack;
  }, [activeDrag, rack]);

  const dragCtxRef = useRef({
    canDraw,
    canDiscard,
    myOpened,
    socket,
    onDrawPile: () => {},
    onDrawDiscard: () => {},
    onDiscardTileId: (_tileId: string) => {},
    onLayoffOnMeld: (_meldId: string, _tileId?: string) => {},
  });

  // Window-level pointer listeners for smooth tactile dragging
  useEffect(() => {
    if (!open) return;

    const handlePointerMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;

      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;

      if (!d.activated) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        d.activated = true;
        suppressNextClickRef.current = true;
        setSelectedSlot(null);
        gameSounds.tilePickup();
      }

      d.x = e.clientX;
      d.y = e.clientY;

      if (overlayRef.current) {
        overlayRef.current.style.transform = floatingTileTransform(d.x, d.y);
      }

      const { canDiscard: cd, myOpened: mo } = dragCtxRef.current;
      const nextTarget = hitTestDropZone(d.x, d.y, d.source.kind, cd, mo);
      const targetChanged = !sameHoverTarget(d.hoverTarget, nextTarget);
      d.hoverTarget = nextTarget;

      if (targetChanged || !overlayRef.current) {
        setActiveDrag({ ...d });
      }
    };

    const finishDrag = (e: PointerEvent, cancelled: boolean) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      dragRef.current = null;

      if (!d.activated) return;

      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 0);

      if (!cancelled) {
        const ctx = dragCtxRef.current;
        const target = d.hoverTarget;

        if (d.source.kind === 'rack') {
          if (target?.kind === 'rack-slot') {
            if (target.slotIdx !== d.source.fromSlot) {
              const fromSlot = d.source.fromSlot;
              const toSlot = target.slotIdx;
              setRack((prev) => insertTileInRack(prev, fromSlot, toSlot));
              gameSounds.tileClack();
              ctx.socket?.emit('okey:tile_move');
            }
          } else if (target?.kind === 'discard-slot' && ctx.canDiscard) {
            ctx.onDiscardTileId(d.source.tileId);
          } else if (target?.kind === 'meld' && ctx.canDiscard && ctx.myOpened) {
            ctx.onLayoffOnMeld(target.meldId, d.source.tileId);
          }
        } else if (d.source.kind === 'draw-pile' && ctx.canDraw) {
          if (target?.kind === 'rack-slot') {
            preferredDrawSlotRef.current = target.slotIdx >= 0 ? target.slotIdx : null;
            ctx.onDrawPile();
          }
        } else if (d.source.kind === 'left-discard' && ctx.canDraw) {
          if (target?.kind === 'rack-slot') {
            preferredDrawSlotRef.current = target.slotIdx >= 0 ? target.slotIdx : null;
            ctx.onDrawDiscard();
          }
        }
      }

      setActiveDrag(null);
    };

    const handlePointerUp = (e: PointerEvent) => finishDrag(e, false);
    const handlePointerCancel = (e: PointerEvent) => finishDrag(e, true);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [open]);

  // IMPORTANT: early return comes AFTER all hooks!
  if (!open) return null;

  const selectedTileId = selectedSlot !== null ? rack[selectedSlot] : null;
  const selectedTile = selectedTileId ? tileById.get(selectedTileId) ?? null : null;

  const menuItems = cafeState?.menu ?? [
    { id: 'su' as CafeItemId, name: 'Water', price: 10, maxSteps: 3, verb: 'Drink' },
    { id: 'cay' as CafeItemId, name: 'Turkish Tea', price: 15, maxSteps: 3, verb: 'Drink' },
    { id: 'beypazari' as CafeItemId, name: 'Sparkling Water', price: 20, maxSteps: 3, verb: 'Drink' },
    { id: 'rezene' as CafeItemId, name: 'Herbal Tea', price: 25, maxSteps: 3, verb: 'Drink' },
    { id: 'tost' as CafeItemId, name: 'Grilled Toast', price: 65, maxSteps: 3, verb: 'Eat' },
  ];
  const myCafeSlot = cafeState?.slots[currentUserId] ?? null;
  const myCafeItem = myCafeSlot ? menuItems.find((m) => m.id === myCafeSlot.itemId) : null;

  function showToast(msg?: string) {
    if (!msg) return;
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  function handleJoin() {
    socket?.emit('okey:join', (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) showToast(res?.error);
    });
  }
  function handleLeave() {
    socket?.emit('okey:leave');
  }
  function handleSetAutoArrange(enabled: boolean) {
    socket?.emit('okey:settings', { autoArrange: enabled }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) showToast(res?.error);
    });
  }
  function handleStart() {
    setSelectedSlot(null);
    socket?.emit('okey:start', (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) showToast(res?.error);
    });
  }
  function handleReset() {
    setSelectedSlot(null);
    socket?.emit('okey:reset');
  }
  function handleDrawPile() {
    if (!canDraw) return;
    socket?.emit('okey:draw_pile', (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) {
        preferredDrawSlotRef.current = null;
        showToast(res?.error);
      }
    });
  }
  function handleDrawDiscard() {
    if (!canDraw) return;
    socket?.emit('okey:draw_discard', (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) {
        preferredDrawSlotRef.current = null;
        showToast(res?.error);
      }
    });
  }
  function handleDiscardTileId(tileId: string) {
    if (!canDiscard) return;
    socket?.emit('okey:discard', { tileId }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) showToast(res?.error);
      else setSelectedSlot(null);
    });
  }
  function handleOpenSeries() {
    if (!canDiscard) return;
    if (rackEval.validSeriesGroups.length === 0) {
      showToast('No valid sets or runs on your rack.');
      return;
    }
    if (!myOpened && rackEval.seriesPoints < 101) {
      showToast(`You need ${101 - rackEval.seriesPoints} more points to reach 101.`);
      return;
    }
    socket?.emit(
      'okey:open',
      { groups: rackEval.validSeriesGroups.map((g) => g.map((t) => t.id)) },
      (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) showToast(res?.error);
        else setSelectedSlot(null);
      }
    );
  }
  function handleOpenPairs() {
    if (!canDiscard) return;
    if (!myOpened && rackEval.validPairGroups.length < 5) {
      showToast(`You need at least 5 pairs to open (currently: ${rackEval.validPairGroups.length}).`);
      return;
    }
    socket?.emit(
      'okey:open',
      { groups: rackEval.validPairGroups.map((g) => g.map((t) => t.id)) },
      (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) showToast(res?.error);
        else setSelectedSlot(null);
      }
    );
  }
  function handleLayoffOnMeld(meldId: string, tileIdOverride?: string) {
    const tid = tileIdOverride ?? selectedTileId;
    if (!canDiscard || !myOpened || !tid) return;
    socket?.emit(
      'okey:layoff',
      { tileId: tid, meldId },
      (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) showToast(res?.error);
        else setSelectedSlot(null);
      }
    );
  }
  function handleAutoArrangeSeries() {
    if (!autoArrangeEnabled) return;
    setRack(autoArrangeSeriesRack(myHand, okeyColor, okeyNumber));
    setSelectedSlot(null);
  }
  function handleAutoArrangePairs() {
    if (!autoArrangeEnabled) return;
    setRack(autoArrangePairsRack(myHand, okeyColor, okeyNumber));
    setSelectedSlot(null);
  }
  function handleSlotClick(slotIdx: number) {
    if (suppressNextClickRef.current) return;
    if (selectedSlot === null) {
      if (rack[slotIdx] !== null) setSelectedSlot(slotIdx);
      return;
    }
    if (selectedSlot === slotIdx) {
      setSelectedSlot(null);
      return;
    }
    setRack((prev) => {
      const next = [...prev];
      const tmp = next[slotIdx];
      next[slotIdx] = next[selectedSlot];
      next[selectedSlot] = tmp;
      return next;
    });
    gameSounds.tileClack();
    socket?.emit('okey:tile_move');
    setSelectedSlot(null);
  }
  function beginPointerDrag(e: ReactPointerEvent, source: DragSource) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = {
      source,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      activated: false,
      hoverTarget: null,
    };
  }

  dragCtxRef.current = {
    canDraw,
    canDiscard,
    myOpened,
    socket,
    onDrawPile: handleDrawPile,
    onDrawDiscard: handleDrawDiscard,
    onDiscardTileId: handleDiscardTileId,
    onLayoffOnMeld: handleLayoffOnMeld,
  };
  function handleOrderCafe(itemId: CafeItemId) {
    socket?.emit('cafe:order', { tableId: 'okey101', itemId });
    setMenuOpen(false);
  }
  function handleConsumeCafe() {
    setSippingAnim(true);
    socket?.emit('cafe:consume', { tableId: 'okey101' });
    setTimeout(() => setSippingAnim(false), 320);
  }

  const seriesMelds = state.tableMelds.filter((m) => m.type !== 'pair');
  const pairMelds = state.tableMelds.filter((m) => m.type === 'pair');

  const canOpenSeriesNow =
    canDiscard &&
    rackEval.validSeriesGroups.length > 0 &&
    (myOpened || rackEval.seriesPoints >= 101);
  const canOpenPairsNow =
    canDiscard &&
    rackEval.validPairGroups.length > 0 &&
    (myOpened || rackEval.validPairGroups.length >= 5);

  const renderPlayerBadge = (p: OkeyPublicPlayer | null, vertical = false) => {
    if (!p) return null;
    const isTurn = state.status === 'playing' && state.currentTurnUserId === p.userId;
    const slot = cafeState?.slots[p.userId] ?? null;
    return (
      <div
        className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-1.5 bg-[#203D2D]/95 border-2 border-[#111] px-2 py-1.5 shadow-[2px_2px_0_#111] ${
          isTurn ? 'ring-2 ring-[#4ADE80]' : ''
        }`}
        title={`${p.displayName} · ${p.tileCount} tiles${p.hasOpened ? ' · Opened' : ''}`}
      >
        <div
          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-bold text-white shrink-0 ${
            isTurn ? 'border-[#4ADE80] shadow-[0_0_8px_#4ADE80]' : 'border-[#111]'
          }`}
          style={{ backgroundColor: p.avatarColor }}
        >
          {p.displayName.slice(0, 2).toUpperCase()}
        </div>
        <div className={`min-w-0 ${vertical ? 'text-center' : 'text-left'}`}>
          <div className="text-[11px] font-bold text-[#F7E9B8] truncate max-w-[84px]">
            {p.displayName.replace(' (Bot)', '')}
          </div>
          <div className="flex items-center justify-center gap-1 text-[10px]">
            <span className="px-1 bg-[#111] text-[#F7E9B8]">{p.tileCount}</span>
            {p.hasOpened && (
              <span className="px-1 bg-[#F7E9B8] text-[#B91C1C] font-bold">
                {p.openedByPairs ? 'PAIRS' : `RUNS ${p.openedScore ?? ''}`}
              </span>
            )}
          </div>
        </div>
        {slot && (
          <div
            key={`${slot.userId}-${slot.servedCount}`}
            className="animate-plate-swap"
            title={`Left: ${slot.remainingSteps}/${slot.maxSteps}`}
          >
            <PixelCafeSprite itemId={slot.itemId} level={slot.remainingSteps} size="sm" />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-2 sm:p-3"
      onClick={onClose}
    >
      {/* Outer Wooden Table Frame */}
      <div
        className="w-full max-w-6xl max-h-[96vh] bg-[#4A352D] border-4 border-[#111] shadow-[8px_8px_0_#000] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Top Bar (Icons + Tooltips only) */}
        <div className="px-3 py-2 bg-[#3A2821] border-b-4 border-[#111] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#F7E9B8] text-sm tracking-wider">OKEY 101</span>
            <span
              className="text-[11px] px-2 py-0.5 bg-[#204D36] text-[#F7E9B8] border border-[#111]"
              title={
                autoArrangeEnabled
                  ? 'Auto-arrange and live 101 score counter enabled'
                  : 'Manual arrange — classic cafe mode'
              }
            >
              {autoArrangeEnabled ? 'Auto Arrange' : 'Manual Arrange'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setReceiptOpen((v) => !v);
                setMenuOpen(false);
              }}
              title="View table tab receipt"
              className="flex items-center gap-1 px-2 py-1 bg-[#F7E9B8] hover:bg-[#FFF5D1] text-[#111] border-2 border-[#111] text-xs font-bold cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>{cafeState?.totalTab ?? 0} ₺</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen((v) => !v);
                setReceiptOpen(false);
              }}
              title="Order tea, herbal tea, sparkling water, water, or grilled toast"
              className="flex items-center gap-1 px-2 py-1 bg-[#D97706] hover:bg-[#F59E0B] text-white border-2 border-[#111] text-xs font-bold cursor-pointer"
            >
              <Coffee className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cafe</span>
            </button>

            {state.status !== 'lobby' && (
              <button
                type="button"
                onClick={handleReset}
                title="Reset table and return to lobby"
                className="p-1.5 bg-[#6B5046] hover:bg-[#7D5E52] text-[#F7E9B8] border-2 border-[#111] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-1.5 bg-[#2B1D17] hover:bg-[#7A1B1B] text-[#F7E9B8] border-2 border-[#111] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Main Green Felt Table */}
        <div
          className="relative flex-1 overflow-y-auto flex flex-col justify-between p-2.5 sm:p-3 gap-2"
          style={{
            backgroundColor: '#286446',
            backgroundImage:
              'radial-gradient(rgba(0,0,0,0.12) 1px, transparent 0), radial-gradient(rgba(255,255,255,0.03) 1px, transparent 0)',
            backgroundSize: '12px 12px',
            backgroundPosition: '0 0, 6px 6px',
          }}
        >
          {/* Floating Cafe Menu */}
          {menuOpen && (
            <div className="absolute right-3 top-3 z-40 w-64 bg-[#4A352D] border-4 border-[#111] shadow-[5px_5px_0_#000] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between border-b-2 border-[#111] pb-1">
                <span className="text-xs font-bold text-[#F7E9B8]">☕ CAFE MENU</span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="text-[#F7E9B8] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOrderCafe(item.id)}
                  className="w-full flex items-center justify-between px-2 py-1 bg-[#6B5046] hover:bg-[#7D5E52] border-2 border-[#111] cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#F7E9B8]">
                    <PixelCafeSprite itemId={item.id} level={3} size="sm" />
                    {item.name}
                  </span>
                  <span className="text-xs font-bold px-1.5 py-0.5 bg-[#111] text-[#FFE600]">
                    {item.price} ₺
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Floating Receipt */}
          {receiptOpen && (
            <div className="absolute right-3 top-3 z-40 w-64 bg-[#F7E9B8] text-[#111] border-4 border-[#111] shadow-[5px_5px_0_#000] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between border-b-2 border-dashed border-[#111] pb-1">
                <span className="text-xs font-bold">🧾 TABLE TAB</span>
                <button
                  type="button"
                  onClick={() => setReceiptOpen(false)}
                  className="text-[#111] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {!cafeState || cafeState.orders.length === 0 ? (
                <div className="text-xs text-center py-2 opacity-70">No orders yet</div>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1 text-xs">
                  {cafeState.orders.map((ord) => (
                    <div key={ord.id} className="flex justify-between border-b border-dotted border-[#111]/30">
                      <span className="truncate">{ord.displayName} · {ord.itemName}</span>
                      <span className="font-bold shrink-0">{ord.price} ₺</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between border-t-2 border-dashed border-[#111] pt-1 text-xs font-bold">
                <span>TOTAL</span>
                <span>{cafeState?.totalTab ?? 0} ₺</span>
              </div>
            </div>
          )}

          {/* Floating Toast */}
          {toast && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 bg-[#7A1B1B] border-2 border-[#111] text-white text-xs font-bold shadow-[3px_3px_0_#000]">
              {toast}
            </div>
          )}

          {/* ─── LOBBY STATE ─────────────────────────────────────────────── */}
          {state.status === 'lobby' && (
            <div className="flex-1 flex items-center justify-center py-6">
              <div className="w-full max-w-md bg-[#204D36] border-4 border-[#111] shadow-[5px_5px_0_#000] p-5 text-center space-y-4">
                <div className="text-xl font-bold text-[#FFE600] tracking-wide">
                  OKEY 101 TABLE
                </div>

                {/* Arrange Mode Selection (Before Start) */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSetAutoArrange(true)}
                    title="Enables SORT RUNS, SORT PAIRS, live 101 score counter, and playable layoff markers"
                    className={`px-3 py-2 border-2 border-[#111] text-xs font-bold cursor-pointer transition-colors ${
                      autoArrangeEnabled
                        ? 'bg-[#23A55A] text-white shadow-[2px_2px_0_#111]'
                        : 'bg-[#3A2821] text-[#F7E9B8]/70 hover:text-white'
                    }`}
                  >
                    Auto Arrange
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAutoArrange(false)}
                    title="Classic cafe mode: arrange tiles manually on your rack; auto-arrange and score counter disabled"
                    className={`px-3 py-2 border-2 border-[#111] text-xs font-bold cursor-pointer transition-colors ${
                      !autoArrangeEnabled
                        ? 'bg-[#D97706] text-white shadow-[2px_2px_0_#111]'
                        : 'bg-[#3A2821] text-[#F7E9B8]/70 hover:text-white'
                    }`}
                  >
                    Manual Arrange
                  </button>
                </div>

                {/* Seated Players */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {state.players.map((p) => (
                    <span
                      key={p.userId}
                      className="px-2.5 py-1 bg-[#3A2821] border-2 border-[#111] text-xs font-semibold text-[#F7E9B8]"
                    >
                      {p.displayName}
                    </span>
                  ))}
                  {state.players.length === 0 && (
                    <span className="text-xs text-[#F7E9B8]/70">Table empty ({state.players.length}/4)</span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {!meInGame ? (
                    <button
                      type="button"
                      onClick={handleJoin}
                      className="px-4 py-2 bg-[#23A55A] hover:bg-[#2DC26B] text-white border-2 border-[#111] shadow-[3px_3px_0_#111] text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Take a Seat</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleStart}
                        title="Empty seats are automatically filled with Cafe Bots"
                        className="px-5 py-2 bg-[#FFE600] hover:bg-[#FFF04D] text-[#111] border-2 border-[#111] shadow-[3px_3px_0_#111] text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        <span>
                          {state.players.length < 4
                            ? `Start (+${4 - state.players.length} ${4 - state.players.length === 1 ? 'Bot' : 'Bots'})`
                            : 'Start'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleLeave}
                        title="Leave table"
                        className="px-3 py-2 bg-[#6B5046] text-[#F7E9B8] border-2 border-[#111] text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Leave</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ─── FINISHED STATE ──────────────────────────────────────────── */}
          {state.status === 'finished' && (
            <div className="flex-1 flex items-center justify-center py-6">
              <div className="w-full max-w-md bg-[#F7E9B8] text-[#111] border-4 border-[#111] shadow-[6px_6px_0_#000] p-5 space-y-3 text-center">
                <div className="flex items-center justify-center gap-2 text-[#B45309]">
                  <Trophy className="w-6 h-6" />
                  <span className="text-xl font-bold">ROUND OVER</span>
                </div>

                <div className="text-sm font-bold text-[#15803D]">
                  🏆 {state.settlement?.winnerName ?? 'Winner'}
                  {state.settlement && !state.settlement.winnerIsBot
                    ? ` (+${state.settlement.winnerReward} ₺)`
                    : ' (Bot)'}
                </div>

                <div className="bg-[#EFE0A8] border-2 border-[#111] p-2 space-y-1 text-xs text-left">
                  {state.players.map((p) => (
                    <div key={p.userId} className="flex justify-between">
                      <span>{p.displayName}</span>
                      <span className="font-bold">{state.penalties[p.userId] ?? 0} pts</span>
                    </div>
                  ))}
                </div>

                {state.settlement?.loserName && (
                  <div className="border-t-2 border-b-2 border-dashed border-[#111] py-2 text-xs space-y-0.5">
                    <div className="font-bold text-[#B91C1C]">
                      🧾 {state.settlement.loserName} · {state.settlement.tabSummary}
                    </div>
                    <div className="font-bold">
                      {state.settlement.loserIsBot
                        ? '🤖 Bot picked up the tab (0 ₺)'
                        : state.settlement.tabPaid > 0
                          ? `-${state.settlement.tabPaid} ₺ (Balance: ${state.settlement.loserNewBalance} ₺)`
                          : '0 ₺'}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleStart}
                    disabled={!meInGame}
                    className="px-4 py-2 bg-[#286446] text-[#F7E9B8] border-2 border-[#111] text-xs font-bold cursor-pointer"
                  >
                    New Round
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="px-3 py-2 bg-[#6B5046] text-[#F7E9B8] border-2 border-[#111] text-xs font-bold cursor-pointer"
                  >
                    Lobby
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ─── ACTIVE 4-SIDED TABLE ────────────────────────────────────── */}
          {state.status === 'playing' && (
            <>
              {/* TOP ROW: Top-Left Discard | Top Player | Top-Right Discard */}
              <div className="flex items-start justify-between gap-2">
                {/* Top-Left Discard Slot (Top Player's discard) */}
                <div
                  className="w-11 h-14 border-2 border-dashed border-[#F7E9B8]/30 bg-black/15 flex items-center justify-center shrink-0"
                  title={topPlayer ? `${topPlayer.displayName}'s discard` : 'Discard slot'}
                >
                  {topPlayer?.lastDiscard && (
                    <PixelOkeyTile
                      tile={topPlayer.lastDiscard}
                      isOkey={isActualOkeyClient(topPlayer.lastDiscard, okeyColor, okeyNumber)}
                      size="sm"
                    />
                  )}
                </div>

                {/* Top Player Seat */}
                <div className="flex justify-center">{renderPlayerBadge(topPlayer)}</div>

                {/* Top-Right Discard Slot (Right Player's discard) */}
                <div
                  className="w-11 h-14 border-2 border-dashed border-[#F7E9B8]/30 bg-black/15 flex items-center justify-center shrink-0"
                  title={rightPlayer ? `${rightPlayer.displayName}'s discard` : 'Discard slot'}
                >
                  {rightPlayer?.lastDiscard && (
                    <PixelOkeyTile
                      tile={rightPlayer.lastDiscard}
                      isOkey={isActualOkeyClient(rightPlayer.lastDiscard, okeyColor, okeyNumber)}
                      size="sm"
                    />
                  )}
                </div>
              </div>

              {/* MIDDLE ROW: Left Player + Bottom-Left Discard | Center Felt (Seri + Gösterge/Deste + Çift) | Right Player + Bottom-Right Discard */}
              <div className="flex-1 grid grid-cols-[auto_1fr_auto] items-center gap-2 min-h-[210px]">
                {/* LEFT COLUMN: Left Player + Left Discard (Takeable by me!) */}
                <div className="flex flex-col items-center justify-between h-full gap-2 py-1">
                  {renderPlayerBadge(leftPlayer, true)}

                  <button
                    type="button"
                    onClick={() => {
                      if (suppressNextClickRef.current) return;
                      handleDrawDiscard();
                    }}
                    onPointerDown={(e) => {
                      if (canDraw && leftPlayer?.lastDiscard) {
                        beginPointerDrag(e, {
                          kind: 'left-discard',
                          tile: leftPlayer.lastDiscard,
                        });
                      }
                    }}
                    disabled={!canDraw || !leftPlayer?.lastDiscard}
                    title={
                      canDraw && leftPlayer?.lastDiscard
                        ? "Click or drag the left player's discarded tile to your rack"
                        : 'Left discard slot'
                    }
                    className={`w-12 h-16 border-2 flex items-center justify-center transition-all touch-none select-none ${
                      canDraw && leftPlayer?.lastDiscard
                        ? 'border-[#FFE600] bg-[#FFE600]/15 ring-2 ring-[#FFE600] hover:scale-105 cursor-grab active:cursor-grabbing'
                        : 'border-dashed border-[#F7E9B8]/35 bg-black/15 cursor-default'
                    }`}
                  >
                    {leftPlayer?.lastDiscard && (
                      <div
                        className={
                          activeDrag?.activated && activeDrag.source.kind === 'left-discard'
                            ? 'opacity-30'
                            : ''
                        }
                      >
                        <PixelOkeyTile
                          tile={leftPlayer.lastDiscard}
                          isOkey={isActualOkeyClient(leftPlayer.lastDiscard, okeyColor, okeyNumber)}
                          size="sm"
                        />
                      </div>
                    )}
                  </button>
                </div>

                {/* CENTER FELT: 2x2 SERİ PERLER | Gösterge & Compact Draw Stack | ÇİFT PERLER */}
                <div className="h-full grid grid-cols-[1fr_auto_140px] gap-2 items-stretch">
                  {/* 2x2 SERİ PERLER Grid */}
                  <div className="bg-[#1F5138]/80 border-2 border-[#111] p-1.5 flex flex-col">
                    <div className="text-[10px] font-bold text-[#F7E9B8]/70 tracking-wider px-1 mb-1">
                      RUNS &amp; SETS
                    </div>
                    <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-1">
                      {[bottomPlayer, rightPlayer, topPlayer, leftPlayer].map((pl, idx) => {
                        const plMelds = pl
                          ? seriesMelds.filter((m) => m.ownerId === pl.userId)
                          : [];
                        return (
                          <div
                            key={pl?.userId ?? idx}
                            className="border border-[#F7E9B8]/15 bg-black/10 p-1 flex flex-col justify-between min-h-[76px]"
                          >
                            <div className="flex flex-wrap gap-1">
                              {plMelds.map((meld) => {
                                const isDraggingRackTile =
                                  Boolean(activeDrag?.activated) &&
                                  activeDrag?.source.kind === 'rack';
                                const draggedTile =
                                  isDraggingRackTile && activeDrag?.source.kind === 'rack'
                                    ? activeDrag.source.tile
                                    : null;
                                const canDropHere =
                                  canDiscard && myOpened && selectedTile !== null;
                                const isHoveredMeld =
                                  isDraggingRackTile &&
                                  canDiscard &&
                                  myOpened &&
                                  activeDrag?.hoverTarget?.kind === 'meld' &&
                                  activeDrag.hoverTarget.meldId === meld.id;
                                const isValidDragLayoff =
                                  Boolean(draggedTile) &&
                                  canDiscard &&
                                  myOpened &&
                                  validateClientMeld(
                                    [...meld.tiles, draggedTile!],
                                    okeyColor,
                                    okeyNumber
                                  ).valid;
                                return (
                                  <button
                                    key={meld.id}
                                    type="button"
                                    data-drop-zone="meld"
                                    data-meld-id={meld.id}
                                    onClick={() => handleLayoffOnMeld(meld.id)}
                                    title={
                                      canDropHere
                                        ? 'Lay off selected tile here'
                                        : `${meld.points} pts`
                                    }
                                    className={`flex items-center gap-px bg-[#153927] border border-[#111] p-0.5 transition-all ${
                                      isHoveredMeld
                                        ? isValidDragLayoff
                                          ? 'ring-2 ring-[#4ADE80] bg-[#23A55A]/45 scale-105 shadow-[0_0_12px_rgba(74,222,128,0.65)]'
                                          : 'ring-2 ring-[#EF4444]/85 bg-[#7A1B1B]/40'
                                        : isValidDragLayoff
                                          ? 'ring-1 ring-[#FFE600] shadow-[0_0_8px_rgba(255,230,0,0.45)]'
                                          : canDropHere
                                            ? 'hover:ring-2 hover:ring-[#FFE600] cursor-pointer'
                                            : 'cursor-default'
                                    }`}
                                  >
                                    {meld.tiles.map((t) => (
                                      <PixelOkeyTile
                                        key={t.id}
                                        tile={t}
                                        isOkey={isActualOkeyClient(t, okeyColor, okeyNumber)}
                                        size="xs"
                                      />
                                    ))}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="text-[9px] text-[#FFE600]/80 font-semibold truncate text-right">
                              {pl ? pl.displayName.replace(' (Bot)', '') : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* NARROW CENTER STRIP: Gösterge + Compact Draw Pile with Count Badge */}
                  <div className="flex flex-col items-center justify-center gap-2.5 px-1">
                    {/* Gösterge Tile */}
                    {state.indicator && (
                      <div
                        title={`Indicator: ${COLOR_TR[state.indicator.color as OkeyColor] ?? ''} ${state.indicator.number} → Okey: ${okeyColor ? COLOR_TR[okeyColor] : ''} ${okeyNumber ?? ''}`}
                        className="relative"
                      >
                        <PixelOkeyTile tile={state.indicator} size="md" />
                      </div>
                    )}

                    {/* Compact Face-Down Draw Pile (NO big box!) */}
                    <button
                      type="button"
                      onClick={() => {
                        if (suppressNextClickRef.current) return;
                        handleDrawPile();
                      }}
                      onPointerDown={(e) => {
                        if (canDraw) {
                          beginPointerDrag(e, { kind: 'draw-pile' });
                        }
                      }}
                      disabled={!canDraw}
                      title={
                        canDraw
                          ? `Draw from center — click or drag to your rack (${state.drawPileCount} tiles left)`
                          : `${state.drawPileCount} tiles left`
                      }
                      className={`relative transition-transform touch-none select-none ${
                        canDraw
                          ? 'ring-2 ring-[#FFE600] hover:scale-105 active:scale-95 cursor-grab active:cursor-grabbing'
                          : 'opacity-90 cursor-default'
                      }`}
                    >
                      <div className="absolute top-1 left-1 opacity-70 pointer-events-none">
                        <PixelOkeyTile faceDown size="md" />
                      </div>
                      <div className="relative">
                        <PixelOkeyTile faceDown size="md" />
                      </div>
                      <span className="absolute -top-2 -right-2 min-w-[22px] h-[22px] px-1 rounded-full bg-[#111] border-2 border-[#F7E9B8] text-[#FFE600] text-[10px] font-bold flex items-center justify-center">
                        {state.drawPileCount}
                      </span>
                    </button>
                  </div>

                  {/* ÇİFT PERLER Panel */}
                  <div className="hidden md:flex bg-[#1F5138]/80 border-2 border-[#111] p-1.5 flex-col">
                    <div className="text-[10px] font-bold text-[#F7E9B8]/70 tracking-wider px-1 mb-1">
                      PAIRS
                    </div>
                    <div className="flex-1 flex flex-wrap content-start gap-1 overflow-y-auto">
                      {pairMelds.map((meld) => (
                        <div
                          key={meld.id}
                          title={meld.ownerName}
                          className="flex items-center gap-px bg-[#153927] border border-[#111] p-0.5"
                        >
                          {meld.tiles.map((t) => (
                            <PixelOkeyTile
                              key={t.id}
                              tile={t}
                              isOkey={isActualOkeyClient(t, okeyColor, okeyNumber)}
                              size="xs"
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: Right Player + Bottom-Right Discard Slot (Drop/Click to Discard!) */}
                <div className="flex flex-col items-center justify-between h-full gap-2 py-1">
                  {renderPlayerBadge(rightPlayer, true)}

                  <button
                    type="button"
                    data-drop-zone="discard-slot"
                    onClick={() => {
                      if (suppressNextClickRef.current) return;
                      if (selectedTileId) handleDiscardTileId(selectedTileId);
                    }}
                    disabled={!canDiscard}
                    title={
                      canDiscard
                        ? 'Drag a tile from your rack or select and click here to discard'
                        : 'Your discard slot'
                    }
                    className={`w-12 h-16 border-2 flex items-center justify-center transition-all ${
                      canDiscard &&
                      activeDrag?.activated &&
                      activeDrag.source.kind === 'rack' &&
                      activeDrag.hoverTarget?.kind === 'discard-slot'
                        ? 'border-[#FFE600] bg-[#EF4444]/40 ring-4 ring-[#EF4444] scale-110 shadow-[0_0_18px_rgba(239,68,68,0.85)] cursor-pointer'
                        : canDiscard &&
                            (selectedTileId ||
                              (activeDrag?.activated && activeDrag.source.kind === 'rack'))
                          ? 'border-[#EF4444] bg-[#EF4444]/20 ring-2 ring-[#EF4444] scale-105 cursor-pointer'
                          : canDiscard
                            ? 'border-[#FFE600]/80 bg-black/20 cursor-pointer'
                            : 'border-dashed border-[#F7E9B8]/35 bg-black/15 cursor-default'
                    }`}
                  >
                    {bottomPlayer?.lastDiscard && (
                      <PixelOkeyTile
                        tile={bottomPlayer.lastDiscard}
                        isOkey={isActualOkeyClient(bottomPlayer.lastDiscard, okeyColor, okeyNumber)}
                        size="sm"
                      />
                    )}
                  </button>
                </div>
              </div>

              {/* ─── BOTTOM CONTROLS STRIP (RekorOyun Style: ÇİFT | YOU + ÇAY | SERİ + SCORE) ─ */}
              <div className="flex flex-wrap items-end justify-between gap-2 px-1">
                {/* Left: ÇİFT AÇ & ÇİFT DİZ */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenPairs}
                    disabled={!canOpenPairsNow}
                    title="Open pairs from your rack (at least 5 pairs required to open)"
                    className="px-2.5 py-1 bg-[#D97706] hover:bg-[#F59E0B] disabled:opacity-35 text-white border-2 border-[#111] shadow-[2px_2px_0_#111] text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                  >
                    OPEN PAIRS
                  </button>
                  {autoArrangeEnabled && (
                    <button
                      type="button"
                      onClick={handleAutoArrangePairs}
                      title="Auto-arrange tiles on your rack by pairs"
                      className="px-2.5 py-1 bg-[#23A55A] hover:bg-[#2DC26B] text-white border-2 border-[#111] shadow-[2px_2px_0_#111] text-xs font-bold cursor-pointer"
                    >
                      SORT PAIRS
                    </button>
                  )}
                </div>

                {/* Center: Bottom Player Avatar + Personal Cafe Coaster */}
                <div className="flex items-center gap-2">
                  {renderPlayerBadge(bottomPlayer)}

                  {/* Personal Coaster (Sip / Order Tea) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (myCafeSlot && myCafeSlot.remainingSteps > 0) handleConsumeCafe();
                      else handleOrderCafe(myCafeSlot?.itemId ?? 'cay');
                    }}
                    title={
                      myCafeSlot && myCafeSlot.remainingSteps > 0
                        ? `${myCafeItem?.verb ?? 'Drink'} ${myCafeItem?.name ?? 'Refreshment'} (${myCafeSlot.remainingSteps}/${myCafeSlot.maxSteps})`
                        : myCafeSlot
                          ? `Empty! Click to order another ${myCafeItem?.name ?? 'Turkish Tea'}`
                          : 'Click to order Turkish Tea (15 ₺)'
                    }
                    className={`flex items-center gap-1.5 px-2 py-1 bg-[#3A2821] hover:bg-[#4E362C] border-2 border-[#111] shadow-[2px_2px_0_#111] cursor-pointer ${
                      !myCafeSlot || myCafeSlot.remainingSteps === 0 ? 'ring-1 ring-[#D97706]' : ''
                    }`}
                  >
                    <div
                      key={`mycafe-${myCafeSlot?.itemId ?? 'none'}-${myCafeSlot?.servedCount ?? 0}`}
                      className={`animate-plate-swap ${sippingAnim ? 'animate-sip-tilt' : ''}`}
                    >
                      <PixelCafeSprite
                        itemId={myCafeSlot?.itemId ?? 'cay'}
                        level={myCafeSlot ? myCafeSlot.remainingSteps : 0}
                        size="sm"
                      />
                    </div>
                    <span className="text-[11px] font-bold text-[#F7E9B8]">
                      {myCafeSlot && myCafeSlot.remainingSteps > 0
                        ? myCafeItem?.verb ?? 'Drink'
                        : 'Order Tea'}
                    </span>
                  </button>
                </div>

                {/* Right: SERİ AÇ, SERİ DİZ & Live 101 Score Badge */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenSeries}
                    disabled={!canOpenSeriesNow}
                    title="Open valid runs/sets from your rack (101+ points required to open)"
                    className="px-2.5 py-1 bg-[#D97706] hover:bg-[#F59E0B] disabled:opacity-35 text-white border-2 border-[#111] shadow-[2px_2px_0_#111] text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                  >
                    OPEN RUNS
                  </button>
                  {autoArrangeEnabled && (
                    <>
                      <button
                        type="button"
                        onClick={handleAutoArrangeSeries}
                        title="Auto-arrange tiles on your rack into runs & sets"
                        className="px-2.5 py-1 bg-[#23A55A] hover:bg-[#2DC26B] text-white border-2 border-[#111] shadow-[2px_2px_0_#111] text-xs font-bold cursor-pointer"
                      >
                        SORT RUNS
                      </button>
                      <span
                        title="Total points of valid runs/sets on your rack (101+ required to open)"
                        className={`min-w-[40px] text-center px-2 py-1 border-2 border-[#111] text-xs font-bold ${
                          rackEval.seriesPoints >= 101
                            ? 'bg-[#23A55A] text-white'
                            : 'bg-[#1D4ED8] text-white'
                        }`}
                      >
                        {rackEval.seriesPoints}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* ─── 2x14 WOODEN PIXEL-ART ISTAKA (POINTER DRAG + PUSH-INSERT / CLICK-SWAP) ── */}
              <div
                data-drop-zone="rack-area"
                className={`bg-[#7C5A46] border-4 border-[#111] p-1.5 space-y-1 shadow-[inset_0_3px_0_#593E2F] transition-shadow ${
                  activeDrag?.activated &&
                  (activeDrag.source.kind === 'draw-pile' ||
                    activeDrag.source.kind === 'left-discard')
                    ? 'ring-2 ring-[#FFE600] shadow-[inset_0_3px_0_#593E2F,0_0_14px_rgba(255,230,0,0.45)]'
                    : ''
                }`}
              >
                {[0, 1].map((rowIdx) => (
                  <div
                    key={rowIdx}
                    className="grid grid-cols-14 gap-0.5 bg-[#593E2F] border-b-4 border-[#332219] px-1 py-1 min-h-[62px]"
                  >
                    {Array.from({ length: RACK_COLS }, (_, colIdx) => {
                      const slotIdx = rowIdx * RACK_COLS + colIdx;
                      const tid = displayRack[slotIdx];
                      const isIncomingSlot = tid === INCOMING_DRAG_ID;
                      const isDraggedRackTileHere =
                        Boolean(activeDrag?.activated) &&
                        activeDrag?.source.kind === 'rack' &&
                        tid === activeDrag.source.tileId;
                      const isInsertionTarget =
                        isIncomingSlot ||
                        (isDraggedRackTileHere &&
                          activeDrag?.hoverTarget?.kind === 'rack-slot');
                      const isSourceGhost =
                        isDraggedRackTileHere &&
                        activeDrag?.hoverTarget?.kind !== 'rack-slot';
                      const tile =
                        tid && !isIncomingSlot && !isDraggedRackTileHere
                          ? tileById.get(tid) ?? null
                          : null;
                      const isSel = selectedSlot === slotIdx && !activeDrag?.activated;
                      const isPlayableLayoff =
                        autoArrangeEnabled &&
                        Boolean(tile) &&
                        tableMelds.length > 0 &&
                        Boolean(canTileLayoffAnyMeld(tile!, tableMelds, okeyColor, okeyNumber));

                      return (
                        <div
                          key={slotIdx}
                          data-drop-zone="rack-slot"
                          data-slot-index={slotIdx}
                          onClick={() => handleSlotClick(slotIdx)}
                          className={`flex items-center justify-center min-h-[54px] rounded-xs transition-colors ${
                            isSel
                              ? 'bg-[#FFE600]/25'
                              : tile || isInsertionTarget || isSourceGhost
                                ? ''
                                : 'hover:bg-white/10 cursor-pointer'
                          }`}
                        >
                          {isInsertionTarget && (
                            <div className="w-10 h-14 rounded-xs border-2 border-dashed border-[#FFE600] bg-[#3E271C]/90 shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] ring-1 ring-[#FFE600]/50 transition-all" />
                          )}
                          {isSourceGhost && (
                            <div className="w-10 h-14 rounded-xs border border-dashed border-[#F7E9B8]/35 bg-[#332219]/75 shadow-[inset_0_2px_4px_rgba(0,0,0,0.5)]" />
                          )}
                          {tile && (
                            <div
                              onPointerDown={(e) =>
                                beginPointerDrag(e, {
                                  kind: 'rack',
                                  fromSlot: slotIdx,
                                  tileId: tile.id,
                                  tile,
                                })
                              }
                              title={
                                isPlayableLayoff
                                  ? 'Playable layoff! Can be added to an open meld on the table'
                                  : isActualOkeyClient(tile, okeyColor, okeyNumber)
                                    ? 'OKEY (Joker)'
                                    : undefined
                              }
                              className={`transition-transform duration-150 touch-none select-none cursor-grab active:cursor-grabbing ${
                                isSel
                                  ? '-translate-y-2 drop-shadow-[0_4px_0_#111]'
                                  : 'hover:-translate-y-1'
                              }`}
                            >
                              <PixelOkeyTile
                                tile={tile}
                                isOkey={isActualOkeyClient(tile, okeyColor, okeyNumber)}
                                isPlayableLayoff={isPlayableLayoff}
                                selected={isSel}
                                size="md"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Floating Tactile Dragged Tile Overlay */}
      {activeDrag?.activated && (
        <div
          ref={overlayRef}
          className="fixed top-0 left-0 pointer-events-none z-[70] will-change-transform drop-shadow-[0_10px_14px_rgba(0,0,0,0.55)]"
          style={{
            transform: floatingTileTransform(
              dragRef.current?.x ?? activeDrag.x,
              dragRef.current?.y ?? activeDrag.y
            ),
          }}
        >
          {activeDrag.source.kind === 'rack' && (
            <PixelOkeyTile
              tile={activeDrag.source.tile}
              isOkey={isActualOkeyClient(activeDrag.source.tile, okeyColor, okeyNumber)}
              size="md"
            />
          )}
          {activeDrag.source.kind === 'draw-pile' && <PixelOkeyTile faceDown size="md" />}
          {activeDrag.source.kind === 'left-discard' && (
            <PixelOkeyTile
              tile={activeDrag.source.tile}
              isOkey={isActualOkeyClient(activeDrag.source.tile, okeyColor, okeyNumber)}
              size="md"
            />
          )}
        </div>
      )}
    </div>
  );
}
