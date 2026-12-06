import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  KeyRound,
  RefreshCw,
  Shield,
  UserX,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: User;
  users: User[];
}

export function AdminModal({
  open,
  onClose,
  currentUser,
  users,
}: AdminModalProps) {
  const [inviteCode, setInviteCode] = useState('');
  const [loadingInvite, setLoadingInvite] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);

  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [kickConfirmId, setKickConfirmId] = useState<number | null>(null);
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setResetUserId(null);
    setKickConfirmId(null);
    setNewPassword('');
    setLoadingInvite(true);
    api
      .getAdminInvite()
      .then((res) => setInviteCode(res.inviteCode))
      .catch((err: unknown) => {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to fetch invite code',
        });
      })
      .finally(() => setLoadingInvite(false));
  }, [open]);

  if (!open) return null;

  async function handleCopy() {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ type: 'err', text: 'Failed to copy to clipboard.' });
    }
  }

  async function handleRotateInvite() {
    setRotating(true);
    setFeedback(null);
    try {
      const res = await api.rotateAdminInvite();
      setInviteCode(res.inviteCode);
      setFeedback({ type: 'ok', text: 'New invite code generated.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to regenerate invite code.',
      });
    } finally {
      setRotating(false);
    }
  }

  async function handleResetPassword(userId: number) {
    if (newPassword.trim().length < 4) {
      setFeedback({ type: 'err', text: 'Password must be at least 4 characters.' });
      return;
    }
    setBusyUserId(userId);
    setFeedback(null);
    try {
      await api.adminResetPassword(userId, newPassword.trim());
      setFeedback({ type: 'ok', text: 'User password has been reset.' });
      setResetUserId(null);
      setNewPassword('');
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to reset password.',
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleKick(userId: number) {
    setBusyUserId(userId);
    setFeedback(null);
    try {
      await api.adminKickUser(userId);
      setFeedback({ type: 'ok', text: 'User kicked from the server.' });
      setKickConfirmId(null);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to kick user.',
      });
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[var(--hz-bg-chat)] rounded-xl border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--hz-bg-sidebar)] border-b border-black/25 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#FAA61A]" />
            <h2 className="font-bold text-white text-base">Admin Panel</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#949BA4] hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {feedback && (
            <div
              className={`text-xs px-3 py-2 rounded-md border ${
                feedback.type === 'ok'
                  ? 'bg-[#23A55A]/15 border-[#23A55A]/40 text-[#57F287]'
                  : 'bg-[#DA373C]/15 border-[#DA373C]/40 text-[#FA777C]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Invite Code Section */}
          <div className="bg-[var(--hz-bg-sidebar)] rounded-lg p-4 border border-white/5 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#949BA4]">
              Server Invite Code
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 bg-[var(--hz-bg-rail)] rounded-md px-3 py-2 font-mono text-sm text-white select-all truncate">
                {loadingInvite ? 'Loading...' : inviteCode || '—'}
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!inviteCode}
                title="Copy"
                className="px-3 py-2 rounded-md bg-[var(--hz-bg-hover)] hover:bg-[#404249] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#23A55A]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleRotateInvite()}
                disabled={rotating}
                title="Generate new invite code"
                className="px-3 py-2 rounded-md bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
                <span>Regenerate</span>
              </button>
            </div>
            <p className="text-[11px] text-[#949BA4]">
              Regenerating the invite code will invalidate the previous code for new registrations.
            </p>
          </div>

          {/* Member Management */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#949BA4]">
              Members ({users.length})
            </div>

            <div className="space-y-1.5">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                const isResetting = resetUserId === u.id;
                const isConfirmingKick = kickConfirmId === u.id;
                const isBusy = busyUserId === u.id;

                return (
                  <div
                    key={u.id}
                    className="bg-[var(--hz-bg-sidebar)] rounded-lg px-3 py-2.5 border border-white/5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                          style={{ backgroundColor: u.avatarColor }}
                        >
                          {(u.displayName || u.username).slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-medium text-white truncate">
                              {u.displayName || u.username}
                            </span>
                            {u.isAdmin && (
                              <Crown className="w-3.5 h-3.5 text-[#FAA61A] shrink-0" />
                            )}
                            {isSelf && (
                              <span className="text-[10px] bg-white/10 text-[#B5BAC1] px-1.5 py-0.5 rounded">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#949BA4] truncate">
                            @{u.username}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setKickConfirmId(null);
                            setResetUserId(isResetting ? null : u.id);
                            setNewPassword('');
                          }}
                          className="px-2 py-1 rounded text-xs font-medium bg-[var(--hz-bg-hover)] hover:bg-[#404249] text-[#DBDEE1] flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Reset Password</span>
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setResetUserId(null);
                              setKickConfirmId(isConfirmingKick ? null : u.id);
                            }}
                            className="px-2 py-1 rounded text-xs font-medium bg-[#DA373C]/20 hover:bg-[#DA373C] text-[#FA777C] hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <UserX className="w-3 h-3" />
                            <span>Kick</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isResetting && (
                      <div className="flex items-center gap-2 pt-1 border-t border-white/5">
                        <input
                          type="text"
                          autoFocus
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="New password (min 4 characters)"
                          className="flex-1 bg-[var(--hz-bg-rail)] text-xs text-white rounded px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-[var(--hz-accent)]"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResetPassword(u.id)}
                          className="px-3 py-1.5 rounded bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] text-white text-xs font-medium cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setResetUserId(null)}
                          className="px-2 py-1.5 rounded text-xs text-[#949BA4] hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {isConfirmingKick && (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/5 text-xs">
                        <span className="text-[#FA777C]">
                          Kick <strong>{u.displayName || u.username}</strong> from the server?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleKick(u.id)}
                            className="px-2.5 py-1 rounded bg-[#DA373C] hover:bg-[#A1282C] text-white font-medium cursor-pointer"
                          >
                            Yes, Kick
                          </button>
                          <button
                            type="button"
                            onClick={() => setKickConfirmId(null)}
                            className="px-2 py-1 rounded text-[#949BA4] hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
