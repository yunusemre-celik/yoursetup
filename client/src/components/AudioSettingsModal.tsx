import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Mic, MicOff, Music, Volume2, X } from 'lucide-react';

export interface AudioSettingsModalProps {
  open: boolean;
  onClose: () => void;
  audioInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
  selectedInputId: string;
  selectedOutputId: string;
  onSelectInput: (deviceId: string) => void;
  onSelectOutput: (deviceId: string) => void;
  pttEnabled?: boolean;
  pttKey?: string;
  onSetPttEnabled?: (enabled: boolean) => void;
  onSetPttKey?: (code: string) => void;
  voiceThreshold?: number;
  onSetVoiceThreshold?: (value: number) => void;
  soundboardVolume?: number;
  onSetSoundboardVolume?: (value: number) => void;
}

function formatKeyCode(code: string): string {
  if (code === 'Backquote') return '` (É / ~)';
  if (code === 'Space') return 'Boşluk (Space)';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function AudioSettingsModal({
  open,
  onClose,
  audioInputs,
  audioOutputs,
  selectedInputId,
  selectedOutputId,
  onSelectInput,
  onSelectOutput,
  pttEnabled = false,
  pttKey = 'Backquote',
  onSetPttEnabled,
  onSetPttKey,
  voiceThreshold = 0,
  onSetVoiceThreshold,
  soundboardVolume = 70,
  onSetSoundboardVolume,
}: AudioSettingsModalProps) {
  const [testingMic, setTestingMic] = useState(false);
  const [loopback, setLoopback] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [testError, setTestError] = useState<string | null>(null);
  const [bindingKey, setBindingKey] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const loopbackGainRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopMicTest = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (loopbackGainRef.current) {
      try {
        loopbackGainRef.current.disconnect();
      } catch {
        // ignore
      }
      loopbackGainRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    setTestingMic(false);
    setMicLevel(0);
  }, []);

  const startMicTest = useCallback(async () => {
    setTestError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setTestError('Mikrofon testi için güvenli bağlantı (HTTPS) gerekiyor.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: selectedInputId ? { ideal: selectedInputId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) {
        for (const t of stream.getTracks()) t.stop();
        setTestError('Tarayıcı ses analizini desteklemiyor.');
        return;
      }

      const ctx = new Ctx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = loopback ? 1 : 0;

      source.connect(analyser);
      analyser.connect(gain);
      gain.connect(ctx.destination);

      streamRef.current = stream;
      ctxRef.current = ctx;
      loopbackGainRef.current = gain;
      setTestingMic(true);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const pct = Math.min(100, Math.round(rms * 280));
        setMicLevel(pct);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      stopMicTest();
      setTestError('Mikrofona erişilemedi. Tarayıcı izinlerinizi kontrol edin.');
    }
  }, [loopback, selectedInputId, stopMicTest]);

  // Update loopback gain live when toggled during test
  useEffect(() => {
    if (loopbackGainRef.current) {
      loopbackGainRef.current.gain.value = loopback ? 1 : 0;
    }
  }, [loopback]);

  // Cleanly stop mic test & key binding when modal closes or unmounts
  useEffect(() => {
    if (!open) {
      stopMicTest();
      setBindingKey(false);
      setTestError(null);
    }
    return () => {
      stopMicTest();
    };
  }, [open, stopMicTest]);

  // Capture next key when user clicks "Tuş Ata"
  useEffect(() => {
    if (!bindingKey || !open) return;
    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setBindingKey(false);
        return;
      }
      onSetPttKey?.(e.code);
      setBindingKey(false);
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [bindingKey, onSetPttKey, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[var(--hz-bg-chat,#313338)] rounded-xl border border-white/10 shadow-2xl p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-semibold text-white">Ses Ayarları</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#949BA4] hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Input device */}
          <div>
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-2">
              <Mic className="w-3.5 h-3.5" />
              Giriş Cihazı (Mikrofon)
            </label>
            <select
              value={selectedInputId}
              onChange={(e) => onSelectInput(e.target.value)}
              className="w-full bg-[var(--hz-bg-rail,#1E1F22)] text-[#DBDEE1] rounded-md px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--hz-accent,#5865F2)]"
            >
              <option value="">Varsayılan Mikrofon</option>
              {audioInputs.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Mikrofon ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>

          {/* Output device */}
          <div>
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-2">
              <Volume2 className="w-3.5 h-3.5" />
              Çıkış Cihazı (Kulaklık / Hoparlör)
            </label>
            <select
              value={selectedOutputId}
              onChange={(e) => onSelectOutput(e.target.value)}
              className="w-full bg-[var(--hz-bg-rail,#1E1F22)] text-[#DBDEE1] rounded-md px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--hz-accent,#5865F2)]"
            >
              <option value="">Varsayılan Hoparlör</option>
              {audioOutputs.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Hoparlör ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>

          {/* Mic Test & Live Meter */}
          <div className="rounded-lg bg-[var(--hz-bg-panel,#232428)] border border-white/5 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#B5BAC1]">
                Mikrofon Testi
              </span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-[#949BA4] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={loopback}
                    onChange={(e) => setLoopback(e.target.checked)}
                    className="accent-[var(--hz-accent,#5865F2)] cursor-pointer"
                  />
                  Kendimi Dinle
                </label>
                <button
                  type="button"
                  onClick={() => (testingMic ? stopMicTest() : void startMicTest())}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                    testingMic
                      ? 'bg-[#DA373C] hover:bg-[#B82D31] text-white'
                      : 'bg-[var(--hz-accent,#5865F2)] hover:bg-[var(--hz-accent-hover,#4752C4)] text-white'
                  }`}
                >
                  {testingMic ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" />
                      Testi Durdur
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      Mikrofonu Test Et
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="relative h-3 bg-[var(--hz-bg-rail,#1E1F22)] rounded-full overflow-hidden">
              <div
                className="h-full transition-[width] duration-75 rounded-full"
                style={{
                  width: `${micLevel}%`,
                  backgroundColor:
                    micLevel > 80 ? '#FA777C' : micLevel >= voiceThreshold ? '#23A55A' : '#FEE75C',
                }}
              />
              {voiceThreshold > 0 && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white/80"
                  style={{ left: `${voiceThreshold}%` }}
                  title={`Eşik: ${voiceThreshold}%`}
                />
              )}
            </div>

            {testError && <div className="text-xs text-[#FA777C]">{testError}</div>}

            {onSetVoiceThreshold && (
              <div className="pt-1">
                <div className="flex items-center justify-between text-xs text-[#949BA4] mb-1">
                  <span>Ses Algılama Eşiği</span>
                  <span className="font-mono text-[#DBDEE1]">
                    {voiceThreshold === 0 ? 'Otomatik' : `${voiceThreshold}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={voiceThreshold}
                  onChange={(e) => onSetVoiceThreshold(Number(e.target.value))}
                  className="w-full accent-[var(--hz-accent,#5865F2)] cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Push-to-Talk & Shortcuts */}
          {onSetPttEnabled && (
            <div className="rounded-lg bg-[var(--hz-bg-panel,#232428)] border border-white/5 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-[#B5BAC1]" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#B5BAC1]">
                    Bas-Konuş (Push-to-Talk)
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={pttEnabled}
                  onClick={() => onSetPttEnabled(!pttEnabled)}
                  className={`w-10 h-5 rounded-full transition-colors relative cursor-pointer ${
                    pttEnabled ? 'bg-[#23A55A]' : 'bg-[#4E5058]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform absolute top-0.5 ${
                      pttEnabled ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {pttEnabled && onSetPttKey && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-[#949BA4]">Bas-Konuş Tuşu</span>
                  <button
                    type="button"
                    onClick={() => setBindingKey(true)}
                    className={`px-3 py-1.5 rounded text-xs font-mono border cursor-pointer transition-colors ${
                      bindingKey
                        ? 'bg-[var(--hz-accent,#5865F2)]/20 border-[var(--hz-accent,#5865F2)] text-white'
                        : 'bg-[var(--hz-bg-rail,#1E1F22)] border-white/10 text-[#DBDEE1] hover:text-white'
                    }`}
                  >
                    {bindingKey ? 'Bir tuşa basın...' : `${formatKeyCode(pttKey)} · Tuş Ata`}
                  </button>
                </div>
              )}

              <div className="text-[11px] text-[#949BA4] pt-1 border-t border-white/5">
                Kısayollar: <kbd className="px-1.5 py-0.5 rounded bg-[var(--hz-bg-rail,#1E1F22)] text-[#DBDEE1] font-mono">Ctrl+M</kbd> Mikrofon ·{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-[var(--hz-bg-rail,#1E1F22)] text-[#DBDEE1] font-mono">Ctrl+D</kbd> Sağırlaştır
              </div>
            </div>
          )}

          {/* Soundboard Volume */}
          {onSetSoundboardVolume && (
            <div>
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[#B5BAC1] mb-2">
                <span className="flex items-center gap-2">
                  <Music className="w-3.5 h-3.5" />
                  Soundboard Ses Seviyesi
                </span>
                <span className="font-mono text-white">{soundboardVolume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={soundboardVolume}
                onChange={(e) => onSetSoundboardVolume(Number(e.target.value))}
                className="w-full accent-[var(--hz-accent,#5865F2)] cursor-pointer"
              />
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="bg-[var(--hz-accent,#5865F2)] hover:bg-[var(--hz-accent-hover,#4752C4)] text-white text-sm font-medium px-4 py-2 rounded-md cursor-pointer"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
}
