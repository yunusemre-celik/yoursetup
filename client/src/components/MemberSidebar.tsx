import { Crown, MessageSquare, X } from 'lucide-react';
import type { User } from '../types';

interface MemberSidebarProps {
  users: User[];
  currentUserId: number;
  onlineUserIds: Set<number>;
  activeDmUserId: number | null;
  unreadDms: Record<number, number>;
  onSelectDmUser: (user: User) => void;
  onCloseMobile?: () => void;
}

function getStatusDotColor(user: User, isOnline: boolean): string {
  if (!isOnline) return '#80848E';
  if (user.status === 'idle') return '#FAA61A';
  if (user.status === 'dnd') return '#F23F43';
  return '#23A55A';
}

export function MemberSidebar({
  users,
  currentUserId,
  onlineUserIds,
  activeDmUserId,
  unreadDms,
  onSelectDmUser,
  onCloseMobile,
}: MemberSidebarProps) {
  const online = users.filter((u) => onlineUserIds.has(u.id));
  const offline = users.filter((u) => !onlineUserIds.has(u.id));

  function renderUserRow(u: User, isOnline: boolean) {
    const isSelf = u.id === currentUserId;
    const isActiveDm = activeDmUserId === u.id;
    const unreadCount = unreadDms[u.id] ?? 0;
    const label = u.displayName || u.username;

    return (
      <div
        key={u.id}
        onClick={() => {
          if (!isSelf) {
            onSelectDmUser(u);
            onCloseMobile?.();
          }
        }}
        title={isSelf ? label : `${label} ile özel mesajlaş`}
        className={`group flex items-center justify-between gap-2 px-2 py-1.5 rounded-md transition-colors ${
          isActiveDm
            ? 'bg-[var(--hz-accent)]/25 ring-1 ring-[var(--hz-accent)]/50'
            : !isSelf
              ? 'cursor-pointer hover:bg-[var(--hz-bg-hover)]'
              : ''
        } ${!isOnline && !isActiveDm ? 'opacity-50 hover:opacity-80' : ''}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
              style={{ backgroundColor: u.avatarColor }}
            >
              {label.slice(0, 2).toUpperCase()}
            </div>
            <span
              className="w-3 h-3 rounded-full border-2 border-[var(--hz-bg-sidebar)] absolute -bottom-0.5 -right-0.5"
              style={{ backgroundColor: getStatusDotColor(u, isOnline) }}
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span
                className={`text-sm font-medium truncate ${
                  isOnline ? 'text-[#DBDEE1]' : 'text-[#949BA4]'
                }`}
              >
                {label}
              </span>
              {u.isAdmin && (
                <Crown className="w-3.5 h-3.5 text-[#FAA61A] shrink-0" />
              )}
            </div>
            {u.customStatus && (
              <div className="text-[11px] text-[#949BA4] truncate leading-tight">
                {u.customStatus}
              </div>
            )}
          </div>
        </div>

        {!isSelf && (
          <div className="flex items-center gap-1 shrink-0">
            {unreadCount > 0 ? (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#F23F43] text-white text-[10px] font-bold flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : (
              <MessageSquare className="w-3.5 h-3.5 text-[#949BA4] opacity-0 group-hover:opacity-100 transition-opacity" />
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside className="w-60 bg-[var(--hz-bg-sidebar)] border-l border-black/20 flex flex-col h-full select-none shrink-0">
      <div className="h-12 px-4 flex items-center justify-between border-b border-black/25 shrink-0">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#949BA4]">
          Üyeler — {users.length}
        </span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden text-[#949BA4] hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4] px-2 mb-1.5">
            Çevrimiçi — {online.length}
          </div>
          <div className="space-y-1">
            {online.map((u) => renderUserRow(u, true))}
          </div>
        </div>

        {offline.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4] px-2 mb-1.5">
              Çevrimdışı — {offline.length}
            </div>
            <div className="space-y-1">
              {offline.map((u) => renderUserRow(u, false))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
