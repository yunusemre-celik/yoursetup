import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  ExternalLink,
  Hash,
  Menu,
  Pencil,
  Pin,
  Plus,
  Search,
  SendHorizontal,
  SmilePlus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Channel, LinkPreview, Message, Poll, TypingUser, User } from '../types';
import {
  extractFirstUrl,
  formatMessageTime,
  parseMarkdown,
} from '../utils/markdown';

interface ChatAreaProps {
  channel: Channel | null;
  currentUser: User;
  users: User[];
  messages: Message[];
  polls: Poll[];
  typingUsers: TypingUser[];
  loading: boolean;
  onSendMessage: (content: string, replyToId?: number) => void;
  onEditMessage: (messageId: number, content: string) => Promise<void>;
  onDeleteMessage: (messageId: number) => Promise<void>;
  onTogglePin: (messageId: number) => Promise<void>;
  onToggleReaction: (messageId: number, emoji: string) => Promise<void>;
  onCreatePoll: (question: string, options: string[]) => Promise<void>;
  onVotePoll: (pollId: number, optionIndex: number) => Promise<void>;
  onDeletePoll: (pollId: number) => Promise<void>;
  onTypingStart: () => void;
  onOpenChannelsDrawer: () => void;
  onToggleMembers: () => void;
}

const QUICK_EMOJIS = ['😂', '🔥', '👍', '💀', '❤️', '👀'];

const linkPreviewCache = new Map<string, LinkPreview | null>();
const linkPreviewInFlight = new Map<string, Promise<LinkPreview | null>>();

function fetchLinkPreviewCached(url: string): Promise<LinkPreview | null> {
  if (linkPreviewCache.has(url)) {
    return Promise.resolve(linkPreviewCache.get(url) ?? null);
  }
  const existing = linkPreviewInFlight.get(url);
  if (existing) return existing;

  const promise = api
    .getLinkPreview(url)
    .then((data) => {
      const valid = data && (data.title || data.description) ? data : null;
      linkPreviewCache.set(url, valid);
      linkPreviewInFlight.delete(url);
      return valid;
    })
    .catch(() => {
      linkPreviewCache.set(url, null);
      linkPreviewInFlight.delete(url);
      return null;
    });

  linkPreviewInFlight.set(url, promise);
  return promise;
}

function LinkPreviewCard({ url }: { url: string }) {
  const [preview, setPreview] = useState<LinkPreview | null>(() =>
    linkPreviewCache.get(url) ?? null
  );

  useEffect(() => {
    if (linkPreviewCache.has(url)) {
      setPreview(linkPreviewCache.get(url) ?? null);
      return;
    }
    let cancelled = false;
    void fetchLinkPreviewCached(url).then((res) => {
      if (!cancelled) setPreview(res);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!preview || (!preview.title && !preview.description)) return null;

  return (
    <a
      href={preview.url || url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-1.5 block max-w-md rounded-md bg-[var(--hz-bg-sidebar)] border-l-4 border-[var(--hz-accent)] px-3 py-2 hover:bg-[var(--hz-bg-hover)] transition-colors"
    >
      <div className="flex items-center justify-between gap-2 text-[11px] text-[#949BA4]">
        <span className="truncate font-medium">
          {preview.siteName || new URL(url).hostname}
        </span>
        <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
      </div>
      {preview.title && (
        <div className="text-xs font-semibold text-[#00A8FC] mt-0.5 line-clamp-1">
          {preview.title}
        </div>
      )}
      {preview.description && (
        <div className="text-xs text-[#B5BAC1] mt-0.5 line-clamp-2 leading-snug">
          {preview.description}
        </div>
      )}
    </a>
  );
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
          : 'bg-[var(--hz-bg-rail)] text-transparent hover:bg-black/60 select-none'
      }`}
    >
      {text}
    </span>
  );
}

function renderSafeMarkdown(content: string) {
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

function formatTypingLabel(typingUsers: TypingUser[]): string {
  if (typingUsers.length === 0) return '';
  if (typingUsers.length === 1) {
    return `${typingUsers[0].displayName || typingUsers[0].username} is typing...`;
  }
  if (typingUsers.length === 2) {
    const a = typingUsers[0].displayName || typingUsers[0].username;
    const b = typingUsers[1].displayName || typingUsers[1].username;
    return `${a} and ${b} are typing...`;
  }
  return 'Several people are typing...';
}

export function ChatArea({
  channel,
  currentUser,
  users,
  messages,
  polls,
  typingUsers,
  loading,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onTogglePin,
  onToggleReaction,
  onCreatePoll,
  onVotePoll,
  onDeletePoll,
  onTypingStart,
  onOpenChannelsDrawer,
  onToggleMembers,
}: ChatAreaProps) {
  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [emojiPickerMsgId, setEmojiPickerMsgId] = useState<number | null>(null);

  const [pinsOpen, setPinsOpen] = useState(false);
  const [pinnedMessages, setPinnedMessages] = useState<Message[]>([]);
  const [loadingPins, setLoadingPins] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Message[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Polls state
  const [pollFormOpen, setPollFormOpen] = useState(false);
  const [pollsExpanded, setPollsExpanded] = useState(true);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollError, setPollError] = useState<string | null>(null);
  const [creatingPoll, setCreatingPoll] = useState(false);

  // @Mention autocomplete state
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIndex, setMentionStartIndex] = useState<number>(-1);
  const [mentionIndex, setMentionIndex] = useState<number>(0);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  // Reset per-channel transient state when switching channel
  useEffect(() => {
    setReplyingTo(null);
    setEditingId(null);
    setEmojiPickerMsgId(null);
    setPinsOpen(false);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults(null);
    setPollFormOpen(false);
    setPollError(null);
    setMentionQuery(null);
  }, [channel?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, channel?.id]);

  // Refresh pins popover when opened
  useEffect(() => {
    if (!pinsOpen || !channel) return;
    let cancelled = false;
    setLoadingPins(true);
    api
      .getMessages(channel.id, { pinned: true, limit: 50 })
      .then((res) => {
        if (!cancelled) setPinnedMessages(res.messages);
      })
      .catch(() => {
        if (!cancelled) setPinnedMessages(messages.filter((m) => m.pinned));
      })
      .finally(() => {
        if (!cancelled) setLoadingPins(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pinsOpen, channel, messages]);

  const pinnedCount = useMemo(
    () => messages.filter((m) => m.pinned).length,
    [messages]
  );

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const list: Array<{ username: string; displayName: string; avatarColor: string; isEveryone?: boolean }> = [];
    if ('everyone'.startsWith(q) || q === '') {
      list.push({
        username: 'everyone',
        displayName: 'Everyone (@everyone)',
        avatarColor: '#FAA61A',
        isEveryone: true,
      });
    }
    for (const u of users) {
      if (
        u.username.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q)
      ) {
        list.push({
          username: u.username,
          displayName: u.displayName || u.username,
          avatarColor: u.avatarColor,
        });
      }
    }
    return list.slice(0, 7);
  }, [mentionQuery, users]);

  function updateMentionState(val: string, cursorPos: number | null) {
    const pos = cursorPos ?? val.length;
    const before = val.slice(0, pos);
    const match = before.match(/(?:^|\s)@([a-zA-Z0-9_.-]*)$/);
    if (match) {
      const atIdx = before.lastIndexOf('@');
      setMentionQuery(match[1]);
      setMentionStartIndex(atIdx);
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
      setMentionStartIndex(-1);
    }
  }

  function insertMention(username: string) {
    if (mentionStartIndex < 0) return;
    const el = textareaRef.current;
    const cursorPos = el?.selectionStart ?? draft.length;
    const before = draft.slice(0, mentionStartIndex);
    const after = draft.slice(cursorPos);
    const inserted = `@${username} `;
    const next = `${before}${inserted}${after}`;
    setDraft(next);
    setMentionQuery(null);
    setMentionStartIndex(-1);
    requestAnimationFrame(() => {
      if (el) {
        const nextCursor = before.length + inserted.length;
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  function handleDraftChange(val: string, cursorPos: number | null) {
    setDraft(val);
    updateMentionState(val, cursorPos);
    if (val.trim()) {
      const now = Date.now();
      if (now - lastTypingEmitRef.current >= 2000) {
        lastTypingEmitRef.current = now;
        onTypingStart();
      }
    }
  }

  function submit() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed, replyingTo?.id);
    setDraft('');
    setReplyingTo(null);
    setMentionQuery(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (mentionQuery !== null && mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((i) => (i + 1) % mentionCandidates.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const selected = mentionCandidates[mentionIndex] ?? mentionCandidates[0];
        if (selected) insertMention(selected.username);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionQuery(null);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape' && replyingTo) {
      setReplyingTo(null);
    }
  }

  async function handlePollSubmit(e: FormEvent) {
    e.preventDefault();
    setPollError(null);
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q) {
      setPollError('Poll question cannot be empty.');
      return;
    }
    if (opts.length < 2) {
      setPollError('Please enter at least 2 options.');
      return;
    }
    setCreatingPoll(true);
    try {
      await onCreatePoll(q, opts);
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollFormOpen(false);
      setPollsExpanded(true);
    } catch (err: unknown) {
      setPollError(err instanceof Error ? err.message : 'Could not create poll.');
    } finally {
      setCreatingPoll(false);
    }
  }

  async function saveEdit(msgId: number) {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    try {
      await onEditMessage(msgId, trimmed);
      setEditingId(null);
      setEditDraft('');
    } catch {
      // keep edit open on error
    }
  }

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    if (!channel) return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const res = await api.getMessages(channel.id, { q, limit: 50 });
      setSearchResults(res.messages);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  const typingLabel = formatTypingLabel(typingUsers);

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-[var(--hz-bg-chat)] h-full relative">
      {/* Channel Header */}
      <header className="h-12 px-4 flex items-center justify-between border-b border-black/25 shadow-sm shrink-0 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenChannelsDrawer}
            className="md:hidden text-[#B5BAC1] hover:text-white p-1 -ml-1"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Hash className="w-5 h-5 text-[#80848E] shrink-0" />
          <h2 className="font-semibold text-white truncate">
            {channel?.name ?? 'general'}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Poll Button */}
          <button
            type="button"
            onClick={() => {
              setPinsOpen(false);
              setPollFormOpen((v) => !v);
            }}
            title="Create Poll"
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium hover:bg-[var(--hz-bg-hover)] cursor-pointer transition-colors ${
              pollFormOpen
                ? 'bg-[var(--hz-bg-hover)] text-white'
                : 'text-[#B5BAC1] hover:text-white'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span className="hidden sm:inline">Poll</span>
          </button>

          {/* Search Toggle */}
          {searchOpen ? (
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-[var(--hz-bg-rail)] rounded-md px-2 py-1 border border-white/10"
            >
              <Search className="w-3.5 h-3.5 text-[#949BA4] mr-1.5 shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value.trim()) setSearchResults(null);
                }}
                placeholder="Search in channel..."
                className="bg-transparent text-xs text-white placeholder-[#6D6F78] outline-none w-32 sm:w-44"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                  setSearchResults(null);
                }}
                className="text-[#949BA4] hover:text-white ml-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPinsOpen(false);
                setSearchOpen(true);
              }}
              title="Search Messages"
              className="text-[#B5BAC1] hover:text-white p-1.5 rounded hover:bg-[var(--hz-bg-hover)] cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          {/* Pinned Messages Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setPinsOpen((v) => !v)}
              title="Pinned Messages"
              className={`relative p-1.5 rounded hover:bg-[var(--hz-bg-hover)] cursor-pointer transition-colors ${
                pinsOpen ? 'text-white bg-[var(--hz-bg-hover)]' : 'text-[#B5BAC1] hover:text-white'
              }`}
            >
              <Pin className="w-4 h-4" />
              {pinnedCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[var(--hz-accent)] text-[9px] font-bold text-white flex items-center justify-center">
                  {pinnedCount > 9 ? '9+' : pinnedCount}
                </span>
              )}
            </button>

            {pinsOpen && (
              <div className="absolute right-0 top-10 z-30 w-80 sm:w-96 max-h-96 flex flex-col bg-[var(--hz-bg-sidebar)] border border-white/10 rounded-lg shadow-2xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-[var(--hz-bg-panel)] border-b border-black/25 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Pin className="w-3.5 h-3.5 text-[#FAA61A]" />
                    <span>Pinned Messages</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPinsOpen(false)}
                    className="text-[#949BA4] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                  {loadingPins ? (
                    <div className="text-xs text-[#949BA4] text-center py-6">
                      Loading...
                    </div>
                  ) : pinnedMessages.length === 0 ? (
                    <div className="text-xs text-[#949BA4] text-center py-6">
                      No pinned messages in this channel.
                    </div>
                  ) : (
                    pinnedMessages.map((pm) => (
                      <div
                        key={pm.id}
                        className="bg-[var(--hz-bg-chat)] rounded-md p-2.5 border border-white/5"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white shrink-0"
                              style={{ backgroundColor: pm.avatarColor }}
                            >
                              {(pm.displayName || pm.username).slice(0, 2).toUpperCase()}
                            </span>
                            <span className="text-xs font-semibold text-white truncate">
                              {pm.displayName || pm.username}
                            </span>
                            <span className="text-[10px] text-[#949BA4]">
                              {formatMessageTime(pm.createdAt)}
                            </span>
                          </div>
                          <button
                            type="button"
                            title="Unpin"
                            onClick={() => void onTogglePin(pm.id)}
                            className="text-[#949BA4] hover:text-[#FA777C] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-xs text-[#DBDEE1] whitespace-pre-wrap break-words">
                          {renderSafeMarkdown(pm.content)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMembers}
            title="Member List"
            className="text-[#B5BAC1] hover:text-white p-1.5 rounded hover:bg-[var(--hz-bg-hover)] cursor-pointer"
          >
            <Users className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Inline Poll Creation Form */}
      {pollFormOpen && (
        <form
          onSubmit={handlePollSubmit}
          className="bg-[var(--hz-bg-sidebar)] border-b border-black/25 px-4 py-3 space-y-2.5 shrink-0"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-[var(--hz-accent)]" />
              New Poll
            </span>
            <button
              type="button"
              onClick={() => setPollFormOpen(false)}
              className="text-[#949BA4] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            maxLength={200}
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            placeholder="Poll question (e.g. What should we play tonight?)"
            className="w-full bg-[var(--hz-bg-rail)] text-xs text-white rounded-md px-3 py-2 outline-none focus:ring-1 focus:ring-[var(--hz-accent)]"
          />
          <div className="space-y-1.5">
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={80}
                  value={opt}
                  onChange={(e) =>
                    setPollOptions((prev) =>
                      prev.map((v, i) => (i === idx ? e.target.value : v))
                    )
                  }
                  placeholder={`Option ${idx + 1}`}
                  className="flex-1 bg-[var(--hz-bg-rail)] text-xs text-white rounded-md px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-[var(--hz-accent)]"
                />
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-[#949BA4] hover:text-[#FA777C] p-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {pollError && <div className="text-xs text-[#FA777C]">{pollError}</div>}
          <div className="flex items-center justify-between gap-2">
            {pollOptions.length < 6 ? (
              <button
                type="button"
                onClick={() => setPollOptions((prev) => [...prev, ''])}
                className="flex items-center gap-1 text-xs text-[var(--hz-accent)] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Option
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={creatingPoll}
              className="px-3.5 py-1.5 rounded-md bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {creatingPoll ? 'Creating...' : 'Post Poll'}
            </button>
          </div>
        </form>
      )}

      {/* Channel Polls Strip (collapsible) */}
      {polls.length > 0 && (
        <div className="bg-[var(--hz-bg-sidebar)]/80 border-b border-black/25 px-4 py-2 shrink-0">
          <button
            type="button"
            onClick={() => setPollsExpanded((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-[#DBDEE1] hover:text-white cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-[var(--hz-accent)]" />
              Active Polls ({polls.length})
            </span>
            {pollsExpanded ? (
              <ChevronUp className="w-4 h-4 text-[#949BA4]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#949BA4]" />
            )}
          </button>

          {pollsExpanded && (
            <div className="mt-2 space-y-2 max-h-56 overflow-y-auto pr-1">
              {polls.map((poll) => {
                const totalVotes = poll.options.reduce(
                  (sum, _, i) => sum + (poll.votes[i]?.length ?? 0),
                  0
                );
                const canDeletePoll =
                  poll.userId === currentUser.id || currentUser.isAdmin;

                return (
                  <div
                    key={poll.id}
                    className="bg-[var(--hz-bg-chat)] rounded-lg p-3 border border-white/5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">
                          {poll.question}
                        </div>
                        <div className="text-[10px] text-[#949BA4]">
                          {poll.username} • {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                        </div>
                      </div>
                      {canDeletePoll && (
                        <button
                          type="button"
                          title="Delete Poll"
                          onClick={() => void onDeletePoll(poll.id)}
                          className="text-[#949BA4] hover:text-[#FA777C] p-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1">
                      {poll.options.map((opt, idx) => {
                        const voters = poll.votes[idx] ?? [];
                        const count = voters.length;
                        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                        const votedByMe = voters.includes(currentUser.id);

                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => void onVotePoll(poll.id, idx)}
                            className={`relative w-full text-left rounded-md px-2.5 py-1.5 text-xs overflow-hidden border transition-colors cursor-pointer ${
                              votedByMe
                                ? 'border-[var(--hz-accent)] text-white'
                                : 'border-white/10 text-[#DBDEE1] hover:border-white/25'
                            }`}
                          >
                            <div
                              className="absolute inset-y-0 left-0 bg-[var(--hz-accent)]/25 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative flex items-center justify-between gap-2">
                              <span className="truncate font-medium">
                                {votedByMe ? '✓ ' : ''}
                                {opt}
                              </span>
                              <span className="text-[11px] font-mono text-[#B5BAC1] shrink-0">
                                {count} ({pct}%)
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Search Results Banner */}
      {searchResults !== null && (
        <div className="bg-[var(--hz-bg-sidebar)] border-b border-black/25 px-4 py-2.5 max-h-64 overflow-y-auto shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#B5BAC1]">
              {searching
                ? 'Searching...'
                : `${searchResults.length} ${searchResults.length === 1 ? 'result' : 'results'} for "${searchQuery}"`}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchResults(null);
                setSearchQuery('');
              }}
              className="text-xs text-[#949BA4] hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
          {searchResults.length === 0 && !searching ? (
            <div className="text-xs text-[#949BA4] py-2">No matching messages found.</div>
          ) : (
            <div className="space-y-1.5">
              {searchResults.map((sm) => (
                <div
                  key={sm.id}
                  className="bg-[var(--hz-bg-chat)] rounded px-2.5 py-1.5 text-xs border border-white/5"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-white">
                      {sm.displayName || sm.username}
                    </span>
                    <span className="text-[10px] text-[#949BA4]">
                      {formatMessageTime(sm.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#DBDEE1] mt-0.5 break-words">
                    {renderSafeMarkdown(sm.content)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Messages List */}
      <div
        className="flex-1 overflow-y-auto px-4 py-4 space-y-0.5"
        onClick={() => {
          if (emojiPickerMsgId !== null) setEmojiPickerMsgId(null);
        }}
      >
        {loading ? (
          <div className="text-sm text-[#949BA4] py-8 text-center">
            Loading messages...
          </div>
        ) : messages.length === 0 ? (
          <div className="py-12 px-2">
            <div className="w-14 h-14 rounded-full bg-[var(--hz-bg-hover)] flex items-center justify-center mb-3">
              <Hash className="w-8 h-8 text-white" />
            </div>
            <h3 className="text-2xl font-bold text-white">
              Welcome to #{channel?.name ?? 'general'}!
            </h3>
            <p className="text-sm text-[#949BA4] mt-1">
              No messages in this channel yet. Be the first to say hello.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const prev = idx > 0 ? messages[idx - 1] : null;
            const grouped =
              prev !== null &&
              prev.userId === msg.userId &&
              !msg.replyTo &&
              prev.createdAt.slice(0, 16) === msg.createdAt.slice(0, 16);

            const isOwn = msg.userId === currentUser.id;
            const canDelete = isOwn || currentUser.isAdmin;
            const isEditing = editingId === msg.id;
            const authorLabel = msg.displayName || msg.username;
            const firstUrl = extractFirstUrl(msg.content);

            const actionToolbar = (
              <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute right-2 -top-3 z-10 flex items-center gap-0.5 bg-[var(--hz-bg-sidebar)] border border-white/10 rounded-md px-1 py-0.5 shadow-lg">
                <button
                  type="button"
                  title="Add Reaction"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEmojiPickerMsgId(emojiPickerMsgId === msg.id ? null : msg.id);
                  }}
                  className="p-1 rounded text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover)] cursor-pointer"
                >
                  <SmilePlus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Reply"
                  onClick={() => setReplyingTo(msg)}
                  className="p-1 rounded text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover)] cursor-pointer"
                >
                  <CornerUpLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={msg.pinned ? 'Unpin' : 'Pin'}
                  onClick={() => void onTogglePin(msg.id)}
                  className={`p-1 rounded hover:bg-[var(--hz-bg-hover)] cursor-pointer ${
                    msg.pinned ? 'text-[#FAA61A]' : 'text-[#B5BAC1] hover:text-white'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                {isOwn && (
                  <button
                    type="button"
                    title="Edit"
                    onClick={() => {
                      setEditingId(msg.id);
                      setEditDraft(msg.content);
                    }}
                    className="p-1 rounded text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover)] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    title="Delete"
                    onClick={() => void onDeleteMessage(msg.id)}
                    className="p-1 rounded text-[#B5BAC1] hover:text-[#FA777C] hover:bg-[var(--hz-bg-hover)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                {emojiPickerMsgId === msg.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-8 z-20 flex items-center gap-1 bg-[var(--hz-bg-panel)] border border-white/10 rounded-lg px-2 py-1 shadow-xl"
                  >
                    {QUICK_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          void onToggleReaction(msg.id, emoji);
                          setEmojiPickerMsgId(null);
                        }}
                        className="text-base hover:scale-125 transition-transform px-1 py-0.5 cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );

            const bodyContent = isEditing ? (
              <div className="mt-1 space-y-1">
                <input
                  type="text"
                  autoFocus
                  maxLength={2000}
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void saveEdit(msg.id);
                    } else if (e.key === 'Escape') {
                      setEditingId(null);
                    }
                  }}
                  className="w-full bg-[var(--hz-bg-input)] text-[#DBDEE1] text-sm rounded px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-[var(--hz-accent)]"
                />
                <div className="flex items-center gap-2 text-[11px] text-[#949BA4]">
                  <button
                    type="button"
                    onClick={() => void saveEdit(msg.id)}
                    className="text-[#57F287] hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Check className="w-3 h-3" /> Save (Enter)
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="hover:text-white cursor-pointer"
                  >
                    Cancel (Esc)
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-[15px] leading-snug text-[#DBDEE1] whitespace-pre-wrap break-words">
                  {renderSafeMarkdown(msg.content)}
                  {msg.editedAt && (
                    <span className="text-[10px] text-[#949BA4] ml-1.5 select-none">
                      (edited)
                    </span>
                  )}
                </p>
                {firstUrl && <LinkPreviewCard url={firstUrl} />}
              </>
            );

            const reactionsRow = msg.reactions && msg.reactions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 mt-1.5">
                {msg.reactions.map((r) => {
                  const reacted = r.userIds.includes(currentUser.id);
                  return (
                    <button
                      key={r.emoji}
                      type="button"
                      onClick={() => void onToggleReaction(msg.id, r.emoji)}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs border transition-colors cursor-pointer ${
                        reacted
                          ? 'bg-[var(--hz-accent)]/25 border-[var(--hz-accent)] text-white'
                          : 'bg-[var(--hz-bg-sidebar)] border-white/10 text-[#B5BAC1] hover:border-white/25'
                      }`}
                    >
                      <span>{r.emoji}</span>
                      <span className="font-mono text-[11px]">{r.userIds.length}</span>
                    </button>
                  );
                })}
              </div>
            );

            if (grouped) {
              return (
                <div
                  key={msg.id}
                  className={`relative pl-12 pr-2 py-0.5 hover:bg-black/15 rounded group ${
                    msg.pinned ? 'bg-[#FAA61A]/5 border-l-2 border-[#FAA61A]' : ''
                  }`}
                >
                  {actionToolbar}
                  {bodyContent}
                  {reactionsRow}
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className={`relative px-2 py-1.5 mt-2 hover:bg-black/15 rounded group ${
                  msg.pinned ? 'bg-[#FAA61A]/5 border-l-2 border-[#FAA61A]' : ''
                }`}
              >
                {actionToolbar}

                {/* Quoted Reply Banner */}
                {msg.replyTo && (
                  <div className="flex items-center gap-1.5 text-xs text-[#949BA4] ml-5 mb-1 truncate">
                    <CornerUpLeft className="w-3.5 h-3.5 text-[#80848E] shrink-0" />
                    <span className="font-semibold text-[#B5BAC1] shrink-0">
                      {msg.replyTo.displayName || msg.replyTo.username}
                    </span>
                    <span className="truncate opacity-80">{msg.replyTo.content}</span>
                  </div>
                )}

                <div className="flex items-start gap-3">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5"
                    style={{ backgroundColor: msg.avatarColor }}
                  >
                    {authorLabel.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-semibold text-[15px] text-white">
                        {authorLabel}
                      </span>
                      <span className="text-[11px] text-[#949BA4]">
                        {formatMessageTime(msg.createdAt)}
                      </span>
                      {msg.pinned && (
                        <Pin className="w-3 h-3 text-[#FAA61A] inline shrink-0" />
                      )}
                    </div>
                    <div className="mt-0.5">
                      {bodyContent}
                      {reactionsRow}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Typing Indicator + Reply Banner + @Mention Autocomplete + Message Input */}
      <div className="px-4 pb-4 pt-1 shrink-0 relative">
        {mentionQuery !== null && mentionCandidates.length > 0 && (
          <div className="absolute left-4 right-4 bottom-full mb-1 z-30 bg-[var(--hz-bg-sidebar)] border border-white/10 rounded-lg shadow-2xl overflow-hidden py-1">
            {mentionCandidates.map((cand, idx) => (
              <button
                key={cand.username}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertMention(cand.username);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                  idx === mentionIndex
                    ? 'bg-[var(--hz-accent)] text-white'
                    : 'text-[#DBDEE1] hover:bg-[var(--hz-bg-hover)]'
                }`}
              >
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                  style={{ backgroundColor: cand.avatarColor }}
                >
                  {cand.isEveryone ? '@' : cand.displayName.slice(0, 2).toUpperCase()}
                </span>
                <span className="font-semibold truncate">{cand.displayName}</span>
                {!cand.isEveryone && (
                  <span
                    className={`text-[11px] truncate ${
                      idx === mentionIndex ? 'text-white/80' : 'text-[#949BA4]'
                    }`}
                  >
                    @{cand.username}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        {typingLabel && (
          <div className="text-xs text-[#B5BAC1] px-1 pb-1.5 flex items-center gap-1.5">
            <span className="inline-flex gap-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--hz-accent)] animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--hz-accent)] animate-bounce [animation-delay:120ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--hz-accent)] animate-bounce [animation-delay:240ms]" />
            </span>
            <span>{typingLabel}</span>
          </div>
        )}

        {replyingTo && (
          <div className="flex items-center justify-between gap-2 bg-[var(--hz-bg-sidebar)] border border-b-0 border-white/10 rounded-t-lg px-3 py-1.5 text-xs text-[#B5BAC1]">
            <div className="flex items-center gap-1.5 min-w-0">
              <CornerUpLeft className="w-3.5 h-3.5 text-[var(--hz-accent)] shrink-0" />
              <span className="shrink-0">
                Replying to{' '}
                <strong className="text-white">
                  {replyingTo.displayName || replyingTo.username}
                </strong>
                :
              </span>
              <span className="truncate text-[#949BA4]">{replyingTo.content}</span>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              className="text-[#949BA4] hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div
            className={`flex items-end gap-2 bg-[var(--hz-bg-input)] px-3 py-2 ${
              replyingTo ? 'rounded-b-lg' : 'rounded-lg'
            }`}
          >
            <textarea
              ref={textareaRef}
              rows={1}
              maxLength={2000}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value, e.target.selectionStart)}
              onKeyDown={handleKeyDown}
              placeholder={`Message #${channel?.name ?? 'general'}...`}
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
      </div>
    </main>
  );
}
