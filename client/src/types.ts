export type UserStatus = 'online' | 'idle' | 'dnd';

export interface User {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  isAdmin: boolean;
  status: UserStatus;
  customStatus: string;
  createdAt: string;
}

export interface Channel {
  id: number;
  name: string;
  type: 'text' | 'voice';
  position: number;
}

export interface MessageReply {
  id: number;
  username: string;
  displayName: string;
  content: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: number[];
}

export interface Message {
  id: number;
  channelId: number;
  userId: number;
  username: string;
  displayName: string;
  avatarColor: string;
  content: string;
  createdAt: string;
  replyToId: number | null;
  replyTo: MessageReply | null;
  editedAt: string | null;
  pinned: boolean;
  reactions: MessageReaction[];
}

export interface DmMessage {
  id: number;
  senderId: number;
  receiverId: number;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarColor: string;
  content: string;
  createdAt: string;
}

export interface SoundItem {
  id: number;
  name: string;
  sizeBytes: number;
  uploadedBy: number;
  createdAt: string;
  sourceUrl?: string | null;
}

export interface MyInstantsResult {
  name: string;
  audioUrl: string;
}

export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  siteName: string;
}

export interface VoiceMember {
  userId: number;
  username: string;
  displayName?: string;
  avatarColor: string;
  muted: boolean;
  deafened: boolean;
}

export interface TypingUser {
  channelId: number;
  userId: number;
  username: string;
  displayName: string;
}

export interface Poll {
  id: number;
  channelId: number;
  userId: number;
  username: string;
  question: string;
  options: string[];
  votes: Record<number, number[]>;
  createdAt: string;
}

export type UnoColor = 'red' | 'blue' | 'green' | 'yellow';
export type UnoCardColor = UnoColor | 'wild';
export type UnoCardValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  value: UnoCardValue;
}

export interface UnoPlayerPublic {
  userId: number;
  username: string;
  displayName: string;
  avatarColor: string;
  cardCount: number;
  saidUno: boolean;
}

export interface UnoState {
  status: 'lobby' | 'playing' | 'finished';
  players: UnoPlayerPublic[];
  stacking: boolean;
  direction: 1 | -1;
  currentTurnIndex: number;
  activeColor: UnoColor | null;
  topCard?: UnoCard | null;
  discardPile?: UnoCard[];
  drawPileCount: number;
  pendingDraw: number;
  winnerId: number | null;
  lastAction: string;
  myHand: UnoCard[];
}

export interface WatchItem {
  id: string;
  videoId: string;
  title: string;
  addedBy: string;
}

export interface WatchState {
  queue: WatchItem[];
  currentItemId: string | null;
  playing: boolean;
  baseTime: number;
  updatedAt: number;
}
