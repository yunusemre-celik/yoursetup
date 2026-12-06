import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from './api';
import { sounds } from './sounds';
import type {
  Channel,
  DmMessage,
  Message,
  MessageReaction,
  Okey101State,
  Poll,
  SoundItem,
  TableCafeState,
  TypingUser,
  UnoState,
  User,
  VoiceMember,
  WatchState,
} from './types';
import { useVoice } from './hooks/useVoice';
import { useTheme } from './hooks/useTheme';
import { AuthScreen } from './components/AuthScreen';
import { ChannelSidebar } from './components/ChannelSidebar';
import { ChatArea } from './components/ChatArea';
import { DmPanel } from './components/DmPanel';
import { MemberSidebar } from './components/MemberSidebar';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { SoundboardPanel } from './components/SoundboardPanel';
import { ProfileThemeModal } from './components/ProfileThemeModal';
import { AdminModal } from './components/AdminModal';
import { ScreenShareStage } from './components/ScreenShareStage';
import { WhiteboardModal } from './components/WhiteboardModal';
import { UnoModal } from './components/UnoModal';
import { WatchTogetherModal } from './components/WatchTogetherModal';
import { EconomyModal } from './components/EconomyModal';
import { GamesHubModal } from './components/GamesHubModal';
import { Okey101Modal } from './components/Okey101Modal';

function maybeShowDesktopNotification(title: string, body: string) {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch {
      // ignore notification errors on restricted environments
    }
  }
}

export function App() {
  const theme = useTheme();

  const [appName, setAppName] = useState<string>(
    import.meta.env.VITE_APP_NAME || 'YourSetup'
  );
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);

  const [channels, setChannels] = useState<Channel[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<number>>(new Set());
  const [voiceState, setVoiceState] = useState<Record<number, VoiceMember[]>>({});
  const [customSounds, setCustomSounds] = useState<SoundItem[]>([]);

  const [activeTextChannelId, setActiveTextChannelId] = useState<number | null>(null);
  const [activeDmUserId, setActiveDmUserId] = useState<number | null>(null);

  const [messagesByChannel, setMessagesByChannel] = useState<Record<number, Message[]>>({});
  const [pollsByChannel, setPollsByChannel] = useState<Record<number, Poll[]>>({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [unreadChannels, setUnreadChannels] = useState<Set<number>>(new Set());

  const [unoState, setUnoState] = useState<UnoState | null>(null);
  const [okeyState, setOkeyState] = useState<Okey101State | null>(null);
  const [cafeByTable, setCafeByTable] = useState<Record<string, TableCafeState>>({});
  const [watchState, setWatchState] = useState<WatchState | null>(null);

  const [dmsByUser, setDmsByUser] = useState<Record<number, DmMessage[]>>({});
  const [loadingDms, setLoadingDms] = useState(false);
  const [unreadDms, setUnreadDms] = useState<Record<number, number>>({});

  const [typingByChannel, setTypingByChannel] = useState<Record<number, TypingUser[]>>({});
  const typingTimeoutsRef = useRef<Map<string, number>>(new Map());

  const [showMembers, setShowMembers] = useState(true);
  const [mobileChannelsOpen, setMobileChannelsOpen] = useState(false);
  const [mobileMembersOpen, setMobileMembersOpen] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [gamesHubOpen, setGamesHubOpen] = useState(false);
  const [unoOpen, setUnoOpen] = useState(false);
  const [okeyOpen, setOkeyOpen] = useState(false);
  const [economyOpen, setEconomyOpen] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);

  const activeTextChannelIdRef = useRef(activeTextChannelId);
  activeTextChannelIdRef.current = activeTextChannelId;

  const activeDmUserIdRef = useRef(activeDmUserId);
  activeDmUserIdRef.current = activeDmUserId;

  const userRef = useRef(user);
  userRef.current = user;

  const voice = useVoice(socket);

  // Fetch runtime app config (e.g. APP_NAME)
  useEffect(() => {
    api
      .getConfig()
      .then((res) => {
        if (res.appName) setAppName(res.appName);
      })
      .catch(() => {});
  }, []);

  // Check existing persistent session cookie on load
  useEffect(() => {
    api
      .getMe()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  // Request desktop notification permission lazily when logged in
  useEffect(() => {
    if (!user) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }, [user?.id]);

  // Update document.title with total unread count
  const totalUnread = useMemo(() => {
    const dmSum = Object.values(unreadDms).reduce((acc, n) => acc + n, 0);
    return unreadChannels.size + dmSum;
  }, [unreadChannels, unreadDms]);

  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) ${appName}` : appName;
  }, [totalUnread, appName]);

  // Load channels, users, soundboard, and open Socket.IO when logged in
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setSocket(null);
      return;
    }

    let cancelled = false;

    api
      .getChannelsAndUsers()
      .then((data) => {
        if (cancelled) return;
        setChannels(data.channels);
        setUsers(data.users);
        const firstText = data.channels.find((c) => c.type === 'text');
        if (firstText) {
          setActiveTextChannelId((prev) => prev ?? firstText.id);
        }
      })
      .catch(() => {});

    api
      .getSoundboard()
      .then((data) => {
        if (!cancelled) setCustomSounds(data.sounds);
      })
      .catch(() => {});

    const s = io({
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    s.on('presence:update', (ids: number[]) => {
      setOnlineUserIds(new Set(ids));
    });

    s.on('voice:state', (state: Record<number, VoiceMember[]>) => {
      setVoiceState(state);
    });

    s.on('channels:update', (updated: Channel[]) => {
      setChannels(updated);
      const currentActive = activeTextChannelIdRef.current;
      if (currentActive && !updated.some((c) => c.id === currentActive)) {
        const firstText = updated.find((c) => c.type === 'text');
        setActiveTextChannelId(firstText?.id ?? null);
      }
    });

    s.on('users:update', (updated: User[]) => {
      setUsers(updated);
      const me = userRef.current;
      if (me) {
        const refreshedMe = updated.find((u) => u.id === me.id);
        if (refreshedMe) {
          setUser(refreshedMe);
        }
      }
    });

    s.on('soundboard:update', (updated: SoundItem[]) => {
      setCustomSounds(updated);
    });

    s.on('polls:update', (payload: { channelId: number; polls: Poll[] } | Poll[]) => {
      if (Array.isArray(payload)) {
        const chId = activeTextChannelIdRef.current;
        if (chId) {
          setPollsByChannel((prev) => ({ ...prev, [chId]: payload }));
        }
      } else if (payload && typeof payload.channelId === 'number') {
        setPollsByChannel((prev) => ({
          ...prev,
          [payload.channelId]: payload.polls,
        }));
      }
    });

    s.on('uno:state', (state: UnoState) => {
      setUnoState(state);
    });

    s.on('okey:state', (state: Okey101State) => {
      setOkeyState(state);
    });

    s.on('cafe:state', (state: TableCafeState) => {
      setCafeByTable((prev) => ({ ...prev, [state.tableId]: state }));
    });

    s.on('watch:state', (state: WatchState) => {
      setWatchState(state);
    });

    s.on('connect', () => {
      s.emit('uno:get');
      s.emit('okey:get');
      s.emit('cafe:get', { tableId: 'uno' });
      s.emit('cafe:get', { tableId: 'okey101' });
      s.emit('watch:get');
    });

    s.on('message:new', (msg: Message) => {
      setMessagesByChannel((prev) => {
        const list = prev[msg.channelId] ?? [];
        if (list.some((m) => m.id === msg.id)) return prev;
        return { ...prev, [msg.channelId]: [...list, msg] };
      });

      const isViewingThisChannel =
        activeDmUserIdRef.current === null &&
        msg.channelId === activeTextChannelIdRef.current;

      if (!isViewingThisChannel) {
        setUnreadChannels((prev) => new Set(prev).add(msg.channelId));
      }

      const me = userRef.current;
      if (me && msg.userId !== me.id && me.status !== 'dnd') {
        const lower = msg.content.toLowerCase();
        const mentioned =
          lower.includes('@everyone') ||
          lower.includes(`@${me.username.toLowerCase()}`);
        if (mentioned && (document.hidden || !isViewingThisChannel)) {
          sounds.notify();
          if (document.hidden) {
            maybeShowDesktopNotification(
              `${msg.displayName || msg.username} senden bahsetti`,
              msg.content.slice(0, 120)
            );
          }
        }
      }
    });

    s.on('message:update', (updated: Message) => {
      setMessagesByChannel((prev) => {
        const list = prev[updated.channelId];
        if (!list) return prev;
        return {
          ...prev,
          [updated.channelId]: list.map((m) => (m.id === updated.id ? updated : m)),
        };
      });
    });

    s.on('message:delete', (payload: { id: number; channelId: number }) => {
      setMessagesByChannel((prev) => {
        const list = prev[payload.channelId];
        if (!list) return prev;
        return {
          ...prev,
          [payload.channelId]: list.filter((m) => m.id !== payload.id),
        };
      });
    });

    s.on(
      'reaction:update',
      (payload: { messageId: number; channelId: number; reactions: MessageReaction[] }) => {
        setMessagesByChannel((prev) => {
          const list = prev[payload.channelId];
          if (!list) return prev;
          return {
            ...prev,
            [payload.channelId]: list.map((m) =>
              m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m
            ),
          };
        });
      }
    );

    s.on('typing:update', (payload: TypingUser) => {
      const me = userRef.current;
      if (me && payload.userId === me.id) return;

      const key = `${payload.channelId}:${payload.userId}`;
      const existingTimer = typingTimeoutsRef.current.get(key);
      if (existingTimer) window.clearTimeout(existingTimer);

      setTypingByChannel((prev) => {
        const list = prev[payload.channelId] ?? [];
        const filtered = list.filter((t) => t.userId !== payload.userId);
        return { ...prev, [payload.channelId]: [...filtered, payload] };
      });

      const timerId = window.setTimeout(() => {
        typingTimeoutsRef.current.delete(key);
        setTypingByChannel((prev) => {
          const list = prev[payload.channelId];
          if (!list) return prev;
          return {
            ...prev,
            [payload.channelId]: list.filter((t) => t.userId !== payload.userId),
          };
        });
      }, 3500);

      typingTimeoutsRef.current.set(key, timerId);
    });

    s.on('dm:new', (msg: DmMessage) => {
      const me = userRef.current;
      if (!me) return;
      const otherUserId = msg.senderId === me.id ? msg.receiverId : msg.senderId;

      setDmsByUser((prev) => {
        const list = prev[otherUserId] ?? [];
        if (list.some((m) => m.id === msg.id)) return prev;
        return { ...prev, [otherUserId]: [...list, msg] };
      });

      const isViewingThisDm = activeDmUserIdRef.current === otherUserId;
      if (msg.senderId !== me.id) {
        if (!isViewingThisDm) {
          setUnreadDms((prev) => ({
            ...prev,
            [otherUserId]: (prev[otherUserId] ?? 0) + 1,
          }));
        }
        if (me.status !== 'dnd' && (document.hidden || !isViewingThisDm)) {
          sounds.notify();
          if (document.hidden) {
            maybeShowDesktopNotification(
              `${msg.senderDisplayName || msg.senderUsername} (Özel Mesaj)`,
              msg.content.slice(0, 120)
            );
          }
        }
      }
    });

    setSocket(s);

    return () => {
      cancelled = true;
      for (const timer of typingTimeoutsRef.current.values()) {
        window.clearTimeout(timer);
      }
      typingTimeoutsRef.current.clear();
      s.disconnect();
      setSocket(null);
    };
  }, [userId]);

  // Fetch message history when switching text channel
  useEffect(() => {
    if (!userId || !activeTextChannelId || activeDmUserId !== null) return;

    setUnreadChannels((prev) => {
      if (!prev.has(activeTextChannelId)) return prev;
      const next = new Set(prev);
      next.delete(activeTextChannelId);
      return next;
    });

    if (messagesByChannel[activeTextChannelId]) {
      if (!pollsByChannel[activeTextChannelId]) {
        api
          .getPolls(activeTextChannelId)
          .then((res) => {
            setPollsByChannel((prev) => ({
              ...prev,
              [activeTextChannelId]: res.polls,
            }));
          })
          .catch(() => {});
      }
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    Promise.all([
      api.getMessages(activeTextChannelId),
      api.getPolls(activeTextChannelId).catch(() => ({ polls: [] as Poll[] })),
    ])
      .then(([msgRes, pollRes]) => {
        if (cancelled) return;
        setMessagesByChannel((prev) => ({
          ...prev,
          [activeTextChannelId]: msgRes.messages,
        }));
        setPollsByChannel((prev) => ({
          ...prev,
          [activeTextChannelId]: pollRes.polls,
        }));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTextChannelId, activeDmUserId, messagesByChannel, pollsByChannel, userId]);

  // Fetch DM history when selecting a DM user
  useEffect(() => {
    if (!userId || activeDmUserId === null) return;

    setUnreadDms((prev) => {
      if (!prev[activeDmUserId]) return prev;
      const next = { ...prev };
      delete next[activeDmUserId];
      return next;
    });

    if (dmsByUser[activeDmUserId]) return;

    let cancelled = false;
    setLoadingDms(true);
    api
      .getDms(activeDmUserId)
      .then((res) => {
        if (cancelled) return;
        setDmsByUser((prev) => ({
          ...prev,
          [activeDmUserId]: res.messages,
        }));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingDms(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeDmUserId, dmsByUser, userId]);

  const handleSelectTextChannel = useCallback((channelId: number) => {
    setActiveDmUserId(null);
    setActiveTextChannelId(channelId);
  }, []);

  const handleSelectDmUser = useCallback((target: User) => {
    setActiveDmUserId(target.id);
  }, []);

  const handleSendMessage = useCallback(
    (content: string, replyToId?: number) => {
      if (!socket || !activeTextChannelId) return;
      socket.emit('message:send', {
        channelId: activeTextChannelId,
        content,
        ...(replyToId ? { replyToId } : {}),
      });
    },
    [activeTextChannelId, socket]
  );

  const handleEditMessage = useCallback(async (messageId: number, content: string) => {
    await api.editMessage(messageId, content);
  }, []);

  const handleDeleteMessage = useCallback(async (messageId: number) => {
    await api.deleteMessage(messageId);
  }, []);

  const handleTogglePin = useCallback(async (messageId: number) => {
    await api.togglePinMessage(messageId);
  }, []);

  const handleToggleReaction = useCallback(async (messageId: number, emoji: string) => {
    await api.toggleReaction(messageId, emoji);
  }, []);

  const handleCreatePoll = useCallback(
    async (question: string, options: string[]) => {
      if (!activeTextChannelId) return;
      const res = await api.createPoll(activeTextChannelId, question, options);
      setPollsByChannel((prev) => {
        const list = prev[activeTextChannelId] ?? [];
        if (list.some((p) => p.id === res.poll.id)) return prev;
        return { ...prev, [activeTextChannelId]: [res.poll, ...list] };
      });
    },
    [activeTextChannelId]
  );

  const handleVotePoll = useCallback(
    async (pollId: number, optionIndex: number) => {
      const res = await api.votePoll(pollId, optionIndex);
      setPollsByChannel((prev) => {
        const list = prev[res.poll.channelId];
        if (!list) return prev;
        return {
          ...prev,
          [res.poll.channelId]: list.map((p) => (p.id === res.poll.id ? res.poll : p)),
        };
      });
    },
    []
  );

  const handleDeletePoll = useCallback(
    async (pollId: number) => {
      await api.deletePoll(pollId);
      if (!activeTextChannelId) return;
      setPollsByChannel((prev) => {
        const list = prev[activeTextChannelId];
        if (!list) return prev;
        return {
          ...prev,
          [activeTextChannelId]: list.filter((p) => p.id !== pollId),
        };
      });
    },
    [activeTextChannelId]
  );

  const handleTypingStart = useCallback(() => {
    if (!socket || !activeTextChannelId) return;
    socket.emit('typing:start', { channelId: activeTextChannelId });
  }, [activeTextChannelId, socket]);

  const handleSendDm = useCallback(
    (receiverId: number, content: string) => {
      if (!socket) return;
      socket.emit('dm:send', { receiverId, content });
    },
    [socket]
  );

  const handleCreateChannel = useCallback(
    async (name: string, type: 'text' | 'voice') => {
      await api.createChannel(name, type);
    },
    []
  );

  const handleRenameChannel = useCallback(async (channelId: number, name: string) => {
    await api.renameChannel(channelId, name);
  }, []);

  const handleDeleteChannel = useCallback(async (channelId: number) => {
    await api.deleteChannel(channelId);
  }, []);

  const handlePlayBuiltinSound = useCallback(
    (builtinId: string) => {
      if (!socket || voice.connectedChannelId === null) return;
      socket.emit('soundboard:play', {
        channelId: voice.connectedChannelId,
        builtinId,
      });
    },
    [socket, voice.connectedChannelId]
  );

  const handlePlayCustomSound = useCallback(
    (soundId: number) => {
      if (!socket || voice.connectedChannelId === null) return;
      socket.emit('soundboard:play', {
        channelId: voice.connectedChannelId,
        soundId,
      });
    },
    [socket, voice.connectedChannelId]
  );

  const handleUploadSound = useCallback(async (name: string, dataBase64: string) => {
    const res = await api.uploadSound(name, dataBase64);
    setCustomSounds((prev) =>
      prev.some((s) => s.id === res.sound.id) ? prev : [...prev, res.sound]
    );
  }, []);

  const handleDeleteSound = useCallback(async (id: number) => {
    await api.deleteSound(id);
    setCustomSounds((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleSearchMyInstants = useCallback(async (query: string) => {
    const res = await api.searchMyInstants(query);
    return res.results;
  }, []);

  const handleAddMyInstantsLink = useCallback(async (url: string, name?: string) => {
    const res = await api.addSoundboardLink(url, name);
    setCustomSounds((prev) =>
      prev.some((s) => s.id === res.sound.id) ? prev : [...prev, res.sound]
    );
  }, []);

  const handleLogout = useCallback(async () => {
    await voice.leaveVoice();
    await api.logout().catch(() => {});
    setUser(null);
    setMessagesByChannel({});
    setDmsByUser({});
    setActiveTextChannelId(null);
    setActiveDmUserId(null);
    setUnreadChannels(new Set());
    setUnreadDms({});
  }, [voice]);

  const activeTextChannel = useMemo(
    () => channels.find((c) => c.id === activeTextChannelId) ?? null,
    [activeTextChannelId, channels]
  );

  const activeDmUser = useMemo(
    () => (activeDmUserId !== null ? users.find((u) => u.id === activeDmUserId) ?? null : null),
    [activeDmUserId, users]
  );

  if (!authChecked) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--hz-bg-rail)] text-[#949BA4] text-sm">
        Yükleniyor...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen appName={appName} onAuthSuccess={setUser} />;
  }

  return (
    <div className="h-full flex overflow-hidden bg-[var(--hz-bg-chat)] relative">
      {/* Desktop Left Sidebar */}
      <div className="hidden md:flex h-full shrink-0">
        <ChannelSidebar
          appName={appName}
          currentUser={user}
          channels={channels}
          activeTextChannelId={activeDmUserId === null ? activeTextChannelId : null}
          unreadChannels={unreadChannels}
          voiceState={voiceState}
          voice={voice}
          onSelectTextChannel={handleSelectTextChannel}
          onCreateChannel={handleCreateChannel}
          onRenameChannel={handleRenameChannel}
          onDeleteChannel={handleDeleteChannel}
          onOpenSettings={() => {
            void voice.refreshDevices();
            setSettingsOpen(true);
          }}
          onOpenProfileModal={() => setProfileModalOpen(true)}
          onOpenAdminModal={() => setAdminModalOpen(true)}
          onOpenSoundboard={() => setSoundboardOpen(true)}
          onOpenUno={() => setGamesHubOpen(true)}
          onOpenWatch={() => setWatchOpen(true)}
          onOpenWhiteboard={() => setWhiteboardOpen(true)}
          onOpenEconomy={() => setEconomyOpen(true)}
          unoActive={unoState?.status === 'playing' || okeyState?.status === 'playing'}
          unoPlayerCount={(unoState?.players.length ?? 0) + (okeyState?.players.length ?? 0)}
          watchPlaying={Boolean(watchState?.playing && watchState?.currentItemId)}
          onLogout={() => void handleLogout()}
        />
      </div>

      {/* Mobile Channels Drawer */}
      {mobileChannelsOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden flex"
          onClick={() => setMobileChannelsOpen(false)}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            <ChannelSidebar
              appName={appName}
              currentUser={user}
              channels={channels}
              activeTextChannelId={activeDmUserId === null ? activeTextChannelId : null}
              unreadChannels={unreadChannels}
              voiceState={voiceState}
              voice={voice}
              onSelectTextChannel={handleSelectTextChannel}
              onCreateChannel={handleCreateChannel}
              onRenameChannel={handleRenameChannel}
              onDeleteChannel={handleDeleteChannel}
              onOpenSettings={() => {
                void voice.refreshDevices();
                setSettingsOpen(true);
              }}
              onOpenProfileModal={() => setProfileModalOpen(true)}
              onOpenAdminModal={() => setAdminModalOpen(true)}
              onOpenSoundboard={() => setSoundboardOpen(true)}
              onOpenUno={() => setGamesHubOpen(true)}
              onOpenWatch={() => setWatchOpen(true)}
              onOpenWhiteboard={() => setWhiteboardOpen(true)}
              onOpenEconomy={() => setEconomyOpen(true)}
              unoActive={unoState?.status === 'playing' || okeyState?.status === 'playing'}
              unoPlayerCount={(unoState?.players.length ?? 0) + (okeyState?.players.length ?? 0)}
              watchPlaying={Boolean(watchState?.playing && watchState?.currentItemId)}
              onLogout={() => void handleLogout()}
              onCloseMobile={() => setMobileChannelsOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main Content: Screen Share Stage + DM Panel or Channel Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <ScreenShareStage
          screenShares={voice.screenShares}
          isScreenSharing={voice.isScreenSharing}
          onStopShare={() => void voice.toggleScreenShare()}
        />
        {activeDmUser ? (
          <DmPanel
            targetUser={activeDmUser}
            currentUser={user}
            isTargetOnline={onlineUserIds.has(activeDmUser.id)}
            messages={dmsByUser[activeDmUser.id] ?? []}
            loading={loadingDms}
            onSendDm={handleSendDm}
            onBackToChannel={() => setActiveDmUserId(null)}
            onOpenChannelsDrawer={() => setMobileChannelsOpen(true)}
            onToggleMembers={() => {
              if (window.innerWidth < 1024) {
                setMobileMembersOpen((v) => !v);
              } else {
                setShowMembers((v) => !v);
              }
            }}
          />
        ) : (
          <ChatArea
            channel={activeTextChannel}
            currentUser={user}
            users={users}
            messages={
              activeTextChannelId ? (messagesByChannel[activeTextChannelId] ?? []) : []
            }
            polls={
              activeTextChannelId ? (pollsByChannel[activeTextChannelId] ?? []) : []
            }
            typingUsers={
              activeTextChannelId ? (typingByChannel[activeTextChannelId] ?? []) : []
            }
            loading={loadingMessages}
            onSendMessage={handleSendMessage}
            onEditMessage={handleEditMessage}
            onDeleteMessage={handleDeleteMessage}
            onTogglePin={handleTogglePin}
            onToggleReaction={handleToggleReaction}
            onCreatePoll={handleCreatePoll}
            onVotePoll={handleVotePoll}
            onDeletePoll={handleDeletePoll}
            onTypingStart={handleTypingStart}
            onOpenChannelsDrawer={() => setMobileChannelsOpen(true)}
            onToggleMembers={() => {
              if (window.innerWidth < 1024) {
                setMobileMembersOpen((v) => !v);
              } else {
                setShowMembers((v) => !v);
              }
            }}
          />
        )}
      </div>

      {/* Desktop Right Member Sidebar */}
      {showMembers && (
        <div className="hidden lg:flex h-full shrink-0">
          <MemberSidebar
            users={users}
            currentUserId={user.id}
            onlineUserIds={onlineUserIds}
            activeDmUserId={activeDmUserId}
            unreadDms={unreadDms}
            onSelectDmUser={handleSelectDmUser}
          />
        </div>
      )}

      {/* Mobile Members Drawer */}
      {mobileMembersOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden flex justify-end"
          onClick={() => setMobileMembersOpen(false)}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            <MemberSidebar
              users={users}
              currentUserId={user.id}
              onlineUserIds={onlineUserIds}
              activeDmUserId={activeDmUserId}
              unreadDms={unreadDms}
              onSelectDmUser={handleSelectDmUser}
              onCloseMobile={() => setMobileMembersOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      <AudioSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        audioInputs={voice.audioInputs}
        audioOutputs={voice.audioOutputs}
        selectedInputId={voice.selectedInputId}
        selectedOutputId={voice.selectedOutputId}
        onSelectInput={(id) => void voice.setAudioInput(id)}
        onSelectOutput={(id) => void voice.setAudioOutput(id)}
        pttEnabled={voice.pttEnabled}
        pttKey={voice.pttKey}
        onSetPttEnabled={voice.setPttEnabled}
        onSetPttKey={voice.setPttKey}
        voiceThreshold={voice.voiceThreshold}
        onSetVoiceThreshold={voice.setVoiceThreshold}
        soundboardVolume={voice.soundboardVolume}
        onSetSoundboardVolume={voice.setSoundboardVolume}
      />

      <SoundboardPanel
        open={soundboardOpen}
        onClose={() => setSoundboardOpen(false)}
        channelId={voice.connectedChannelId}
        customSounds={customSounds}
        currentUserId={user.id}
        isAdmin={user.isAdmin}
        soundboardVolume={voice.soundboardVolume}
        onChangeVolume={voice.setSoundboardVolume}
        onPlayBuiltin={handlePlayBuiltinSound}
        onPlayCustom={handlePlayCustomSound}
        onUploadSound={handleUploadSound}
        onDeleteSound={handleDeleteSound}
        onSearchMyInstants={handleSearchMyInstants}
        onAddMyInstantsLink={handleAddMyInstantsLink}
      />

      <ProfileThemeModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        currentUser={user}
        onUserUpdated={setUser}
        primaryColor={theme.primaryColor}
        secondaryColor={theme.secondaryColor}
        onSetPrimaryColor={theme.setPrimaryColor}
        onSetSecondaryColor={theme.setSecondaryColor}
        onResetTheme={theme.resetTheme}
      />

      {user.isAdmin && (
        <AdminModal
          open={adminModalOpen}
          onClose={() => setAdminModalOpen(false)}
          currentUser={user}
          users={users}
        />
      )}

      <GamesHubModal
        open={gamesHubOpen}
        onClose={() => setGamesHubOpen(false)}
        unoState={unoState}
        okeyState={okeyState}
        onOpenUno={() => setUnoOpen(true)}
        onOpenOkey={() => setOkeyOpen(true)}
        onOpenEconomy={() => setEconomyOpen(true)}
        userBalance={user.balance}
      />

      <UnoModal
        open={unoOpen}
        onClose={() => setUnoOpen(false)}
        socket={socket}
        currentUserId={user.id}
        unoState={unoState}
        cafeState={cafeByTable['uno'] ?? null}
      />

      <Okey101Modal
        open={okeyOpen}
        onClose={() => setOkeyOpen(false)}
        socket={socket}
        currentUserId={user.id}
        okeyState={okeyState}
        cafeState={cafeByTable['okey101'] ?? null}
      />

      <EconomyModal
        open={economyOpen}
        onClose={() => setEconomyOpen(false)}
        currentUserId={user.id}
      />

      <WatchTogetherModal
        open={watchOpen}
        onClose={() => setWatchOpen(false)}
        socket={socket}
        watchState={watchState}
      />

      <WhiteboardModal
        open={whiteboardOpen}
        onClose={() => setWhiteboardOpen(false)}
        socket={socket}
        currentUserId={user.id}
      />
    </div>
  );
}
