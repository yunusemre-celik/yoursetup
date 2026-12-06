import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Maximize2, Monitor, MonitorOff } from 'lucide-react';
import type { UseVoiceResult } from '../hooks/useVoice';

export interface ScreenShareStageProps {
  screenShares: UseVoiceResult['screenShares'];
  isScreenSharing: boolean;
  onStopShare: () => void;
}

function shareKey(item: UseVoiceResult['screenShares'][number]): string {
  return `${item.userId}-${item.isLocal ? 'local' : 'remote'}`;
}

export function ScreenShareStage({
  screenShares,
  isScreenSharing,
  onStopShare,
}: ScreenShareStageProps) {
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [minimized, setMinimized] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const activeShare =
    screenShares.find((s) => shareKey(s) === selectedKey) ?? screenShares[0] ?? null;

  useEffect(() => {
    if (!activeShare) {
      setSelectedKey('');
      return;
    }
    const key = shareKey(activeShare);
    if (key !== selectedKey) {
      setSelectedKey(key);
    }
  }, [activeShare, selectedKey]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !activeShare || minimized) return;

    const track = activeShare.track;
    track.attach(videoEl);
    return () => {
      track.detach(videoEl);
    };
  }, [activeShare, minimized]);

  if (screenShares.length === 0 || !activeShare) return null;

  function handleFullscreen() {
    const el = stageRef.current ?? videoRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  }

  return (
    <div className="bg-[var(--hz-bg-rail,#1E1F22)] border-b border-black/30 shrink-0">
      {/* Header bar */}
      <div className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--hz-bg-panel,#232428)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#DA373C] animate-pulse shrink-0" />
          <Monitor className="w-4 h-4 text-[#23A55A] shrink-0" />
          <span className="text-xs font-semibold text-white truncate">
            {activeShare.isLocal
              ? 'You are sharing your screen'
              : `${activeShare.username} is sharing their screen`}
          </span>

          {screenShares.length > 1 && (
            <div className="flex items-center gap-1 ml-2 overflow-x-auto">
              {screenShares.map((share) => {
                const key = shareKey(share);
                const isSelected = key === shareKey(activeShare);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSelectedKey(key);
                      setMinimized(false);
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                      isSelected
                        ? 'bg-[var(--hz-accent,#5865F2)] text-white'
                        : 'bg-[var(--hz-bg-rail,#1E1F22)] text-[#B5BAC1] hover:text-white'
                    }`}
                  >
                    {share.isLocal ? 'You' : share.username}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!minimized && (
            <button
              type="button"
              onClick={handleFullscreen}
              title="Fullscreen"
              className="flex items-center gap-1 px-2 py-1 rounded text-xs text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover,#35373C)] transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fullscreen</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            title={minimized ? 'Show' : 'Hide'}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-[#B5BAC1] hover:text-white hover:bg-[var(--hz-bg-hover,#35373C)] transition-colors cursor-pointer"
          >
            {minimized ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Show</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Hide</span>
              </>
            )}
          </button>
          {isScreenSharing && (
            <button
              type="button"
              onClick={onStopShare}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-[#DA373C] hover:bg-[#B82D31] text-white transition-colors cursor-pointer"
            >
              <MonitorOff className="w-3.5 h-3.5" />
              <span>Stop Sharing</span>
            </button>
          )}
        </div>
      </div>

      {/* Video Stage */}
      {!minimized && (
        <div
          ref={stageRef}
          className="relative w-full bg-black flex items-center justify-center max-h-[42vh] overflow-hidden"
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full max-h-[42vh] object-contain"
          />
        </div>
      )}
    </div>
  );
}
