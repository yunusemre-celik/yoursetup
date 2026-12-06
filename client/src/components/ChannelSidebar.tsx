import { useState, type FormEvent } from 'react';
import { ConnectionState } from 'livekit-client';
import {
  Check,
  Coffee,
  Gamepad2,
  Hash,
  HeadphoneOff,
  Headphones,
  LogOut,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Music,
  Palette,
  Pencil,
  PhoneOff,
  Plus,
  Settings,
  Shield,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Trash2,
  Tv,
  Volume2,
  X,
} from 'lucide-react';
import type { Channel, User, VoiceMember } from '../types';
import type { UseVoiceResult } from '../hooks/useVoice';

interface ChannelSidebarProps {
  appName?: string;
  currentUser: User;
  channels: Channel[];
  activeTextChannelId: number | null;
  unreadChannels: Set<number>;
  voiceState: Record<number, VoiceMember[]>;
  voice: UseVoiceResult;
  onSelectTextChannel: (channelId: number) => void;
  onCreateChannel: (name: string, type: 'text' | 'voice') => Promise<void>;
  onRenameChannel: (channelId: number, name: string) => Promise<void>;
  onDeleteChannel: (channelId: number) => Promise<void>;
  onOpenSettings: () => void;
  onOpenProfileModal: () => void;
  onOpenAdminModal: () => void;
  onOpenSoundboard: () => void;
  onOpenUno: () => void;
  onOpenWatch: () => void;
  onOpenWhiteboard: () => void;
  onOpenEconomy: () => void;
  unoActive?: boolean;
  unoPlayerCount?: number;
  watchPlaying?: boolean;
  onLogout: () => void;
  onCloseMobile?: () => void;
}

function getOwnStatusColor(status: User['status']): string {
  if (status === 'idle') return '#FAA61A';
  if (status === 'dnd') return '#F23F43';
  return '#23A55A';
}

function getOwnStatusText(user: User): string {
  if (user.customStatus) return user.customStatus;
  if (user.status === 'idle') return 'Boşta';
  if (user.status === 'dnd') return 'Rahatsız Etmeyin';
  return user.isAdmin ? 'Admin' : 'Çevrimiçi';
}

export function ChannelSidebar({
  appName = 'YourSetup',
  currentUser,
  channels,
  activeTextChannelId,
  unreadChannels,
  voiceState,
  voice,
  onSelectTextChannel,
  onCreateChannel,
  onRenameChannel,
  onDeleteChannel,
  onOpenSettings,
  onOpenProfileModal,
  onOpenAdminModal,
  onOpenSoundboard,
  onOpenUno,
  onOpenWatch,
  onOpenWhiteboard,
  onOpenEconomy,
  unoActive = false,
  unoPlayerCount = 0,
  watchPlaying = false,
  onLogout,
  onCloseMobile,
}: ChannelSidebarProps) {
  const [creatingType, setCreatingType] = useState<'text' | 'voice' | null>(null);
  const [newChannelName, setNewChannelName] = useState('');
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [volumePopoverUserId, setVolumePopoverUserId] = useState<number | null>(null);

  const textChannels = channels.filter((c) => c.type === 'text');
  const voiceChannels = channels.filter((c) => c.type === 'voice');
  const connectedVoiceChannel = voiceChannels.find(
    (c) => c.id === (voice.connectedChannelId ?? voice.connectingChannelId)
  );

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!creatingType || !newChannelName.trim()) return;
    await onCreateChannel(newChannelName.trim(), creatingType);
    setNewChannelName('');
    setCreatingType(null);
  }

  async function handleRenameSubmit(e: FormEvent, channelId: number) {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    try {
      await onRenameChannel(channelId, trimmed);
    } finally {
      setRenamingId(null);
      setRenameDraft('');
    }
  }

  function renderSignalIcon() {
    if (voice.connectionQuality === 'poor' || (voice.pingMs !== null && voice.pingMs >= 180)) {
      return <SignalLow className="w-3.5 h-3.5 text-[#F23F43] shrink-0" />;
    }
    if (voice.connectionQuality === 'good' || (voice.pingMs !== null && voice.pingMs >= 90)) {
      return <SignalMedium className="w-3.5 h-3.5 text-[#FAA61A] shrink-0" />;
    }
    return <SignalHigh className="w-3.5 h-3.5 text-[#23A55A] shrink-0" />;
  }

  const ownDisplayName = currentUser.displayName || currentUser.username;

  return (
    <aside className="w-64 bg-[var(--hz-bg-sidebar)] flex flex-col h-full select-none border-r border-black/20">
      {/* Server Header */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-black/25 shadow-sm shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-[var(--hz-accent)] flex items-center justify-center shrink-0">
            <Headphones className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-bold text-white truncate tracking-tight">{appName}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {currentUser.isAdmin && (
            <button
              type="button"
              title="Yönetici Paneli"
              onClick={onOpenAdminModal}
              className="text-[#FAA61A] hover:text-white hover:bg-[var(--hz-bg-hover)] p-1.5 rounded transition-colors cursor-pointer"
            >
              <Shield className="w-4 h-4" />
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="md:hidden text-[#949BA4] hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Channels Scroll Area */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
        {/* Text Channels */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4]">
              Metin Kanalları
            </span>
            {currentUser.isAdmin && (
              <button
                type="button"
                title="Metin kanalı ekle"
                onClick={() => setCreatingType('text')}
                className="text-[#949BA4] hover:text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="space-y-0.5">
            {textChannels.map((ch) => {
              const isActive = ch.id === activeTextChannelId;
              const isUnread = unreadChannels.has(ch.id) && !isActive;
              const isRenaming = renamingId === ch.id;

              if (isRenaming) {
                return (
                  <form
                    key={ch.id}
                    onSubmit={(e) => void handleRenameSubmit(e, ch.id)}
                    className="flex items-center gap-1 px-1.5 py-1 bg-[var(--hz-bg-rail)] rounded-md"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={32}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      className="flex-1 min-w-0 bg-transparent text-xs text-white outline-none px-1"
                    />
                    <button
                      type="submit"
                      className="text-[#23A55A] hover:text-white p-0.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      className="text-[#949BA4] hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={ch.id}
                  className={`group flex items-center justify-between rounded-md px-2 py-1.5 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[var(--hz-bg-hover)] text-white'
                      : isUnread
                        ? 'text-white hover:bg-[var(--hz-bg-hover)]'
                        : 'text-[#949BA4] hover:bg-[var(--hz-bg-hover)] hover:text-[#DBDEE1]'
                  }`}
                  onClick={() => {
                    onSelectTextChannel(ch.id);
                    onCloseMobile?.();
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Hash className="w-4 h-4 shrink-0 text-[#80848E]" />
                    <span className={`text-sm truncate ${isUnread ? 'font-semibold' : 'font-medium'}`}>
                      {ch.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isUnread && <span className="w-2 h-2 rounded-full bg-white" />}
                    {currentUser.isAdmin && (
                      <button
                        type="button"
                        title="Kanalı yeniden adlandır"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(ch.id);
                          setRenameDraft(ch.name);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-[#949BA4] hover:text-white p-0.5 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
                    {currentUser.isAdmin && textChannels.length > 1 && (
                      <button
                        type="button"
                        title="Kanalı sil"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onDeleteChannel(ch.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-[#949BA4] hover:text-[#FA777C] p-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Voice Channels */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4]">
              Ses Kanalları
            </span>
            {currentUser.isAdmin && (
              <button
                type="button"
                title="Ses kanalı ekle"
                onClick={() => setCreatingType('voice')}
                className="text-[#949BA4] hover:text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="space-y-1">
            {voiceChannels.map((ch) => {
              const members = voiceState[ch.id] ?? [];
              const isConnected = voice.connectedChannelId === ch.id;
              const isRenaming = renamingId === ch.id;

              return (
                <div key={ch.id}>
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => void handleRenameSubmit(e, ch.id)}
                      className="flex items-center gap-1 px-1.5 py-1 bg-[var(--hz-bg-rail)] rounded-md"
                    >
                      <input
                        type="text"
                        autoFocus
                        maxLength={32}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        className="flex-1 min-w-0 bg-transparent text-xs text-white outline-none px-1"
                      />
                      <button
                        type="submit"
                        className="text-[#23A55A] hover:text-white p-0.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="text-[#949BA4] hover:text-white p-0.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div
                      onClick={() => void voice.joinVoice(ch.id)}
                      className={`group flex items-center justify-between rounded-md px-2 py-1.5 cursor-pointer transition-colors ${
                        isConnected
                          ? 'bg-[var(--hz-bg-hover)] text-white'
                          : 'text-[#949BA4] hover:bg-[var(--hz-bg-hover)] hover:text-[#DBDEE1]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Volume2
                          className={`w-4 h-4 shrink-0 ${
                            isConnected ? 'text-[#23A55A]' : 'text-[#80848E]'
                          }`}
                        />
                        <span className="text-sm font-medium truncate">{ch.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {members.length > 0 && (
                          <span className="text-[11px] text-[#949BA4] bg-[var(--hz-bg-rail)] px-1.5 py-0.5 rounded">
                            {members.length}
                          </span>
                        )}
                        {currentUser.isAdmin && (
                          <button
                            type="button"
                            title="Kanalı yeniden adlandır"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingId(ch.id);
                              setRenameDraft(ch.name);
                            }}
                            className="opacity-0 group-hover:opacity-100 text-[#949BA4] hover:text-white p-0.5 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                        {currentUser.isAdmin && voiceChannels.length > 1 && (
                          <button
                            type="button"
                            title="Kanalı sil"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteChannel(ch.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 text-[#949BA4] hover:text-[#FA777C] p-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Connected participants inside this voice channel */}
                  {members.length > 0 && (
                    <div className="ml-5 mt-1 space-y-1">
                      {members.map((m) => {
                        const isSpeaking = voice.speakingUserIds.has(m.userId);
                        const isMe = m.userId === currentUser.id;
                        const vol = voice.userVolumes[m.userId] ?? 100;
                        const showPopover = volumePopoverUserId === m.userId && !isMe;
                        const memberLabel = m.displayName || m.username;

                        return (
                          <div key={m.userId} className="relative">
                            <div
                              onClick={() => {
                                if (!isMe) {
                                  setVolumePopoverUserId(showPopover ? null : m.userId);
                                }
                              }}
                              title={isMe ? memberLabel : 'Ses seviyesini ayarlamak için tıkla'}
                              className={`flex items-center justify-between rounded px-2 py-1 text-sm ${
                                !isMe ? 'cursor-pointer hover:bg-[var(--hz-bg-hover)]' : ''
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 transition-shadow ${
                                    isSpeaking ? 'ring-2 ring-[#23A55A]' : ''
                                  }`}
                                  style={{ backgroundColor: m.avatarColor }}
                                >
                                  {memberLabel.slice(0, 2).toUpperCase()}
                                </div>
                                <span
                                  className={`truncate ${
                                    isSpeaking ? 'text-white font-medium' : 'text-[#B5BAC1]'
                                  }`}
                                >
                                  {memberLabel}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {m.muted && <MicOff className="w-3.5 h-3.5 text-[#FA777C]" />}
                                {m.deafened && (
                                  <HeadphoneOff className="w-3.5 h-3.5 text-[#FA777C]" />
                                )}
                              </div>
                            </div>

                            {showPopover && (
                              <div className="mt-1 mb-1 bg-[var(--hz-bg-rail)] border border-white/10 rounded-md p-2.5 shadow-lg">
                                <div className="flex items-center justify-between text-xs text-[#B5BAC1] mb-1.5">
                                  <span>Kullanıcı Sesi</span>
                                  <span className="font-mono text-white">{vol}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={200}
                                  value={vol}
                                  onChange={(e) =>
                                    voice.setUserVolume(m.userId, Number(e.target.value))
                                  }
                                  className="w-full accent-[var(--hz-accent)] cursor-pointer"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Activities Section */}
        <div>
          <div className="px-2 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4]">
              Aktiviteler
            </span>
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onOpenUno();
                onCloseMobile?.();
              }}
              className="w-full flex items-center justify-between rounded-md px-2 py-1.5 text-sm font-medium text-[#949BA4] hover:bg-[var(--hz-bg-hover)] hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Gamepad2 className="w-4 h-4 shrink-0 text-[var(--hz-accent)]" />
                <span className="truncate">Oyunlar (UNO · 101)</span>
              </span>
              {(unoActive || unoPlayerCount > 0) && (
                <span className="flex items-center gap-1 text-[10px] font-bold bg-[#23A55A]/20 text-[#57F287] px-1.5 py-0.5 rounded-full shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#23A55A]" />
                  {unoPlayerCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenWatch();
                onCloseMobile?.();
              }}
              className="w-full flex items-center justify-between rounded-md px-2 py-1.5 text-sm font-medium text-[#949BA4] hover:bg-[var(--hz-bg-hover)] hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Tv className="w-4 h-4 shrink-0 text-[#F23F43]" />
                <span className="truncate">Birlikte İzle</span>
              </span>
              {watchPlaying && (
                <span className="text-[10px] font-bold bg-[#F23F43]/20 text-[#FA777C] px-1.5 py-0.5 rounded-full shrink-0">
                  Oynuyor
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenWhiteboard();
                onCloseMobile?.();
              }}
              className="w-full flex items-center justify-between rounded-md px-2 py-1.5 text-sm font-medium text-[#949BA4] hover:bg-[var(--hz-bg-hover)] hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Palette className="w-4 h-4 shrink-0 text-[#FAA61A]" />
                <span className="truncate">Çizim Tahtası</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenEconomy();
                onCloseMobile?.();
              }}
              className="w-full flex items-center justify-between rounded-md px-2 py-1.5 text-sm font-medium text-[#949BA4] hover:bg-[var(--hz-bg-hover)] hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Coffee className="w-4 h-4 shrink-0 text-[#E5A93C]" />
                <span className="truncate">Veresiye Defteri</span>
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 font-mono ${
                  currentUser.balance < 0
                    ? 'bg-[#DA373C]/25 text-[#FA777C]'
                    : 'bg-[#23A55A]/20 text-[#57F287]'
                }`}
              >
                {currentUser.balance} ₺
              </span>
            </button>
          </div>
        </div>

        {/* Inline Admin Channel Create Form */}
        {creatingType && (
          <form
            onSubmit={handleCreateSubmit}
            className="bg-[var(--hz-bg-rail)] rounded-lg p-2.5 border border-white/10 space-y-2"
          >
            <div className="flex items-center justify-between text-xs text-[#B5BAC1]">
              <span>Yeni {creatingType === 'text' ? 'Metin' : 'Ses'} Kanalı</span>
              <button
                type="button"
                onClick={() => setCreatingType(null)}
                className="text-[#949BA4] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              maxLength={32}
              value={newChannelName}
              onChange={(e) => setNewChannelName(e.target.value)}
              placeholder={creatingType === 'text' ? 'ör. cs2' : 'ör. Oyun Odası'}
              className="w-full bg-[var(--hz-bg-sidebar)] text-sm text-white rounded px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-[var(--hz-accent)]"
            />
            <button
              type="submit"
              className="w-full bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] text-white text-xs font-medium py-1.5 rounded cursor-pointer"
            >
              Oluştur
            </button>
          </form>
        )}
      </div>

      {/* Voice Error Banner */}
      {voice.error && (
        <div className="px-3 py-2 bg-[#DA373C]/20 border-t border-[#DA373C]/30 text-xs text-[#FA777C] flex items-start justify-between gap-2">
          <span className="leading-snug">{voice.error}</span>
          <button
            type="button"
            title="Kapat"
            onClick={voice.clearError}
            className="text-[#FA777C]/80 hover:text-white shrink-0 p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Voice Connection Panel */}
      {(voice.connectedChannelId !== null ||
        voice.connectionState === ConnectionState.Connecting) && (
        <div className="px-3 py-2.5 bg-[var(--hz-bg-panel)] border-t border-black/30 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {voice.connectionState === ConnectionState.Connected && renderSignalIcon()}
              <span
                className={`text-xs font-semibold truncate ${
                  voice.connectionState === ConnectionState.Connected
                    ? 'text-[#23A55A]'
                    : 'text-[#FEE75C]'
                }`}
              >
                {voice.connectionState === ConnectionState.Connected
                  ? 'Ses Bağlandı'
                  : voice.connectionState === ConnectionState.Reconnecting
                    ? 'Yeniden bağlanıyor...'
                    : 'Bağlanıyor...'}
              </span>
              {voice.connectionState === ConnectionState.Connected &&
                voice.pingMs !== null && (
                  <span className="text-[10px] font-mono text-[#949BA4] shrink-0">
                    {voice.pingMs} ms
                  </span>
                )}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-xs text-[#949BA4] truncate">
                {connectedVoiceChannel?.name ?? 'Ses Kanalı'}
              </span>
              {voice.pttEnabled && (
                <span
                  title={`Bas-Konuş aktif (${voice.pttKey})`}
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase shrink-0 ${
                    voice.pttActive
                      ? 'bg-[#23A55A] text-white'
                      : 'bg-[var(--hz-bg-rail)] text-[#B5BAC1]'
                  }`}
                >
                  PTT
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {voice.connectedChannelId !== null && (
              <>
                <button
                  type="button"
                  title={
                    voice.isScreenSharing
                      ? 'Ekran Paylaşımını Durdur'
                      : 'Ekran Paylaş'
                  }
                  onClick={() => void voice.toggleScreenShare()}
                  className={`p-2 rounded-md transition-colors cursor-pointer ${
                    voice.isScreenSharing
                      ? 'bg-[#23A55A] text-white hover:bg-[#1E8E4C]'
                      : 'text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover)]'
                  }`}
                >
                  {voice.isScreenSharing ? (
                    <MonitorOff className="w-4 h-4" />
                  ) : (
                    <Monitor className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  title="Soundboard"
                  onClick={onOpenSoundboard}
                  className="p-2 rounded-md text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover)] transition-colors cursor-pointer"
                >
                  <Music className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              title="Bağlantıyı Kes"
              onClick={() => void voice.leaveVoice()}
              className="p-2 rounded-md text-[#B5BAC1] hover:text-white hover:bg-[#DA373C] transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* User Controls Footer */}
      <div className="h-[54px] px-2 bg-[var(--hz-bg-panel)] border-t border-black/30 flex items-center justify-between gap-1 shrink-0">
        <button
          type="button"
          onClick={onOpenProfileModal}
          title="Profil ve Tema Ayarları"
          className="flex items-center gap-2 min-w-0 flex-1 text-left rounded-md px-1 py-1 hover:bg-[var(--hz-bg-hover)] transition-colors cursor-pointer"
        >
          <div className="relative shrink-0">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
              style={{ backgroundColor: currentUser.avatarColor }}
            >
              {ownDisplayName.slice(0, 2).toUpperCase()}
            </div>
            <span
              className="w-3 h-3 rounded-full border-2 border-[var(--hz-bg-panel)] absolute -bottom-0.5 -right-0.5"
              style={{ backgroundColor: getOwnStatusColor(currentUser.status) }}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-sm font-semibold text-white truncate leading-tight">
                {ownDisplayName}
              </span>
              {voice.pttEnabled && voice.connectedChannelId === null && (
                <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-[var(--hz-bg-rail)] text-[#B5BAC1] shrink-0">
                  PTT
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#949BA4] truncate leading-tight">
              {getOwnStatusText(currentUser)}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            title={voice.muted ? 'Mikrofonu Aç (Ctrl+M)' : 'Mikrofonu Kapat (Ctrl+M)'}
            onClick={() => void voice.toggleMute()}
            className={`p-1.5 rounded hover:bg-[var(--hz-bg-hover)] transition-colors cursor-pointer ${
              voice.muted ? 'text-[#FA777C]' : 'text-[#B5BAC1] hover:text-white'
            }`}
          >
            {voice.muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            type="button"
            title={voice.deafened ? 'Sesi Aç (Ctrl+D)' : 'Sağırlaştır (Ctrl+D)'}
            onClick={() => void voice.toggleDeafen()}
            className={`p-1.5 rounded hover:bg-[var(--hz-bg-hover)] transition-colors cursor-pointer ${
              voice.deafened ? 'text-[#FA777C]' : 'text-[#B5BAC1] hover:text-white'
            }`}
          >
            {voice.deafened ? (
              <HeadphoneOff className="w-4 h-4" />
            ) : (
              <Headphones className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            title="Ses Ayarları"
            onClick={onOpenSettings}
            className="p-1.5 rounded text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover)] transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Çıkış Yap"
            onClick={onLogout}
            className="p-1.5 rounded text-[#B5BAC1] hover:text-[#FA777C] hover:bg-[var(--hz-bg-hover)] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
