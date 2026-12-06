import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowLeft, Menu, SendHorizontal, Users } from 'lucide-react';
import type { DmMessage, User } from '../types';
import { formatMessageTime, parseMarkdown } from '../utils/markdown';

interface DmPanelProps {
  targetUser: User;
  currentUser: User;
  isTargetOnline: boolean;
  messages: DmMessage[];
  loading: boolean;
  onSendDm: (receiverId: number, content: string) => void;
  onBackToChannel: () => void;
  onOpenChannelsDrawer: () => void;
  onToggleMembers: () => void;
}

function getStatusColor(user: User, isOnline: boolean): string {
  if (!isOnline) return '#80848E';
  if (user.status === 'idle') return '#FAA61A';
  if (user.status === 'dnd') return '#F23F43';
  return '#23A55A';
}

function SpoilerSpan({ text }: { text: string }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      onClick={() => setRevealed((v) => !v)}
      title={revealed ? 'Hide' : 'Reveal spoiler'}
      className={`rounded px-1 py-0.5 cursor-pointer transition-colors ${
        revealed
          ? 'bg-white/10 text-[#DBDEE1]'
          : 'bg-[#1E1F22] text-transparent hover:bg-[#16171A] select-none'
      }`}
    >
      {text}
    </span>
  );
}

function renderDmText(content: string) {
  const tokens = parseMarkdown(content);
  return tokens.map((tok, idx) => {
    switch (tok.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-semibold text-white">
            {tok.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic">
            {tok.value}
          </em>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="bg-[var(--hz-bg-rail)] text-[#E0E2E6] px-1.5 py-0.5 rounded text-[13px] font-mono"
          >
            {tok.value}
          </code>
        );
      case 'spoiler':
        return <SpoilerSpan key={idx} text={tok.value} />;
      case 'mention':
        return (
          <span
            key={idx}
            className="bg-[#FAA61A]/20 text-[#FEE75C] px-1 rounded font-medium"
          >
            {tok.value}
          </span>
        );
      case 'url':
        return (
          <a
            key={idx}
            href={tok.value}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#00A8FC] hover:underline break-all"
          >
            {tok.value}
          </a>
        );
      default:
        return <span key={idx}>{tok.value}</span>;
    }
  });
}

export function DmPanel({
  targetUser,
  currentUser,
  isTargetOnline,
  messages,
  loading,
  onSendDm,
  onBackToChannel,
  onOpenChannelsDrawer,
  onToggleMembers,
}: DmPanelProps) {
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, targetUser.id]);

  function submit() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendDm(targetUser.id, trimmed);
    setDraft('');
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  const targetName = targetUser.displayName || targetUser.username;

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-[var(--hz-bg-chat)] h-full">
      {/* DM Header */}
      <header className="h-12 px-4 flex items-center justify-between border-b border-black/25 shadow-sm shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenChannelsDrawer}
            className="md:hidden text-[#B5BAC1] hover:text-white p-1 -ml-1"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onBackToChannel}
            className="flex items-center gap-1 text-xs font-medium text-[#B5BAC1] hover:text-white bg-[var(--hz-bg-panel)] hover:bg-[var(--hz-bg-hover)] px-2.5 py-1.5 rounded-md transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Channel</span>
          </button>

          <div className="relative shrink-0">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
              style={{ backgroundColor: targetUser.avatarColor }}
            >
              {targetName.slice(0, 2).toUpperCase()}
            </div>
            <span
              className="w-2.5 h-2.5 rounded-full border-2 border-[var(--hz-bg-chat)] absolute -bottom-0.5 -right-0.5"
              style={{ backgroundColor: getStatusColor(targetUser, isTargetOnline) }}
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <h2 className="font-semibold text-white text-sm truncate">{targetName}</h2>
              <span className="text-xs text-[#949BA4] truncate">@{targetUser.username}</span>
            </div>
            {targetUser.customStatus && (
              <p className="text-[11px] text-[#949BA4] truncate leading-tight">
                {targetUser.customStatus}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMembers}
          title="Member List"
          className="text-[#B5BAC1] hover:text-white p-1.5 rounded hover:bg-[var(--hz-bg-hover)] cursor-pointer"
        >
          <Users className="w-5 h-5" />
        </button>
      </header>

      {/* DM Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
        {loading ? (
          <div className="text-sm text-[#949BA4] py-8 text-center">
            Loading direct messages...
          </div>
        ) : messages.length === 0 ? (
          <div className="py-12 px-2">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center text-xl font-bold text-white mb-3"
              style={{ backgroundColor: targetUser.avatarColor }}
            >
              {targetName.slice(0, 2).toUpperCase()}
            </div>
            <h3 className="text-2xl font-bold text-white">{targetName}</h3>
            <p className="text-sm text-[#949BA4] mt-1">
              This is the beginning of your direct message history with{' '}
              <span className="text-white font-medium">{targetName}</span>.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const prev = idx > 0 ? messages[idx - 1] : null;
            const grouped =
              prev !== null &&
              prev.senderId === msg.senderId &&
              prev.createdAt.slice(0, 16) === msg.createdAt.slice(0, 16);
            const senderName =
              msg.senderId === currentUser.id
                ? currentUser.displayName || currentUser.username
                : msg.senderDisplayName || msg.senderUsername;

            if (grouped) {
              return (
                <div
                  key={msg.id}
                  className="pl-12 pr-2 py-0.5 hover:bg-black/10 rounded"
                >
                  <p className="text-[15px] leading-snug text-[#DBDEE1] whitespace-pre-wrap break-words">
                    {renderDmText(msg.content)}
                  </p>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className="flex items-start gap-3 px-2 py-1.5 mt-2 hover:bg-black/10 rounded"
              >
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5"
                  style={{ backgroundColor: msg.senderAvatarColor }}
                >
                  {senderName.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-[15px] text-white">
                      {senderName}
                    </span>
                    <span className="text-[11px] text-[#949BA4]">
                      {formatMessageTime(msg.createdAt)}
                    </span>
                  </div>
                  <p className="text-[15px] leading-snug text-[#DBDEE1] whitespace-pre-wrap break-words mt-0.5">
                    {renderDmText(msg.content)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* DM Input */}
      <form onSubmit={handleSubmit} className="px-4 pb-4 pt-1 shrink-0">
        <div className="flex items-end gap-2 bg-[var(--hz-bg-input)] rounded-lg px-3 py-2">
          <textarea
            rows={1}
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message @${targetName}...`}
            className="flex-1 bg-transparent text-[#DBDEE1] placeholder-[#6D6F78] text-[15px] resize-none outline-none max-h-36 py-1"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="p-2 rounded-md bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0"
          >
            <SendHorizontal className="w-4 h-4" />
          </button>
        </div>
      </form>
    </main>
  );
}
