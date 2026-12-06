import { useState, type FormEvent } from 'react';
import { Headphones, KeyRound, Lock, User as UserIcon } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

interface AuthScreenProps {
  appName?: string;
  onAuthSuccess: (user: User) => void;
}

export function AuthScreen({ appName = 'YourSetup', onAuthSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(username.trim(), password)
          : await api.register(username.trim(), password, inviteCode.trim());
      onAuthSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-full flex items-center justify-center bg-[#1E1F22] p-4">
      <div className="w-full max-w-md bg-[#313338] rounded-xl shadow-2xl border border-white/5 p-7">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-[#5865F2] flex items-center justify-center shadow-lg shadow-[#5865F2]/25 mb-3">
            <Headphones className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">{appName}</h1>
          <p className="text-sm text-[#949BA4] mt-1">
            {mode === 'login'
              ? 'Welcome back! Sign in to your account.'
              : 'Create your account with your invite code.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 bg-[#1E1F22] p-1 rounded-lg mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-[#313338] text-white shadow'
                : 'text-[#949BA4] hover:text-[#DBDEE1]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#313338] text-white shadow'
                : 'text-[#949BA4] hover:text-[#DBDEE1]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
              Username
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-[#949BA4] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                minLength={2}
                maxLength={24}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="username"
                className="w-full bg-[#1E1F22] text-[#DBDEE1] placeholder-[#6D6F78] rounded-md pl-9 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#5865F2]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#949BA4] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={4}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#1E1F22] text-[#DBDEE1] placeholder-[#6D6F78] rounded-md pl-9 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#5865F2]"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-1.5">
                Invite Code
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#949BA4] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Server invite code"
                  className="w-full bg-[#1E1F22] text-[#DBDEE1] placeholder-[#6D6F78] rounded-md pl-9 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#5865F2]"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="text-sm text-[#FA777C] bg-[#DA373C]/15 border border-[#DA373C]/30 rounded-md px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-60 text-white font-medium py-2.5 rounded-md transition-colors cursor-pointer"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account & Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
