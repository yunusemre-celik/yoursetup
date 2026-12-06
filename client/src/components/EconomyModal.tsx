import { useEffect, useState } from 'react';
import { Coffee, Receipt, Trophy, X } from 'lucide-react';
import { api } from '../api';
import type { LeaderboardEntry, LedgerTransaction } from '../types';

interface EconomyModalProps {
  open: boolean;
  onClose: () => void;
  currentUserId: number;
}

export function EconomyModal({ open, onClose, currentUserId }: EconomyModalProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    api
      .getEconomyLeaderboard()
      .then((res) => {
        setEntries(res.entries);
        setTransactions(res.recentTransactions);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#26231F] rounded-none border-4 border-[#111] shadow-[6px_6px_0_#000] overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#4A352D] border-b-4 border-[#111] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Coffee className="w-5 h-5 text-[#FFE600]" />
            <h2 className="font-pixel font-bold text-[#F7E9B8] text-lg tracking-wide">
              KIRAATHANE VERESİYE DEFTERİ
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#F7E9B8]/70 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 bg-[#2B3A32]">
          {loading ? (
            <div className="text-center py-8 text-sm text-[#F7E9B8]/70 font-pixel">
              Defter açılıyor...
            </div>
          ) : (
            <>
              {/* Leaderboard */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-pixel uppercase tracking-wider text-[#FFE600]">
                  <Trophy className="w-4 h-4" />
                  <span>Bakiye Sıralaması</span>
                </div>
                <div className="space-y-1.5">
                  {entries.map((entry, idx) => {
                    const isMe = entry.userId === currentUserId;
                    const isDebt = entry.balance < 0;
                    return (
                      <div
                        key={entry.userId}
                        className={`flex items-center justify-between gap-3 px-3 py-2.5 border-2 border-[#111] ${
                          isMe ? 'bg-[#3B5949]' : 'bg-[#222D27]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-pixel text-sm font-bold text-[#FFE600] w-6 text-center shrink-0">
                            #{idx + 1}
                          </span>
                          <div
                            className="w-7 h-7 border-2 border-[#111] flex items-center justify-center text-xs font-bold text-white shrink-0"
                            style={{ backgroundColor: entry.avatarColor }}
                          >
                            {entry.displayName.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {entry.displayName}
                              {isMe && (
                                <span className="ml-1.5 text-[10px] text-[#FFE600] font-pixel">
                                  (SEN)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#B5C9BE]">
                              {entry.wins} galibiyet · {entry.tabsPaid} hesap ödedi
                            </div>
                          </div>
                        </div>

                        <div
                          className={`font-pixel text-base font-bold shrink-0 px-2.5 py-1 border-2 border-[#111] ${
                            isDebt
                              ? 'bg-[#7A1B1B] text-[#FFB3B3]'
                              : 'bg-[#1D4E32] text-[#7CFF9B]'
                          }`}
                        >
                          {entry.balance} ₺
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Transactions */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-pixel uppercase tracking-wider text-[#F7E9B8]">
                  <Receipt className="w-4 h-4" />
                  <span>Son Adisyon & Ödül Hareketleri</span>
                </div>
                {transactions.length === 0 ? (
                  <div className="text-xs text-[#B5C9BE] bg-[#222D27] border-2 border-[#111] p-3">
                    Henüz oyun hesabı kesilmedi. İlk UNO masasını kurup çayları söyleyin!
                  </div>
                ) : (
                  <div className="space-y-1">
                    {transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-2 bg-[#1D2520] border border-[#111] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-white">{tx.displayName}</span>
                          <span className="text-[#B5C9BE]"> — {tx.description}</span>
                        </div>
                        <span
                          className={`font-pixel font-bold shrink-0 ${
                            tx.amount >= 0 ? 'text-[#57F287]' : 'text-[#FF6B6B]'
                          }`}
                        >
                          {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} ₺
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
