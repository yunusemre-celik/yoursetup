import { Coffee, Gamepad2, Users, X } from 'lucide-react';
import type { Okey101State, UnoState } from '../types';
import { PixelUnoCard } from './pixel/PixelUnoCard';
import { PixelOkeyTile } from './pixel/PixelOkeyTile';

interface GamesHubModalProps {
  open: boolean;
  onClose: () => void;
  unoState: UnoState | null;
  okeyState: Okey101State | null;
  onOpenUno: () => void;
  onOpenOkey: () => void;
  onOpenEconomy: () => void;
  userBalance: number;
}

export function GamesHubModal({
  open,
  onClose,
  unoState,
  okeyState,
  onOpenUno,
  onOpenOkey,
  onOpenEconomy,
  userBalance,
}: GamesHubModalProps) {
  if (!open) return null;

  const unoPlayers = unoState?.players.length ?? 0;
  const unoActive = unoState?.status === 'playing';
  const okeyPlayers = okeyState?.players.length ?? 0;
  const okeyActive = okeyState?.status === 'playing';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#5C4339] border-4 border-[#111] shadow-[8px_8px_0_#000] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#4A352D] border-b-4 border-[#111] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gamepad2 className="w-5 h-5 text-[#FFE600]" />
            <h2 className="font-pixel font-bold text-[#F7E9B8] text-lg tracking-wider">
              CAFE GAME TABLES
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenEconomy();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#2E6F4E] hover:bg-[#38865E] text-[#F7E9B8] border-2 border-[#111] font-pixel text-xs font-bold cursor-pointer"
            >
              <Coffee className="w-3.5 h-3.5 text-[#FFE600]" />
              <span>Balance: {userBalance} ₺</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[#F7E9B8] hover:text-white bg-[#3A2821] border-2 border-[#111] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Game Cards Grid */}
        <div className="p-5 bg-[#3B8260] grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* UNO Card */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenUno();
            }}
            className="group text-left bg-[#4A352D] hover:bg-[#5C4339] border-4 border-[#111] shadow-[4px_4px_0_#111] hover:-translate-y-1 transition-all p-4 flex flex-col justify-between gap-4 cursor-pointer"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-pixel text-xl font-bold text-[#FFE600]">UNO</div>
                <p className="font-pixel text-xs text-[#F7E9B8]/85 mt-1">
                  108-card pixel-art deck · 2–6 players · Bot support · Tea &amp; Toast tab
                </p>
              </div>
              <div className="shrink-0 rotate-6 group-hover:rotate-12 transition-transform">
                <PixelUnoCard card={{ id: 'demo', color: 'wild', value: 'wild4' }} size="sm" />
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-[#111] pt-2.5">
              <span className="font-pixel text-xs text-[#F7E9B8] flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                {unoPlayers} {unoPlayers === 1 ? 'player' : 'players'}
              </span>
              <span
                className={`font-pixel text-xs font-bold px-2 py-0.5 border border-[#111] ${
                  unoActive ? 'bg-[#E51919] text-white' : 'bg-[#23A55A] text-white'
                }`}
              >
                {unoActive ? 'In Progress' : 'Join Table'}
              </span>
            </div>
          </button>

          {/* Okey 101 Card */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenOkey();
            }}
            className="group text-left bg-[#4A352D] hover:bg-[#5C4339] border-4 border-[#111] shadow-[4px_4px_0_#111] hover:-translate-y-1 transition-all p-4 flex flex-col justify-between gap-4 cursor-pointer"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-pixel text-xl font-bold text-[#FFE600]">OKEY 101</div>
                <p className="font-pixel text-xs text-[#F7E9B8]/85 mt-1">
                  106 tiles · 101 threshold · Auto-fills 4-player table with Cafe Bots when playing solo!
                </p>
              </div>
              <div className="shrink-0 flex -space-x-2 rotate-3 group-hover:rotate-6 transition-transform">
                <PixelOkeyTile
                  tile={{ id: 'd1', color: 'red', number: 11, isFalseJoker: false }}
                  size="sm"
                />
                <PixelOkeyTile
                  tile={{ id: 'd2', color: 'blue', number: 12, isFalseJoker: false }}
                  isOkey
                  size="sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-[#111] pt-2.5">
              <span className="font-pixel text-xs text-[#F7E9B8] flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                {okeyPlayers}/4 seats
              </span>
              <span
                className={`font-pixel text-xs font-bold px-2 py-0.5 border border-[#111] ${
                  okeyActive ? 'bg-[#E51919] text-white' : 'bg-[#23A55A] text-white'
                }`}
              >
                {okeyActive ? 'In Progress' : 'Join Table'}
              </span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
