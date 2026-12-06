import { useEffect, useState, type FormEvent } from 'react';
import { Palette, RotateCcw, User as UserIcon, X } from 'lucide-react';
import { api } from '../api';
import type { User, UserStatus } from '../types';

interface ProfileThemeModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: User;
  onUserUpdated: (user: User) => void;
  primaryColor: string;
  secondaryColor: string;
  onSetPrimaryColor: (hex: string) => void;
  onSetSecondaryColor: (hex: string) => void;
  onResetTheme: () => void;
}

const STATUS_OPTIONS: Array<{ id: UserStatus; label: string; color: string }> = [
  { id: 'online', label: 'Online', color: '#23A55A' },
  { id: 'idle', label: 'Idle', color: '#FAA61A' },
  { id: 'dnd', label: 'Do Not Disturb', color: '#F23F43' },
];

export function ProfileThemeModal({
  open,
  onClose,
  currentUser,
  onUserUpdated,
  primaryColor,
  secondaryColor,
  onSetPrimaryColor,
  onSetSecondaryColor,
  onResetTheme,
}: ProfileThemeModalProps) {
  const [tab, setTab] = useState<'profile' | 'theme'>('profile');
  const [displayName, setDisplayName] = useState(
    currentUser.displayName || currentUser.username
  );
  const [avatarColor, setAvatarColor] = useState(currentUser.avatarColor);
  const [status, setStatus] = useState<UserStatus>(currentUser.status || 'online');
  const [customStatus, setCustomStatus] = useState(currentUser.customStatus || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setDisplayName(currentUser.displayName || currentUser.username);
    setAvatarColor(currentUser.avatarColor);
    setStatus(currentUser.status || 'online');
    setCustomStatus(currentUser.customStatus || '');
    setMessage(null);
  }, [open, currentUser]);

  if (!open) return null;

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.updateProfile({
        displayName: displayName.trim() || currentUser.username,
        avatarColor,
        status,
        customStatus: customStatus.trim(),
      });
      onUserUpdated(res.user);
      setMessage({ type: 'ok', text: 'Profile saved.' });
    } catch (err: unknown) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[var(--hz-bg-chat)] rounded-xl border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--hz-bg-sidebar)] border-b border-black/25 flex items-center justify-between shrink-0">
          <h2 className="font-bold text-white text-base">Profile &amp; Theme</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#949BA4] hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 bg-[var(--hz-bg-sidebar)] border-b border-black/20 flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'profile'
                ? 'border-[var(--hz-accent)] text-white'
                : 'border-transparent text-[#949BA4] hover:text-[#DBDEE1]'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span>Profile</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('theme')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'theme'
                ? 'border-[var(--hz-accent)] text-white'
                : 'border-transparent text-[#949BA4] hover:text-[#DBDEE1]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Appearance &amp; Theme</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          {tab === 'profile' ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Live preview */}
              <div className="flex items-center gap-3 p-3 rounded-lg bg-[var(--hz-bg-sidebar)] border border-white/5">
                <div className="relative shrink-0">
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center text-base font-bold text-white"
                    style={{ backgroundColor: avatarColor }}
                  >
                    {(displayName || currentUser.username).slice(0, 2).toUpperCase()}
                  </div>
                  <span
                    className="w-3.5 h-3.5 rounded-full border-2 border-[var(--hz-bg-sidebar)] absolute -bottom-0.5 -right-0.5"
                    style={{
                      backgroundColor:
                        STATUS_OPTIONS.find((s) => s.id === status)?.color ?? '#23A55A',
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {displayName || currentUser.username}
                  </div>
                  <div className="text-xs text-[#949BA4] truncate">
                    @{currentUser.username}
                  </div>
                  {customStatus && (
                    <div className="text-xs text-[#DBDEE1] truncate mt-0.5">
                      {customStatus}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={currentUser.username}
                  className="w-full bg-[var(--hz-bg-rail)] text-sm text-white rounded-md px-3 py-2 outline-none focus:ring-2 focus:ring-[var(--hz-accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
                  Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatus(opt.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-2 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        status === opt.id
                          ? 'bg-[var(--hz-bg-hover)] border-[var(--hz-accent)] text-white'
                          : 'bg-[var(--hz-bg-rail)] border-white/5 text-[#B5BAC1] hover:text-white'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: opt.color }}
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
                  Custom Status
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={customStatus}
                  onChange={(e) => setCustomStatus(e.target.value)}
                  placeholder="e.g. Playing CS2, listening to music..."
                  className="w-full bg-[var(--hz-bg-rail)] text-sm text-white rounded-md px-3 py-2 outline-none focus:ring-2 focus:ring-[var(--hz-accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
                  Avatar Color
                </label>
                <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[var(--hz-bg-sidebar)] border border-white/10 cursor-pointer hover:border-white/25 transition-colors">
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={avatarColor}
                      onChange={(e) => setAvatarColor(e.target.value)}
                      className="w-9 h-9 rounded-md cursor-pointer bg-transparent border-0 p-0"
                    />
                    <span className="text-xs text-[#DBDEE1]">
                      Choose any color
                    </span>
                  </div>
                  <span className="text-xs font-mono text-[#949BA4] uppercase bg-[var(--hz-bg-rail)] px-2 py-1 rounded">
                    {avatarColor}
                  </span>
                </label>
              </div>

              {message && (
                <div
                  className={`text-xs px-3 py-2 rounded-md border ${
                    message.type === 'ok'
                      ? 'bg-[#23A55A]/15 border-[#23A55A]/40 text-[#57F287]'
                      : 'bg-[#DA373C]/15 border-[#DA373C]/40 text-[#FA777C]'
                  }`}
                >
                  {message.text}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 rounded-md text-xs font-medium text-[#B5BAC1] hover:text-white cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-md bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-[#949BA4] leading-relaxed">
                Create your own theme: the colors you pick are applied immediately and saved
                in your browser.
              </p>

              {/* Primary Color */}
              <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--hz-bg-sidebar)] border border-white/10 cursor-pointer hover:border-white/25 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => onSetPrimaryColor(e.target.value)}
                    className="w-10 h-10 rounded-md cursor-pointer bg-transparent border-0 p-0 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">Primary Color</div>
                    <div className="text-[11px] text-[#949BA4]">
                      Buttons, accents, and active elements
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono text-[#DBDEE1] uppercase bg-[var(--hz-bg-rail)] px-2 py-1 rounded shrink-0">
                  {primaryColor}
                </span>
              </label>

              {/* Secondary Color */}
              <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--hz-bg-sidebar)] border border-white/10 cursor-pointer hover:border-white/25 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="color"
                    value={secondaryColor}
                    onChange={(e) => onSetSecondaryColor(e.target.value)}
                    className="w-10 h-10 rounded-md cursor-pointer bg-transparent border-0 p-0 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">Secondary Color</div>
                    <div className="text-[11px] text-[#949BA4]">
                      Background and panel tones
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono text-[#DBDEE1] uppercase bg-[var(--hz-bg-rail)] px-2 py-1 rounded shrink-0">
                  {secondaryColor}
                </span>
              </label>

              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={onResetTheme}
                  className="flex items-center gap-1.5 text-xs text-[#949BA4] hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Default</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-md bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
