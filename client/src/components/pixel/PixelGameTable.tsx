import { useState, type ReactNode } from 'react';
import { Coffee, Receipt, X } from 'lucide-react';
import type { CafeItemId, TableCafeState } from '../../types';
import { PixelCafeSprite } from './PixelCafeItems';

export interface TableSeatPlayer {
  userId: number;
  displayName: string;
  avatarColor: string;
  badgeText: string;
  isCurrentTurn: boolean;
  highlightWarning?: boolean;
  extraAction?: ReactNode;
}

interface PixelGameTableProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  headerRight?: ReactNode;
  opponents: TableSeatPlayer[];
  currentUserId: number;
  cafeState: TableCafeState | null;
  onOrderItem: (itemId: CafeItemId) => void;
  onConsumeItem: () => void;
  centerContent: ReactNode;
  bottomContent: ReactNode;
  statusBanner?: string;
}

export function PixelGameTable({
  title,
  subtitle,
  onClose,
  headerRight,
  opponents,
  currentUserId,
  cafeState,
  onOrderItem,
  onConsumeItem,
  centerContent,
  bottomContent,
  statusBanner,
}: PixelGameTableProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [sippingAnim, setSippingAnim] = useState(false);

  const mySlot = cafeState?.slots[currentUserId] ?? null;
  const menuItems = cafeState?.menu ?? [
    { id: 'su' as CafeItemId, name: 'Su', price: 10, maxSteps: 3, verb: 'İç' },
    { id: 'cay' as CafeItemId, name: 'Çay', price: 15, maxSteps: 3, verb: 'İç' },
    { id: 'beypazari' as CafeItemId, name: 'Beypazarı Maden Suyu', price: 20, maxSteps: 3, verb: 'İç' },
    { id: 'rezene' as CafeItemId, name: 'Rezene Çayı', price: 25, maxSteps: 3, verb: 'İç' },
    { id: 'tost' as CafeItemId, name: 'Karışık Tost', price: 65, maxSteps: 3, verb: 'Ye' },
  ];
  const myMenuItem = mySlot ? menuItems.find((m) => m.id === mySlot.itemId) : null;

  function handleSipClick() {
    setSippingAnim(true);
    onConsumeItem();
    setTimeout(() => setSippingAnim(false), 320);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      {/* Wooden Kıraathane Frame (matching reference #6B5046 / #4A352D / #111) */}
      <div
        className="w-full max-w-5xl max-h-[95vh] bg-[#5C4339] border-4 border-[#111] shadow-[8px_8px_0_#000] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Wood Rail Header */}
        <div className="px-4 py-2.5 bg-[#4A352D] border-b-4 border-[#111] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-pixel font-bold text-[#F7E9B8] text-lg tracking-wider truncate">
              {title}
            </span>
            {subtitle && (
              <span className="hidden sm:inline-block font-pixel text-xs px-2 py-0.5 bg-[#2E6F4E] text-[#F7E9B8] border-2 border-[#111]">
                {subtitle}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Adisyon Fişi Button */}
            <button
              type="button"
              onClick={() => {
                setReceiptOpen((v) => !v);
                setMenuOpen(false);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#F7E9B8] hover:bg-[#FFF5D1] text-[#111] border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs font-bold cursor-pointer"
              title="Masa Adisyonu"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Adisyon: {cafeState?.totalTab ?? 0} ₺</span>
            </button>

            {/* Kıraathane Menü Button */}
            <button
              type="button"
              onClick={() => {
                setMenuOpen((v) => !v);
                setReceiptOpen(false);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#D97706] hover:bg-[#F59E0B] text-white border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs font-bold cursor-pointer"
            >
              <Coffee className="w-3.5 h-3.5" />
              <span>İkram Söyle</span>
            </button>

            {headerRight}

            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[#F7E9B8] hover:text-white bg-[#3A2821] border-2 border-[#111] cursor-pointer"
              title="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Green Felt Table Surface */}
        <div
          className="relative flex-1 overflow-y-auto flex flex-col justify-between p-3 sm:p-4 gap-3"
          style={{
            backgroundColor: '#3B8260',
            backgroundImage:
              'radial-gradient(rgba(0,0,0,0.09) 1px, transparent 0), radial-gradient(rgba(255,255,255,0.04) 1px, transparent 0)',
            backgroundSize: '12px 12px',
            backgroundPosition: '0 0, 6px 6px',
          }}
        >
          {/* Floating Kıraathane Menu Tray */}
          {menuOpen && (
            <div className="absolute right-3 top-3 z-30 w-72 bg-[#4A352D] border-4 border-[#111] shadow-[5px_5px_0_#000] p-3 space-y-2">
              <div className="flex items-center justify-between border-b-2 border-[#111] pb-1.5">
                <span className="font-pixel text-sm font-bold text-[#F7E9B8]">
                  ☕ KIRAATHANE MENÜSÜ
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="text-[#F7E9B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1.5">
                {menuItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onOrderItem(item.id);
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 bg-[#6B5046] hover:bg-[#7D5E52] border-2 border-[#111] text-left transition-transform active:translate-y-0.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PixelCafeSprite itemId={item.id} level={3} size="sm" />
                      <span className="font-pixel text-xs font-bold text-[#F7E9B8] truncate">
                        {item.name}
                      </span>
                    </div>
                    <span className="font-pixel text-xs font-bold px-1.5 py-0.5 bg-[#111] text-[#FFE600] shrink-0">
                      {item.price} ₺
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[#E6D5B8]/80 font-pixel">
                * Tüm siparişler masa adisyonuna yazılır, kaybeden öder!
              </p>
            </div>
          )}

          {/* Floating Adisyon Receipt */}
          {receiptOpen && (
            <div className="absolute right-3 top-3 z-30 w-72 bg-[#F7E9B8] text-[#111] border-4 border-[#111] shadow-[5px_5px_0_#000] p-3 space-y-2">
              <div className="flex items-center justify-between border-b-2 border-dashed border-[#111] pb-1.5">
                <span className="font-pixel text-sm font-bold">🧾 MASA ADİSYONU</span>
                <button
                  type="button"
                  onClick={() => setReceiptOpen(false)}
                  className="text-[#111] hover:opacity-70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {!cafeState || cafeState.orders.length === 0 ? (
                <div className="text-xs font-pixel py-3 text-center opacity-75">
                  Henüz sipariş verilmedi.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1 text-xs font-pixel">
                  {cafeState.orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="flex items-center justify-between border-b border-dotted border-[#111]/30 pb-0.5"
                    >
                      <span className="truncate">
                        {ord.displayName} — {ord.itemName}
                      </span>
                      <span className="font-bold shrink-0">{ord.price} ₺</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between border-t-2 border-dashed border-[#111] pt-1.5 font-pixel text-sm font-bold">
                <span>TOPLAM</span>
                <span>{cafeState?.totalTab ?? 0} ₺</span>
              </div>
            </div>
          )}

          {/* Top Edge: Opponents Seated Around the Table */}
          {opponents.length > 0 && (
            <div className="flex flex-wrap items-start justify-center gap-2.5 sm:gap-4">
              {opponents.map((opp) => {
                const oppSlot = cafeState?.slots[opp.userId] ?? null;
                return (
                  <div
                    key={opp.userId}
                    className={`flex items-center gap-2 px-2.5 py-2 border-2 border-[#111] transition-all ${
                      opp.isCurrentTurn
                        ? 'bg-[#6B5046] ring-2 ring-[#FFE600] shadow-[3px_3px_0_#111]'
                        : 'bg-[#4A352D]/95 shadow-[2px_2px_0_#111]'
                    }`}
                  >
                    <div
                      className="w-8 h-8 border-2 border-[#111] flex items-center justify-center font-pixel text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: opp.avatarColor }}
                    >
                      {opp.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-pixel text-xs font-bold text-[#F7E9B8] truncate max-w-[110px]">
                        {opp.displayName}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`font-pixel text-[11px] px-1.5 py-0.2 border border-[#111] ${
                            opp.highlightWarning
                              ? 'bg-[#E51919] text-white animate-pulse'
                              : 'bg-[#2B201C] text-[#F7E9B8]'
                          }`}
                        >
                          {opp.badgeText}
                        </span>
                        {opp.extraAction}
                      </div>
                    </div>

                    {/* Opponent's live pixel drink/food on the table */}
                    {oppSlot && (
                      <div
                        key={`${oppSlot.userId}-${oppSlot.servedCount}`}
                        className="animate-plate-swap pl-1 border-l-2 border-[#111]/40"
                        title={`Kalan: ${oppSlot.remainingSteps}/${oppSlot.maxSteps}`}
                      >
                        <PixelCafeSprite
                          itemId={oppSlot.itemId}
                          level={oppSlot.remainingSteps}
                          size="sm"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Center Felt Play Area */}
          <div className="flex-1 flex flex-col items-center justify-center gap-3 min-h-[180px]">
            {centerContent}

            {statusBanner && (
              <div className="px-3 py-1 bg-[#1D3E2E]/90 border-2 border-[#111] font-pixel text-xs text-[#F7E9B8] text-center max-w-xl shadow-[2px_2px_0_#111]">
                {statusBanner}
              </div>
            )}
          </div>

          {/* Bottom Edge: Player's Hand + Personal Cafe Coaster */}
          <div className="bg-[#5C4339] border-4 border-[#111] shadow-[inset_0_2px_0_rgba(255,255,255,0.12)] p-3 flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3">
            <div className="flex-1 min-w-0">{bottomContent}</div>

            {/* Personal Coaster (Çay / İkram Alanı) */}
            <div className="flex items-center justify-between lg:flex-col lg:items-center gap-2 bg-[#4A352D] border-2 border-[#111] px-3 py-2 shrink-0 min-w-[148px]">
              <div className="flex items-center gap-2 lg:flex-col lg:gap-1">
                {mySlot ? (
                  <div
                    key={`me-${mySlot.itemId}-${mySlot.servedCount}`}
                    className={`animate-plate-swap ${sippingAnim ? 'animate-sip-tilt' : ''}`}
                  >
                    <PixelCafeSprite
                      itemId={mySlot.itemId}
                      level={mySlot.remainingSteps}
                      size="md"
                    />
                  </div>
                ) : (
                  <div className="w-12 h-12 border-2 border-dashed border-[#F7E9B8]/35 flex items-center justify-center opacity-60">
                    <PixelCafeSprite itemId="cay" level={0} size="sm" />
                  </div>
                )}

                <div className="text-left lg:text-center">
                  <div className="font-pixel text-[11px] font-bold text-[#F7E9B8]">
                    {myMenuItem ? myMenuItem.name : 'Masa Boş'}
                  </div>
                  {mySlot && (
                    <div className="font-pixel text-[10px] text-[#FFE600]">
                      {mySlot.remainingSteps > 0
                        ? `${mySlot.remainingSteps}/${mySlot.maxSteps} kaldı`
                        : 'Bitti!'}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {mySlot && mySlot.remainingSteps > 0 ? (
                  <button
                    type="button"
                    onClick={handleSipClick}
                    className="px-2.5 py-1 bg-[#2E6F4E] hover:bg-[#38865E] text-[#F7E9B8] border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs font-bold cursor-pointer active:translate-y-0.5"
                  >
                    {myMenuItem?.verb ?? 'İç'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOrderItem(mySlot?.itemId ?? 'cay')}
                    className="px-2.5 py-1 bg-[#D97706] hover:bg-[#F59E0B] text-white border-2 border-[#111] shadow-[2px_2px_0_#111] font-pixel text-xs font-bold cursor-pointer active:translate-y-0.5 animate-pulse"
                  >
                    {mySlot ? `${myMenuItem?.name ?? 'Çay'} Söyle` : 'Çay Söyle (15 ₺)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(true);
                    setReceiptOpen(false);
                  }}
                  className="px-2 py-1 bg-[#6B5046] hover:bg-[#7D5E52] text-[#F7E9B8] border-2 border-[#111] font-pixel text-xs cursor-pointer"
                  title="Menüyü Aç"
                >
                  Menü
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
