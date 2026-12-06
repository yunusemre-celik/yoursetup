import type {
  CafeMenuItem,
  Channel,
  DmMessage,
  LeaderboardEntry,
  LedgerTransaction,
  LinkPreview,
  Message,
  MessageReaction,
  MyInstantsResult,
  Poll,
  SoundItem,
  User,
  UserStatus,
} from './types';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `İstek başarısız (${res.status})`);
  }
  return data as T;
}

export const api = {
  getConfig: () => apiFetch<{ appName: string }>('/api/config'),
  getMe: () => apiFetch<{ user: User }>('/api/auth/me'),
  login: (username: string, password: string) =>
    apiFetch<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  register: (username: string, password: string, inviteCode: string) =>
    apiFetch<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, inviteCode }),
    }),
  logout: () =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateProfile: (payload: {
    displayName?: string;
    avatarColor?: string;
    status?: UserStatus;
    customStatus?: string;
  }) =>
    apiFetch<{ user: User }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getChannelsAndUsers: () =>
    apiFetch<{ channels: Channel[]; users: User[] }>('/api/channels'),
  createChannel: (name: string, type: 'text' | 'voice') =>
    apiFetch<{ channel: Channel }>('/api/channels', {
      method: 'POST',
      body: JSON.stringify({ name, type }),
    }),
  renameChannel: (id: number, name: string) =>
    apiFetch<{ channel: Channel }>(`/api/channels/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteChannel: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/channels/${id}`, {
      method: 'DELETE',
    }),

  getMessages: (
    channelId: number,
    opts?: { limit?: number; q?: string; pinned?: boolean }
  ) => {
    const params = new URLSearchParams();
    params.set('limit', String(opts?.limit ?? 100));
    if (opts?.q) params.set('q', opts.q);
    if (opts?.pinned) params.set('pinned', '1');
    return apiFetch<{ messages: Message[] }>(
      `/api/channels/${channelId}/messages?${params.toString()}`
    );
  },
  editMessage: (id: number, content: string) =>
    apiFetch<{ message: Message }>(`/api/messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ content }),
    }),
  deleteMessage: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/messages/${id}`, {
      method: 'DELETE',
    }),
  togglePinMessage: (id: number) =>
    apiFetch<{ message: Message }>(`/api/messages/${id}/pin`, {
      method: 'POST',
    }),
  toggleReaction: (id: number, emoji: string) =>
    apiFetch<{ messageId: number; channelId: number; reactions: MessageReaction[] }>(
      `/api/messages/${id}/reactions`,
      {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      }
    ),

  getDms: (userId: number) =>
    apiFetch<{ messages: DmMessage[] }>(`/api/dms/${userId}`),

  getSoundboard: () =>
    apiFetch<{ sounds: SoundItem[] }>('/api/soundboard'),
  uploadSound: (name: string, dataBase64: string) =>
    apiFetch<{ sound: SoundItem }>('/api/soundboard', {
      method: 'POST',
      body: JSON.stringify({ name, dataBase64 }),
    }),
  deleteSound: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/soundboard/${id}`, {
      method: 'DELETE',
    }),
  searchMyInstants: (q: string) =>
    apiFetch<{ results: MyInstantsResult[] }>(
      `/api/soundboard/myinstants/search?q=${encodeURIComponent(q)}`
    ),
  addSoundboardLink: (url: string, name?: string) =>
    apiFetch<{ sound: SoundItem }>('/api/soundboard/link', {
      method: 'POST',
      body: JSON.stringify({ url, name }),
    }),

  getLinkPreview: (url: string) =>
    apiFetch<LinkPreview>(`/api/link-preview?url=${encodeURIComponent(url)}`),

  getAdminInvite: () =>
    apiFetch<{ inviteCode: string }>('/api/admin/invite'),
  rotateAdminInvite: () =>
    apiFetch<{ inviteCode: string }>('/api/admin/invite/rotate', {
      method: 'POST',
    }),
  adminResetPassword: (userId: number, newPassword: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  adminKickUser: (userId: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${userId}`, {
      method: 'DELETE',
    }),

  getVoiceToken: (channelId: number) =>
    apiFetch<{ token: string; url: string; roomName: string }>('/api/voice/token', {
      method: 'POST',
      body: JSON.stringify({ channelId }),
    }),

  getPolls: (channelId: number) =>
    apiFetch<{ polls: Poll[] }>(`/api/channels/${channelId}/polls`),
  createPoll: (channelId: number, question: string, options: string[]) =>
    apiFetch<{ poll: Poll }>(`/api/channels/${channelId}/polls`, {
      method: 'POST',
      body: JSON.stringify({ question, options }),
    }),
  votePoll: (pollId: number, optionIndex: number) =>
    apiFetch<{ poll: Poll }>(`/api/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionIndex }),
    }),
  deletePoll: (pollId: number) =>
    apiFetch<{ ok: boolean }>(`/api/polls/${pollId}`, {
      method: 'DELETE',
    }),

  getEconomyMenu: () => apiFetch<{ menu: CafeMenuItem[] }>('/api/economy/menu'),
  getEconomyLeaderboard: () =>
    apiFetch<{ entries: LeaderboardEntry[]; recentTransactions: LedgerTransaction[] }>(
      '/api/economy/leaderboard'
    ),
  getMyLedger: () =>
    apiFetch<{ balance: number; transactions: LedgerTransaction[] }>('/api/economy/me'),
};
