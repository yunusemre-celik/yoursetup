export type UserStatus = 'online' | 'idle' | 'dnd';

export interface User {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  isAdmin: boolean;
  status: UserStatus;
  customStatus: string;
  balance: number;
  createdAt: string;
}

export interface InviteRecord {
  id: number;
  label: string;
  createdBy: number;
  createdByUsername: string;
  expiresAt: string;
  usedBy: number | null;
  usedByUsername: string | null;
  usedAt: string | null;
  revoked: boolean;
  createdAt: string;
  status: 'active' | 'used' | 'revoked' | 'expired';
}

export type CafeItemId = 'su' | 'cay' | 'beypazari' | 'rezene' | 'tost';

export interface CafeMenuItem {
  id: CafeItemId;
  name: string;
  price: number;
  maxSteps: number;
  verb: string;
}

export interface PlayerCafeSlot {
  userId: number;
  itemId: CafeItemId;
  remainingSteps: number;
  maxSteps: number;
  servedCount: number;
  updatedAt: number;
}

export interface CafeOrderEntry {
  id: string;
  userId: number;
  displayName: string;
  itemId: CafeItemId;
  itemName: string;
  price: number;
  orderedAt: number;
}

export interface TableCafeState {
  tableId: string;
  totalTab: number;
  orders: CafeOrderEntry[];
  slots: Record<number, PlayerCafeSlot>;
  menu: CafeMenuItem[];
}

export interface LeaderboardEntry {
  userId: number;
  username: string;
  displayName: string;
  avatarColor: string;
  balance: number;
  wins: number;
  tabsPaid: number;
}

export interface LedgerTransaction {
  id: number;
  userId: number;
  username: string;
  displayName: string;
  amount: number;
  reason: string;
  description: string;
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
  isBot?: boolean;
  cardCount: number;
  saidUno: boolean;
}

export interface UnoSettlement {
  winnerId: number;
  winnerName: string;
  winnerReward: number;
  winnerNewBalance: number;
  loserId: number | null;
  loserName: string | null;
  tabPaid: number;
  loserNewBalance: number | null;
  tabSummary: string;
}

export interface UnoState {
  status: 'lobby' | 'playing' | 'finished';
  players: UnoPlayerPublic[];
  stacking: boolean;
  direction: 1 | -1;
  currentTurnIndex: number;
  currentTurnUserId?: number | null;
  activeColor: UnoColor | null;
  topCard?: UnoCard | null;
  discardPile?: UnoCard[];
  discardHistory?: UnoCard[];
  lastPlayedBy?: number | null;
  drawPileCount: number;
  pendingDraw: number;
  winnerId: number | null;
  loserId?: number | null;
  handScores?: Record<number, number>;
  settlement?: UnoSettlement | null;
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

export type OkeyColor = 'red' | 'blue' | 'black' | 'yellow';

export interface OkeyTile {
  id: string;
  color: OkeyColor | 'joker';
  number: number;
  isFalseJoker: boolean;
}

export interface OkeyMeld {
  id: string;
  ownerId: number;
  ownerName: string;
  type: 'run' | 'set' | 'pair';
  tiles: OkeyTile[];
  points: number;
}

export interface OkeyPublicPlayer {
  userId: number;
  username: string;
  displayName: string;
  avatarColor: string;
  isBot?: boolean;
  tileCount: number;
  hasOpened: boolean;
  openedByPairs: boolean;
  openedScore?: number;
  lastDiscard: OkeyTile | null;
}

export interface OkeySettlement {
  winnerId: number;
  winnerName: string;
  winnerIsBot: boolean;
  winnerReward: number;
  winnerNewBalance: number | null;
  loserId: number | null;
  loserName: string | null;
  loserIsBot: boolean;
  tabPaid: number;
  loserNewBalance: number | null;
  tabSummary: string;
}

export interface Okey101State {
  status: 'lobby' | 'playing' | 'finished';
  autoArrange?: boolean;
  players: OkeyPublicPlayer[];
  myHand: OkeyTile[];
  indicator: OkeyTile | null;
  okeyColor: OkeyColor | null;
  okeyNumber: number | null;
  drawPileCount: number;
  tableMelds: OkeyMeld[];
  currentTurnIndex: number;
  currentTurnUserId: number | null;
  turnPhase: 'draw' | 'discard';
  winnerId: number | null;
  loserId: number | null;
  penalties: Record<number, number>;
  settlement: OkeySettlement | null;
  lastAction: string;
}
