import type { AppDb, LedgerTransaction } from './db.js';

export type CafeItemId = 'su' | 'cay' | 'beypazari' | 'rezene' | 'tost';

export interface CafeMenuItem {
  id: CafeItemId;
  name: string;
  price: number;
  maxSteps: number;
  verb: string;
}

export const CAFE_MENU: readonly CafeMenuItem[] = [
  { id: 'su', name: 'Water', price: 10, maxSteps: 3, verb: 'Drink' },
  { id: 'cay', name: 'Turkish Tea', price: 15, maxSteps: 3, verb: 'Drink' },
  { id: 'beypazari', name: 'Sparkling Water', price: 20, maxSteps: 3, verb: 'Drink' },
  { id: 'rezene', name: 'Herbal Tea', price: 25, maxSteps: 3, verb: 'Drink' },
  { id: 'tost', name: 'Grilled Toast', price: 65, maxSteps: 3, verb: 'Eat' },
] as const;

export function isValidCafeItemId(val: unknown): val is CafeItemId {
  return typeof val === 'string' && CAFE_MENU.some((m) => m.id === val);
}

export function getCafeMenuItem(id: CafeItemId): CafeMenuItem {
  return CAFE_MENU.find((m) => m.id === id)!;
}

export function calculateWinReward(playerCount: number): number {
  return 50 * Math.max(2, Math.floor(playerCount));
}

export function applyTransaction(
  db: AppDb,
  userId: number,
  amount: number,
  reason: string,
  description: string
): number {
  const intAmount = Math.trunc(amount);
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(
      intAmount,
      userId
    );
    db.prepare(
      'INSERT INTO ledger_transactions (user_id, amount, reason, description) VALUES (?, ?, ?, ?)'
    ).run(userId, intAmount, reason, description.slice(0, 200));
    const row = db
      .prepare('SELECT balance FROM users WHERE id = ?')
      .get(userId) as { balance: number } | undefined;
    db.exec('COMMIT');
    return row?.balance ?? 500;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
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

export function getLeaderboard(db: AppDb): {
  entries: LeaderboardEntry[];
  recentTransactions: LedgerTransaction[];
} {
  const rows = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_color, u.balance,
              COALESCE(SUM(CASE WHEN l.reason LIKE '%_win' THEN 1 ELSE 0 END), 0) AS wins,
              COALESCE(SUM(CASE WHEN l.reason LIKE '%_tab_loss' THEN 1 ELSE 0 END), 0) AS tabs_paid
       FROM users u
       LEFT JOIN ledger_transactions l ON l.user_id = u.id
       GROUP BY u.id
       ORDER BY u.balance DESC, u.username COLLATE NOCASE ASC`
    )
    .all() as unknown as Array<{
    id: number;
    username: string;
    display_name: string | null;
    avatar_color: string;
    balance: number;
    wins: number;
    tabs_paid: number;
  }>;

  const entries: LeaderboardEntry[] = rows.map((r) => ({
    userId: r.id,
    username: r.username,
    displayName:
      r.display_name && r.display_name.trim().length > 0 ? r.display_name : r.username,
    avatarColor: r.avatar_color,
    balance: r.balance,
    wins: Number(r.wins),
    tabsPaid: Number(r.tabs_paid),
  }));

  const txRows = db
    .prepare(
      `SELECT l.id, l.user_id, u.username, u.display_name, l.amount, l.reason, l.description, l.created_at
       FROM ledger_transactions l
       JOIN users u ON u.id = l.user_id
       ORDER BY l.id DESC
       LIMIT 25`
    )
    .all() as unknown as Array<{
    id: number;
    user_id: number;
    username: string;
    display_name: string | null;
    amount: number;
    reason: string;
    description: string;
    created_at: string;
  }>;

  const recentTransactions: LedgerTransaction[] = txRows.map((t) => ({
    id: t.id,
    userId: t.user_id,
    username: t.username,
    displayName:
      t.display_name && t.display_name.trim().length > 0 ? t.display_name : t.username,
    amount: t.amount,
    reason: t.reason,
    description: t.description,
    createdAt: t.created_at,
  }));

  return { entries, recentTransactions };
}

export function getUserLedger(
  db: AppDb,
  userId: number
): { balance: number; transactions: LedgerTransaction[] } {
  const userRow = db
    .prepare('SELECT balance FROM users WHERE id = ?')
    .get(userId) as { balance: number } | undefined;

  const txRows = db
    .prepare(
      `SELECT l.id, l.user_id, u.username, u.display_name, l.amount, l.reason, l.description, l.created_at
       FROM ledger_transactions l
       JOIN users u ON u.id = l.user_id
       WHERE l.user_id = ?
       ORDER BY l.id DESC
       LIMIT 20`
    )
    .all(userId) as unknown as Array<{
    id: number;
    user_id: number;
    username: string;
    display_name: string | null;
    amount: number;
    reason: string;
    description: string;
    created_at: string;
  }>;

  return {
    balance: userRow?.balance ?? 500,
    transactions: txRows.map((t) => ({
      id: t.id,
      userId: t.user_id,
      username: t.username,
      displayName:
        t.display_name && t.display_name.trim().length > 0 ? t.display_name : t.username,
      amount: t.amount,
      reason: t.reason,
      description: t.description,
      createdAt: t.created_at,
    })),
  };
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

export interface TableCafePublicState {
  tableId: string;
  totalTab: number;
  orders: CafeOrderEntry[];
  slots: Record<number, PlayerCafeSlot>;
  menu: readonly CafeMenuItem[];
}

export class TableCafeState {
  readonly tableId: string;
  totalTab = 0;
  orders: CafeOrderEntry[] = [];
  slots = new Map<number, PlayerCafeSlot>();
  private seq = 0;

  constructor(tableId: string) {
    this.tableId = tableId;
  }

  orderItem(
    userId: number,
    displayName: string,
    itemId: CafeItemId
  ): { ok: boolean; error?: string } {
    if (this.orders.length >= 200) {
      return { ok: false, error: 'Table tab has reached its maximum limit.' };
    }
    const item = getCafeMenuItem(itemId);
    const prev = this.slots.get(userId);
    this.slots.set(userId, {
      userId,
      itemId,
      remainingSteps: item.maxSteps,
      maxSteps: item.maxSteps,
      servedCount: (prev?.servedCount ?? 0) + 1,
      updatedAt: Date.now(),
    });
    this.orders.push({
      id: `ord_${++this.seq}_${Date.now()}`,
      userId,
      displayName,
      itemId: item.id,
      itemName: item.name,
      price: item.price,
      orderedAt: Date.now(),
    });
    this.totalTab += item.price;
    return { ok: true };
  }

  consumeItem(userId: number): { ok: boolean; error?: string; remainingSteps?: number } {
    const slot = this.slots.get(userId);
    if (!slot) {
      return { ok: false, error: 'You have no drink or food in front of you.' };
    }
    if (slot.remainingSteps <= 0) {
      return { ok: false, error: 'Finished! Order another one.' };
    }
    slot.remainingSteps -= 1;
    slot.updatedAt = Date.now();
    return { ok: true, remainingSteps: slot.remainingSteps };
  }

  summarizeTab(): string {
    if (this.orders.length === 0) return 'Tab is empty';
    const counts = new Map<string, number>();
    for (const o of this.orders) {
      counts.set(o.itemName, (counts.get(o.itemName) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, c]) => `${c} ${name}`)
      .join(', ');
  }

  reset(): void {
    this.totalTab = 0;
    this.orders = [];
    this.slots.clear();
  }

  getPublicState(): TableCafePublicState {
    const slotsObj: Record<number, PlayerCafeSlot> = {};
    for (const [uid, slot] of this.slots.entries()) {
      slotsObj[uid] = { ...slot };
    }
    return {
      tableId: this.tableId,
      totalTab: this.totalTab,
      orders: [...this.orders],
      slots: slotsObj,
      menu: CAFE_MENU,
    };
  }
}
