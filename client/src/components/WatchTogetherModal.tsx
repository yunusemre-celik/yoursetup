import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Socket } from 'socket.io-client';
import {
  Play,
  Plus,
  SkipForward,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import type { WatchState } from '../types';

interface WatchTogetherModalProps {
  open: boolean;
  onClose: () => void;
  socket: Socket | null;
  watchState: WatchState | null;
}

interface YTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      host?: string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayer;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT) resolve(window.YT);
    };

    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

export function WatchTogetherModal({
  open,
  onClose,
  socket,
  watchState,
}: WatchTogetherModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');

  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playerReadyRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const suppressEventsUntilRef = useRef<number>(0);

  const state: WatchState = watchState ?? {
    queue: [],
    currentItemId: null,
    playing: false,
    baseTime: 0,
    updatedAt: Date.now(),
  };

  const currentItem =
    state.queue.find((item) => item.id === state.currentItemId) ?? null;

  // Request latest watch state when opened
  useEffect(() => {
    if (!open || !socket) return;
    socket.emit('watch:get');
  }, [open, socket]);

  // Mount & destroy YouTube player when modal opens/closes
  useEffect(() => {
    if (!open) {
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
        playerReadyRef.current = false;
        loadedVideoIdRef.current = null;
      }
      return;
    }

    let cancelled = false;

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !playerHostRef.current) return;
      if (playerRef.current) return;

      const innerDiv = document.createElement('div');
      playerHostRef.current.innerHTML = '';
      playerHostRef.current.appendChild(innerDiv);

      const player = new YT.Player(innerDiv, {
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
        },
        events: {
          onReady: () => {
            playerReadyRef.current = true;
          },
          onStateChange: (ev) => {
            if (!socket) return;
            if (Date.now() < suppressEventsUntilRef.current) return;

            const currentTime = player.getCurrentTime?.() ?? 0;
            if (ev.data === YT.PlayerState.PLAYING) {
              socket.emit('watch:play', { time: currentTime });
            } else if (ev.data === YT.PlayerState.PAUSED) {
              socket.emit('watch:pause', { time: currentTime });
            } else if (ev.data === YT.PlayerState.ENDED) {
              socket.emit('watch:next');
            }
          },
        },
      });

      playerRef.current = player;
    });

    return () => {
      cancelled = true;
    };
  }, [open, socket]);

  // Sync incoming watchState into YouTube player
  useEffect(() => {
    if (!open) return;

    const syncTimer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !playerReadyRef.current) return;

      if (!currentItem) {
        if (loadedVideoIdRef.current) {
          suppressEventsUntilRef.current = Date.now() + 1200;
          try {
            player.pauseVideo();
          } catch {
            // ignore
          }
          loadedVideoIdRef.current = null;
        }
        window.clearInterval(syncTimer);
        return;
      }

      const elapsed = state.playing
        ? Math.max(0, (Date.now() - state.updatedAt) / 1000)
        : 0;
      const targetTime = Math.max(0, state.baseTime + elapsed);

      suppressEventsUntilRef.current = Date.now() + 1400;

      if (loadedVideoIdRef.current !== currentItem.videoId) {
        loadedVideoIdRef.current = currentItem.videoId;
        if (state.playing) {
          player.loadVideoById({
            videoId: currentItem.videoId,
            startSeconds: targetTime,
          });
        } else {
          player.cueVideoById({
            videoId: currentItem.videoId,
            startSeconds: targetTime,
          });
        }
      } else {
        const localTime = player.getCurrentTime?.() ?? 0;
        if (Math.abs(localTime - targetTime) > 1.5) {
          player.seekTo(targetTime, true);
        }
        const YT = window.YT;
        const pState = player.getPlayerState?.();
        if (YT) {
          if (state.playing && pState !== YT.PlayerState.PLAYING && pState !== YT.PlayerState.BUFFERING) {
            player.playVideo();
          } else if (!state.playing && pState === YT.PlayerState.PLAYING) {
            player.pauseVideo();
          }
        }
      }

      window.clearInterval(syncTimer);
    }, 150);

    return () => window.clearInterval(syncTimer);
  }, [
    open,
    currentItem?.videoId,
    state.playing,
    state.baseTime,
    state.updatedAt,
  ]);

  if (!open) return null;

  function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    const url = urlInput.trim();
    if (!url || !socket) return;
    socket.emit('watch:add', {
      url,
      ...(titleInput.trim() ? { title: titleInput.trim() } : {}),
    });
    setUrlInput('');
    setTitleInput('');
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-[var(--hz-bg-chat)] rounded-xl border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[var(--hz-bg-sidebar)] border-b border-black/25 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Tv className="w-5 h-5 text-[#F23F43] shrink-0" />
            <h2 className="font-bold text-white text-base truncate">
              Birlikte İzle (YouTube)
            </h2>
            {currentItem && (
              <span className="hidden sm:inline text-xs text-[#949BA4] truncate max-w-xs">
                — {currentItem.title || currentItem.videoId}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#949BA4] hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content: Player + Queue */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-3 gap-4 p-4">
          {/* Player Column */}
          <div className="lg:col-span-2 flex flex-col gap-3">
            <div className="relative w-full aspect-video bg-black rounded-lg overflow-hidden border border-white/10">
              <div
                ref={playerHostRef}
                className="w-full h-full [&>iframe]:w-full [&>iframe]:h-full"
              />
              {!currentItem && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 bg-[var(--hz-bg-rail)]/95">
                  <Tv className="w-10 h-10 text-[#949BA4] mb-2" />
                  <p className="text-sm font-medium text-white">
                    Sırada video yok
                  </p>
                  <p className="text-xs text-[#949BA4] mt-1">
                    Sağdan bir YouTube linki ekleyerek birlikte izlemeye başlayın.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[11px] text-[#949BA4] italic">
                Reklamsız deneyim için uBlock/Brave kullanabilir veya tarayıcı sekmesini
                Ekran Paylaş ile paylaşabilirsin.
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={state.queue.length === 0}
                  onClick={() => socket?.emit('watch:next')}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-md bg-[var(--hz-bg-sidebar)] hover:bg-[var(--hz-bg-hover)] disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Sonraki</span>
                </button>
                <button
                  type="button"
                  disabled={state.queue.length === 0}
                  onClick={() => socket?.emit('watch:clear')}
                  className="px-3 py-1.5 rounded-md bg-[#DA373C]/20 hover:bg-[#DA373C] disabled:opacity-40 text-xs font-medium text-[#FA777C] hover:text-white transition-colors cursor-pointer"
                >
                  Temizle
                </button>
              </div>
            </div>
          </div>

          {/* Queue Column */}
          <div className="flex flex-col gap-3 bg-[var(--hz-bg-sidebar)] rounded-lg p-3 border border-white/5 max-h-[460px]">
            <form onSubmit={handleAddSubmit} className="space-y-2 shrink-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#949BA4]">
                Sıraya Video Ekle
              </div>
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="YouTube linki (watch?v=, youtu.be...)"
                className="w-full bg-[var(--hz-bg-rail)] text-xs text-white rounded-md px-2.5 py-2 outline-none focus:ring-1 focus:ring-[var(--hz-accent)]"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  maxLength={80}
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Başlık (isteğe bağlı)"
                  className="flex-1 min-w-0 bg-[var(--hz-bg-rail)] text-xs text-white rounded-md px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-[var(--hz-accent)]"
                />
                <button
                  type="submit"
                  disabled={!urlInput.trim()}
                  className="px-3 py-1.5 rounded-md bg-[var(--hz-accent)] hover:bg-[var(--hz-accent-hover)] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ekle</span>
                </button>
              </div>
            </form>

            <div className="border-t border-white/5 pt-2 flex-1 overflow-y-auto space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4]">
                Sıra ({state.queue.length})
              </div>
              {state.queue.length === 0 ? (
                <div className="text-xs text-[#949BA4] py-6 text-center">
                  Sıra boş.
                </div>
              ) : (
                state.queue.map((item) => {
                  const isCurrent = item.id === state.currentItemId;
                  return (
                    <div
                      key={item.id}
                      className={`group flex items-center justify-between gap-2 rounded-md px-2.5 py-2 border transition-colors ${
                        isCurrent
                          ? 'bg-[var(--hz-accent)]/20 border-[var(--hz-accent)]/60'
                          : 'bg-[var(--hz-bg-rail)] border-white/5 hover:bg-[var(--hz-bg-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => socket?.emit('watch:select', { itemId: item.id })}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Play
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isCurrent ? 'text-[#23A55A]' : 'text-[#949BA4]'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">
                            {item.title || item.videoId}
                          </div>
                          <div className="text-[10px] text-[#949BA4] truncate">
                            Ekleyen: {item.addedBy}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        title="Sıradan kaldır"
                        onClick={() => socket?.emit('watch:remove', { itemId: item.id })}
                        className="text-[#949BA4] hover:text-[#FA777C] p-1 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
