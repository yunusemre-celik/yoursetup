import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type LocalVideoTrack,
  type Participant,
  type RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteVideoTrack,
} from 'livekit-client';
import type { Socket } from 'socket.io-client';
import { api } from '../api';
import { playBuiltinSound, sounds } from '../sounds';

export type VoiceConnectionQuality = 'excellent' | 'good' | 'poor' | 'unknown';

export interface ScreenShareItem {
  userId: number;
  username: string;
  isLocal: boolean;
  track: LocalVideoTrack | RemoteVideoTrack;
}

interface RemoteAudioNode {
  audioEl: HTMLAudioElement;
  mediaStreamTrack: MediaStreamTrack | null;
  gainNode: GainNode | null;
  sourceNode: MediaStreamAudioSourceNode | null;
}

type SinkCapable = { setSinkId?: (id: string) => Promise<void> };

function applySinkId(target: HTMLAudioElement | AudioContext, sinkId: string): void {
  if (!sinkId) return;
  const sinkTarget = target as (HTMLAudioElement | AudioContext) & SinkCapable;
  if (typeof sinkTarget.setSinkId === 'function') {
    void sinkTarget.setSinkId(sinkId).catch(() => {});
  }
}

export interface UseVoiceResult {
  connectedChannelId: number | null;
  connectingChannelId: number | null;
  connectionState: ConnectionState;
  pingMs: number | null;
  connectionQuality: VoiceConnectionQuality;
  muted: boolean;
  deafened: boolean;
  isScreenSharing: boolean;
  screenShares: ScreenShareItem[];
  pttEnabled: boolean;
  pttKey: string;
  pttActive: boolean;
  voiceThreshold: number;
  soundboardVolume: number;
  speakingUserIds: Set<number>;
  userVolumes: Record<number, number>;
  error: string | null;
  audioInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
  selectedInputId: string;
  selectedOutputId: string;
  joinVoice: (channelId: number) => Promise<void>;
  leaveVoice: () => Promise<void>;
  toggleMute: () => Promise<void>;
  toggleDeafen: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  setUserVolume: (userId: number, percent: number) => void;
  setAudioInput: (deviceId: string) => Promise<void>;
  setAudioOutput: (deviceId: string) => Promise<void>;
  setPttEnabled: (enabled: boolean) => void;
  setPttKey: (code: string) => void;
  setVoiceThreshold: (value: number) => void;
  setSoundboardVolume: (value: number) => void;
  playSoundboardEvent: (payload: { soundId?: number; builtinId?: string }) => Promise<void>;
  refreshDevices: () => Promise<void>;
  clearError: () => void;
}

const VOLUME_STORAGE_KEY = 'hz_user_volumes';
const PTT_ENABLED_KEY = 'hz_ptt_enabled';
const PTT_KEY_STORAGE = 'hz_ptt_key';
const VOICE_THRESHOLD_KEY = 'hz_voice_threshold';
const SOUNDBOARD_VOLUME_KEY = 'hz_soundboard_volume';
const AUDIO_INPUT_STORAGE_KEY = 'hz_audio_input_id';
const AUDIO_OUTPUT_STORAGE_KEY = 'hz_audio_output_id';

function loadSavedNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  } catch {
    return fallback;
  }
}

function loadSavedBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function loadSavedString(key: string, fallback: string): string {
  try {
    const raw = localStorage.getItem(key);
    return raw && raw.trim() ? raw : fallback;
  } catch {
    return fallback;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function mapConnectionQuality(q: ConnectionQuality): VoiceConnectionQuality {
  switch (q) {
    case ConnectionQuality.Excellent:
      return 'excellent';
    case ConnectionQuality.Good:
      return 'good';
    case ConnectionQuality.Poor:
      return 'poor';
    default:
      return 'unknown';
  }
}

function loadSavedVolumes(): Record<number, number> {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<number, number>;
  } catch {
    return {};
  }
}

function getErrorInfo(err: unknown): { name: string; message: string } {
  if (err instanceof Error) {
    return { name: err.name || '', message: err.message || '' };
  }
  if (typeof err === 'object' && err !== null) {
    const rec = err as { name?: unknown; message?: unknown };
    return {
      name: typeof rec.name === 'string' ? rec.name : '',
      message: typeof rec.message === 'string' ? rec.message : '',
    };
  }
  return { name: '', message: typeof err === 'string' ? err : '' };
}

function formatMicError(err: unknown): string {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return 'A secure connection (HTTPS) is required for microphone access.';
  }
  const { name, message } = getErrorInfo(err);
  const combined = `${name} ${message}`.toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    combined.includes('permission denied') ||
    combined.includes('not allowed')
  ) {
    return 'Microphone permission was denied. Allow microphone access in your browser address bar.';
  }
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    combined.includes('requested device not found')
  ) {
    return 'No microphone found. Please make sure your microphone is connected.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is in use by another app or cannot be accessed.';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'The selected microphone is unavailable. Choose another microphone in Audio Settings.';
  }
  return 'Could not access microphone. Please check your browser permissions and microphone connection.';
}

function formatConnectionError(err: unknown): string {
  const { message } = getErrorInfo(err);
  if (!message) return 'Could not connect to the voice channel.';

  if (/pc connection|ice|peerconnection|media/i.test(message)) {
    return 'Could not connect to the voice server (WebRTC). A network or firewall may be blocking the connection.';
  }
  if (/signal|websocket|network|failed to fetch|timeout/i.test(message)) {
    return 'Could not reach the voice server. Please check your connection and try again.';
  }
  return message;
}

export function useVoice(socket: Socket | null): UseVoiceResult {
  const roomRef = useRef<Room | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const remoteNodesRef = useRef<Map<number, RemoteAudioNode>>(new Map());
  const screenAudioNodesRef = useRef<Map<number, HTMLAudioElement>>(new Map());
  const wasMutedBeforeDeafenRef = useRef(false);
  const joinAttemptRef = useRef(0);

  const [connectedChannelId, setConnectedChannelId] = useState<number | null>(null);
  const [connectingChannelId, setConnectingChannelId] = useState<number | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>(
    ConnectionState.Disconnected
  );
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [connectionQuality, setConnectionQuality] =
    useState<VoiceConnectionQuality>('unknown');
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenShares, setScreenShares] = useState<ScreenShareItem[]>([]);
  const [pttEnabled, setPttEnabledState] = useState<boolean>(() =>
    loadSavedBoolean(PTT_ENABLED_KEY, false)
  );
  const [pttKey, setPttKeyState] = useState<string>(() =>
    loadSavedString(PTT_KEY_STORAGE, 'Backquote')
  );
  const [pttActive, setPttActive] = useState(false);
  const [voiceThreshold, setVoiceThresholdState] = useState<number>(() =>
    loadSavedNumber(VOICE_THRESHOLD_KEY, 0, 0, 100)
  );
  const [soundboardVolume, setSoundboardVolumeState] = useState<number>(() =>
    loadSavedNumber(SOUNDBOARD_VOLUME_KEY, 70, 0, 100)
  );
  const [speakingUserIds, setSpeakingUserIds] = useState<Set<number>>(new Set());
  const [userVolumes, setUserVolumes] = useState<Record<number, number>>(loadSavedVolumes);
  const [error, setError] = useState<string | null>(null);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedInputId, setSelectedInputId] = useState<string>(() =>
    loadSavedString(AUDIO_INPUT_STORAGE_KEY, '')
  );
  const [selectedOutputId, setSelectedOutputId] = useState<string>(() =>
    loadSavedString(AUDIO_OUTPUT_STORAGE_KEY, '')
  );

  const connectedChannelIdRef = useRef(connectedChannelId);
  connectedChannelIdRef.current = connectedChannelId;
  const connectingChannelIdRef = useRef(connectingChannelId);
  connectingChannelIdRef.current = connectingChannelId;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const isScreenSharingRef = useRef(isScreenSharing);
  isScreenSharingRef.current = isScreenSharing;
  const pttEnabledRef = useRef(pttEnabled);
  pttEnabledRef.current = pttEnabled;
  const pttKeyRef = useRef(pttKey);
  pttKeyRef.current = pttKey;
  const pttActiveRef = useRef(pttActive);
  pttActiveRef.current = pttActive;
  const soundboardVolumeRef = useRef(soundboardVolume);
  soundboardVolumeRef.current = soundboardVolume;
  const userVolumesRef = useRef(userVolumes);
  userVolumesRef.current = userVolumes;
  const selectedInputIdRef = useRef(selectedInputId);
  selectedInputIdRef.current = selectedInputId;
  const selectedOutputIdRef = useRef(selectedOutputId);
  selectedOutputIdRef.current = selectedOutputId;

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        audioCtxRef.current = new Ctx();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const disconnectBoostGraph = useCallback((node: RemoteAudioNode) => {
    try {
      node.sourceNode?.disconnect();
      node.gainNode?.disconnect();
    } catch {
      // ignore
    }
    node.sourceNode = null;
    node.gainNode = null;
  }, []);

  const applyVolumeToNode = useCallback(
    (userId: number, node: RemoteAudioNode, isDeafened: boolean, volumes: Record<number, number>) => {
      const percent = Math.max(0, Math.min(200, volumes[userId] ?? 100));
      const needsBoost = !isDeafened && percent > 100;

      if (needsBoost && node.mediaStreamTrack) {
        if (!node.gainNode) {
          try {
            const ctx = ensureAudioContext();
            if (ctx) {
              const stream = new MediaStream([node.mediaStreamTrack]);
              const sourceNode = ctx.createMediaStreamSource(stream);
              const gainNode = ctx.createGain();
              sourceNode.connect(gainNode);
              gainNode.connect(ctx.destination);
              node.sourceNode = sourceNode;
              node.gainNode = gainNode;
              if (selectedOutputIdRef.current) {
                applySinkId(ctx, selectedOutputIdRef.current);
              }
            }
          } catch {
            disconnectBoostGraph(node);
          }
        }
        if (node.gainNode) {
          node.gainNode.gain.value = percent / 100;
          node.audioEl.muted = true; // prevent double playout while boosted via WebAudio
          return;
        }
      }

      // Default path (0%-100% or deafened): play directly via native <audio> element
      // so Chromium/browser WebRTC AEC receives the far-end reference signal and cancels echo.
      if (node.gainNode || node.sourceNode) {
        disconnectBoostGraph(node);
      }
      node.audioEl.muted = isDeafened;
      node.audioEl.volume = Math.min(1, percent / 100);
      if (!isDeafened) {
        void node.audioEl.play().catch(() => {});
      }
    },
    [disconnectBoostGraph, ensureAudioContext]
  );

  const detachRemoteAudio = useCallback(
    (userId: number) => {
      const existing = remoteNodesRef.current.get(userId);
      if (!existing) return;
      disconnectBoostGraph(existing);
      existing.audioEl.srcObject = null;
      existing.audioEl.remove();
      remoteNodesRef.current.delete(userId);
    },
    [disconnectBoostGraph]
  );

  const detachScreenAudio = useCallback((userId: number) => {
    const existing = screenAudioNodesRef.current.get(userId);
    if (!existing) return;
    existing.srcObject = null;
    existing.remove();
    screenAudioNodesRef.current.delete(userId);
  }, []);

  const detachAllRemoteAudio = useCallback(() => {
    for (const userId of Array.from(remoteNodesRef.current.keys())) {
      detachRemoteAudio(userId);
    }
    for (const userId of Array.from(screenAudioNodesRef.current.keys())) {
      detachScreenAudio(userId);
    }
  }, [detachRemoteAudio, detachScreenAudio]);

  const attachScreenAudio = useCallback(
    (track: RemoteAudioTrack, participant: RemoteParticipant) => {
      const userId = Number(participant.identity);
      if (!Number.isFinite(userId)) return;

      detachScreenAudio(userId);

      const audioEl = track.attach() as HTMLAudioElement;
      audioEl.autoplay = true;
      audioEl.style.display = 'none';
      audioEl.muted = deafenedRef.current;
      document.body.appendChild(audioEl);

      if (selectedOutputIdRef.current) {
        applySinkId(audioEl, selectedOutputIdRef.current);
      }
      if (!deafenedRef.current) {
        void audioEl.play().catch(() => {});
      }

      screenAudioNodesRef.current.set(userId, audioEl);
    },
    [detachScreenAudio]
  );

  const attachRemoteAudio = useCallback(
    (track: RemoteAudioTrack, participant: RemoteParticipant) => {
      const userId = Number(participant.identity);
      if (!Number.isFinite(userId)) return;

      detachRemoteAudio(userId);

      const audioEl = track.attach() as HTMLAudioElement;
      audioEl.autoplay = true;
      audioEl.style.display = 'none';
      document.body.appendChild(audioEl);

      if (selectedOutputIdRef.current) {
        applySinkId(audioEl, selectedOutputIdRef.current);
      }

      const node: RemoteAudioNode = {
        audioEl,
        mediaStreamTrack: track.mediaStreamTrack ?? null,
        gainNode: null,
        sourceNode: null,
      };
      remoteNodesRef.current.set(userId, node);
      applyVolumeToNode(userId, node, deafenedRef.current, userVolumesRef.current);
    },
    [applyVolumeToNode, detachRemoteAudio]
  );

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devices.filter((d) => d.kind === 'audioinput'));
      setAudioOutputs(devices.filter((d) => d.kind === 'audiooutput'));
    } catch {
      // ignore permission errors before mic access
    }
  }, []);

  const enableMicrophoneSafely = useCallback(
    async (room: Room): Promise<{ ok: true } | { ok: false; errorMessage: string }> => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        return { ok: false, errorMessage: formatMicError(null) };
      }

      try {
        await room.localParticipant.setMicrophoneEnabled(true, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          deviceId: selectedInputIdRef.current || undefined,
        });
        return { ok: true };
      } catch (err) {
        const { name } = getErrorInfo(err);
        // If a previously selected input device is no longer available, retry with default device
        if (
          selectedInputIdRef.current &&
          (name === 'OverconstrainedError' ||
            name === 'ConstraintNotSatisfiedError' ||
            name === 'NotFoundError')
        ) {
          setSelectedInputId('');
          selectedInputIdRef.current = '';
          try {
            localStorage.removeItem(AUDIO_INPUT_STORAGE_KEY);
          } catch {
            // ignore
          }
          try {
            await room.localParticipant.setMicrophoneEnabled(true, {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            });
            return { ok: true };
          } catch (retryErr) {
            return { ok: false, errorMessage: formatMicError(retryErr) };
          }
        }
        return { ok: false, errorMessage: formatMicError(err) };
      }
    },
    []
  );

  const cleanupRoom = useCallback(async () => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      room.removeAllListeners();
      await room.disconnect().catch(() => {});
    }
    detachAllRemoteAudio();
    pttActiveRef.current = false;
    setPttActive(false);
    setIsScreenSharing(false);
    setScreenShares([]);
    setConnectedChannelId(null);
    setConnectingChannelId(null);
    setConnectionState(ConnectionState.Disconnected);
    setPingMs(null);
    setConnectionQuality('unknown');
    setSpeakingUserIds(new Set());
  }, [detachAllRemoteAudio]);

  const leaveVoice = useCallback(async () => {
    joinAttemptRef.current += 1;
    if (roomRef.current) {
      sounds.leave();
    }
    await cleanupRoom();
    socket?.emit('voice:leave');
  }, [cleanupRoom, socket]);

  const joinVoice = useCallback(
    async (channelId: number) => {
      if (
        (connectedChannelIdRef.current === channelId ||
          connectingChannelIdRef.current === channelId) &&
        roomRef.current
      ) {
        return;
      }

      const attempt = ++joinAttemptRef.current;
      setError(null);
      setConnectingChannelId(channelId);
      setConnectionState(ConnectionState.Connecting);

      try {
        if (roomRef.current) {
          await cleanupRoom();
          socket?.emit('voice:leave');
          if (attempt !== joinAttemptRef.current) return;
          setConnectingChannelId(channelId);
          setConnectionState(ConnectionState.Connecting);
        }

        if (audioCtxRef.current?.state === 'suspended') {
          void audioCtxRef.current.resume().catch(() => {});
        }
        const { token, url } = await api.getVoiceToken(channelId);
        if (attempt !== joinAttemptRef.current) return;

        const room = new Room({
          adaptiveStream: false,
          dynacast: false,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            deviceId: selectedInputIdRef.current || undefined,
          },
          publishDefaults: {
            dtx: true,
            red: true,
          },
        });

        room.on(RoomEvent.ConnectionStateChanged, (state) => {
          if (roomRef.current !== room) return;
          setConnectionState(state);
        });

        room.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
          if (roomRef.current !== room) return;
          if (participant === room.localParticipant) {
            setConnectionQuality(mapConnectionQuality(quality));
          }
        });

        room.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
          if (roomRef.current !== room) return;
          if (track.kind === Track.Kind.Audio) {
            if (pub.source === Track.Source.ScreenShareAudio) {
              attachScreenAudio(track as RemoteAudioTrack, participant);
            } else {
              attachRemoteAudio(track as RemoteAudioTrack, participant);
            }
          } else if (
            track.kind === Track.Kind.Video &&
            pub.source === Track.Source.ScreenShare
          ) {
            const uid = Number(participant.identity);
            if (!Number.isFinite(uid)) return;
            const username = participant.name || participant.identity;
            setScreenShares((prev) => [
              ...prev.filter((s) => !(s.userId === uid && !s.isLocal)),
              {
                userId: uid,
                username,
                isLocal: false,
                track: track as RemoteVideoTrack,
              },
            ]);
          }
        });

        room.on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
          if (roomRef.current !== room) return;
          const uid = Number(participant.identity);
          if (!Number.isFinite(uid)) return;
          if (track.kind === Track.Kind.Audio) {
            if (pub.source === Track.Source.ScreenShareAudio) {
              detachScreenAudio(uid);
            } else {
              detachRemoteAudio(uid);
            }
          } else if (
            track.kind === Track.Kind.Video &&
            pub.source === Track.Source.ScreenShare
          ) {
            setScreenShares((prev) =>
              prev.filter((s) => !(s.userId === uid && !s.isLocal))
            );
          }
        });

        room.on(RoomEvent.LocalTrackPublished, (pub) => {
          if (roomRef.current !== room) return;
          if (pub.source === Track.Source.ScreenShare && pub.track) {
            const uid = Number(room.localParticipant.identity);
            const username = room.localParticipant.name || 'You';
            setIsScreenSharing(true);
            setScreenShares((prev) => [
              ...prev.filter((s) => !s.isLocal),
              {
                userId: Number.isFinite(uid) ? uid : -1,
                username,
                isLocal: true,
                track: pub.track as LocalVideoTrack,
              },
            ]);
          }
        });

        room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
          if (roomRef.current !== room) return;
          if (pub.source === Track.Source.ScreenShare) {
            setIsScreenSharing(false);
            setScreenShares((prev) => prev.filter((s) => !s.isLocal));
          }
        });

        room.on(RoomEvent.ParticipantConnected, () => {
          if (roomRef.current !== room) return;
          sounds.join();
        });

        room.on(RoomEvent.ParticipantDisconnected, (participant) => {
          if (roomRef.current !== room) return;
          const uid = Number(participant.identity);
          if (Number.isFinite(uid)) {
            detachRemoteAudio(uid);
            detachScreenAudio(uid);
            setScreenShares((prev) =>
              prev.filter((s) => !(s.userId === uid && !s.isLocal))
            );
          }
          sounds.leave();
        });

        room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
          if (roomRef.current !== room) return;
          const ids = new Set<number>();
          for (const sp of speakers) {
            const uid = Number(sp.identity);
            if (Number.isFinite(uid)) ids.add(uid);
          }
          setSpeakingUserIds(ids);
        });

        room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
          if (roomRef.current !== room) return;
          roomRef.current = null;
          detachAllRemoteAudio();
          pttActiveRef.current = false;
          setPttActive(false);
          setIsScreenSharing(false);
          setScreenShares([]);
          setConnectedChannelId(null);
          setConnectingChannelId(null);
          setConnectionState(ConnectionState.Disconnected);
          setPingMs(null);
          setConnectionQuality('unknown');
          setSpeakingUserIds(new Set());
          socket?.emit('voice:leave');
          if (reason && reason !== DisconnectReason.CLIENT_INITIATED) {
            setError('Voice connection lost. Click the channel to reconnect.');
          }
        });

        roomRef.current = room;
        await room.connect(url, token, { autoSubscribe: true });

        if (attempt !== joinAttemptRef.current || roomRef.current !== room) {
          room.removeAllListeners();
          await room.disconnect().catch(() => {});
          return;
        }

        // Unlock browser audio playback under the user's join click gesture
        void room.startAudio().catch(() => {});

        // Enable microphone unless user is currently muted/deafened or Push-to-Talk is enabled.
        // If microphone fails (e.g., permission denied or no mic), stay connected in listen-only mode.
        const shouldMuteMic = mutedRef.current || deafenedRef.current || pttEnabledRef.current;
        let effectiveMuted = shouldMuteMic;

        if (!shouldMuteMic) {
          const micResult = await enableMicrophoneSafely(room);
          if (attempt !== joinAttemptRef.current || roomRef.current !== room) {
            return;
          }
          if (!micResult.ok) {
            effectiveMuted = true;
            setMuted(true);
            setError(`${micResult.errorMessage} You can still listen to the channel.`);
          }
        } else {
          if (pttEnabledRef.current) {
            setMuted(true);
          }
          await room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
        }

        setConnectedChannelId(channelId);
        setConnectingChannelId(null);
        setConnectionState(ConnectionState.Connected);
        setConnectionQuality(mapConnectionQuality(room.localParticipant.connectionQuality));
        socket?.emit('voice:join', {
          channelId,
          muted: effectiveMuted,
          deafened: deafenedRef.current,
        });
        sounds.join();
        void refreshDevices();
      } catch (err) {
        if (attempt === joinAttemptRef.current) {
          await cleanupRoom();
          setError(formatConnectionError(err));
        }
      }
    },
    [
      attachRemoteAudio,
      attachScreenAudio,
      cleanupRoom,
      detachAllRemoteAudio,
      detachRemoteAudio,
      detachScreenAudio,
      enableMicrophoneSafely,
      refreshDevices,
      socket,
    ]
  );

  const toggleMute = useCallback(async () => {
    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    const nextMuted = !mutedRef.current;
    const wasDeafened = deafenedRef.current;
    const nextDeafened = !nextMuted && wasDeafened ? false : wasDeafened;

    if (nextDeafened !== wasDeafened) {
      setDeafened(nextDeafened);
      for (const [uid, node] of remoteNodesRef.current.entries()) {
        applyVolumeToNode(uid, node, nextDeafened, userVolumesRef.current);
      }
      for (const audioEl of screenAudioNodesRef.current.values()) {
        audioEl.muted = nextDeafened;
        if (!nextDeafened) void audioEl.play().catch(() => {});
      }
    }

    const room = roomRef.current;
    if (room) {
      if (!nextMuted) {
        void room.startAudio().catch(() => {});
        const micResult = await enableMicrophoneSafely(room);
        if (!micResult.ok) {
          setMuted(true);
          setError(micResult.errorMessage);
          socket?.emit('voice:mute-state', {
            muted: true,
            deafened: nextDeafened,
          });
          return;
        }
        setError(null);
        void refreshDevices();
      } else {
        await room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
      }

      setMuted(nextMuted);
      socket?.emit('voice:mute-state', {
        muted: nextMuted,
        deafened: nextDeafened,
      });
    } else {
      setMuted(nextMuted);
    }

    if (nextMuted) sounds.mute();
    else sounds.unmute();
  }, [applyVolumeToNode, enableMicrophoneSafely, refreshDevices, socket]);

  const toggleDeafen = useCallback(async () => {
    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    const nextDeafened = !deafenedRef.current;
    let nextMuted = mutedRef.current;
    if (nextDeafened) {
      wasMutedBeforeDeafenRef.current = mutedRef.current;
      nextMuted = true;
    } else {
      nextMuted = wasMutedBeforeDeafenRef.current;
    }

    setDeafened(nextDeafened);
    for (const [uid, node] of remoteNodesRef.current.entries()) {
      applyVolumeToNode(uid, node, nextDeafened, userVolumesRef.current);
    }
    for (const audioEl of screenAudioNodesRef.current.values()) {
      audioEl.muted = nextDeafened;
      if (!nextDeafened) void audioEl.play().catch(() => {});
    }

    const room = roomRef.current;
    if (room) {
      if (!nextMuted) {
        void room.startAudio().catch(() => {});
        const micResult = await enableMicrophoneSafely(room);
        if (!micResult.ok) {
          nextMuted = true;
          setError(micResult.errorMessage);
        } else {
          setError(null);
          void refreshDevices();
        }
      } else {
        await room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
      }

      setMuted(nextMuted);
      socket?.emit('voice:mute-state', {
        muted: nextMuted,
        deafened: nextDeafened,
      });
    } else {
      setMuted(nextMuted);
    }

    if (nextDeafened) sounds.mute();
    else sounds.unmute();
  }, [applyVolumeToNode, enableMicrophoneSafely, refreshDevices, socket]);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;

    const nextSharing = !isScreenSharingRef.current;
    try {
      await room.localParticipant.setScreenShareEnabled(nextSharing, {
        audio: true,
        resolution: { width: 1280, height: 720, frameRate: 30 },
      });
      setIsScreenSharing(nextSharing);
      if (!nextSharing) {
        setScreenShares((prev) => prev.filter((s) => !s.isLocal));
      }
    } catch (err) {
      const { name, message } = getErrorInfo(err);
      const combined = `${name} ${message}`.toLowerCase();
      if (
        name === 'NotAllowedError' ||
        name === 'AbortError' ||
        combined.includes('permission denied') ||
        combined.includes('cancelled') ||
        combined.includes('canceled')
      ) {
        // User cancelled the browser screen share picker
        return;
      }
      setError('Could not start screen sharing.');
    }
  }, []);

  const setUserVolume = useCallback(
    (userId: number, percent: number) => {
      const clamped = Math.max(0, Math.min(200, Math.round(percent)));
      setUserVolumes((prev) => {
        const next = { ...prev, [userId]: clamped };
        try {
          localStorage.setItem(VOLUME_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        const node = remoteNodesRef.current.get(userId);
        if (node) {
          applyVolumeToNode(userId, node, deafenedRef.current, next);
        }
        return next;
      });
    },
    [applyVolumeToNode]
  );

  const setAudioInput = useCallback(async (deviceId: string) => {
    setSelectedInputId(deviceId);
    selectedInputIdRef.current = deviceId;
    try {
      if (deviceId) localStorage.setItem(AUDIO_INPUT_STORAGE_KEY, deviceId);
      else localStorage.removeItem(AUDIO_INPUT_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (roomRef.current) {
      try {
        await roomRef.current.switchActiveDevice('audioinput', deviceId || 'default');
        setError(null);
      } catch (err) {
        setError(formatMicError(err));
      }
    }
  }, []);

  const setAudioOutput = useCallback(async (deviceId: string) => {
    setSelectedOutputId(deviceId);
    selectedOutputIdRef.current = deviceId;
    try {
      if (deviceId) localStorage.setItem(AUDIO_OUTPUT_STORAGE_KEY, deviceId);
      else localStorage.removeItem(AUDIO_OUTPUT_STORAGE_KEY);
    } catch {
      // ignore
    }
    const targetSink = deviceId || '';
    if (audioCtxRef.current) {
      const sinkCtx = audioCtxRef.current as AudioContext & SinkCapable;
      if (typeof sinkCtx.setSinkId === 'function') {
        void sinkCtx.setSinkId(targetSink).catch(() => {});
      }
    }
    for (const node of remoteNodesRef.current.values()) {
      const sinkEl = node.audioEl as HTMLAudioElement & SinkCapable;
      if (typeof sinkEl.setSinkId === 'function') {
        void sinkEl.setSinkId(targetSink).catch(() => {});
      }
    }
    for (const audioEl of screenAudioNodesRef.current.values()) {
      const sinkEl = audioEl as HTMLAudioElement & SinkCapable;
      if (typeof sinkEl.setSinkId === 'function') {
        void sinkEl.setSinkId(targetSink).catch(() => {});
      }
    }
  }, []);

  const setPttEnabled = useCallback(
    (enabled: boolean) => {
      setPttEnabledState(enabled);
      pttEnabledRef.current = enabled;
      try {
        localStorage.setItem(PTT_ENABLED_KEY, String(enabled));
      } catch {
        // ignore
      }
      if (enabled && roomRef.current) {
        pttActiveRef.current = false;
        setPttActive(false);
        setMuted(true);
        void roomRef.current.localParticipant.setMicrophoneEnabled(false).catch(() => {});
        socket?.emit('voice:mute-state', {
          muted: true,
          deafened: deafenedRef.current,
        });
      }
    },
    [socket]
  );

  const setPttKey = useCallback((code: string) => {
    if (!code) return;
    setPttKeyState(code);
    pttKeyRef.current = code;
    try {
      localStorage.setItem(PTT_KEY_STORAGE, code);
    } catch {
      // ignore
    }
  }, []);

  const setVoiceThreshold = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    setVoiceThresholdState(clamped);
    try {
      localStorage.setItem(VOICE_THRESHOLD_KEY, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const setSoundboardVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    setSoundboardVolumeState(clamped);
    soundboardVolumeRef.current = clamped;
    try {
      localStorage.setItem(SOUNDBOARD_VOLUME_KEY, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const playSoundboardEvent = useCallback(
    async (payload: { soundId?: number; builtinId?: string }) => {
      if (deafenedRef.current) return;
      const vol = Math.max(0, Math.min(1, soundboardVolumeRef.current / 100));
      if (vol <= 0) return;

      if (payload.builtinId) {
        playBuiltinSound(payload.builtinId, vol);
        return;
      }

      if (typeof payload.soundId === 'number' && Number.isInteger(payload.soundId)) {
        try {
          const res = await fetch(`/api/soundboard/${payload.soundId}/audio`, {
            credentials: 'include',
          });
          if (!res.ok) return;
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audio.volume = vol;
          if (selectedOutputIdRef.current) {
            applySinkId(audio, selectedOutputIdRef.current);
          }
          const cleanup = () => URL.revokeObjectURL(url);
          audio.addEventListener('ended', cleanup, { once: true });
          audio.addEventListener('error', cleanup, { once: true });
          await audio.play().catch(cleanup);
        } catch {
          // ignore playback failures
        }
      }
    },
    []
  );

  // Poll WebRTC RTT every 3s while connected to voice
  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) {
      setPingMs(null);
      return;
    }

    let cancelled = false;
    const pollStats = async () => {
      const room = roomRef.current;
      if (!room || cancelled) return;
      try {
        const engine = (
          room as unknown as {
            engine?: {
              pcManager?: {
                publisher?: { pc?: RTCPeerConnection };
                subscriber?: { pc?: RTCPeerConnection };
              };
            };
          }
        ).engine;
        const pc = engine?.pcManager?.publisher?.pc ?? engine?.pcManager?.subscriber?.pc;
        if (!pc) return;
        const stats = await pc.getStats();
        let rttSec: number | null = null;
        stats.forEach((report) => {
          if (
            report.type === 'candidate-pair' &&
            (report.state === 'succeeded' || report.nominated) &&
            typeof report.currentRoundTripTime === 'number'
          ) {
            rttSec = report.currentRoundTripTime;
          }
        });
        if (!cancelled && rttSec !== null) {
          setPingMs(Math.round(rttSec * 1000));
        }
      } catch {
        // ignore transient stats errors
      }
    };

    void pollStats();
    const timer = window.setInterval(() => void pollStats(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [connectionState]);

  // Listen to soundboard:played events for the currently connected voice channel
  useEffect(() => {
    if (!socket) return;
    const handleSoundboardPlayed = (payload: {
      channelId?: number;
      soundId?: number;
      builtinId?: string;
    }) => {
      if (
        connectedChannelIdRef.current !== null &&
        payload?.channelId === connectedChannelIdRef.current
      ) {
        void playSoundboardEvent(payload);
      }
    };
    socket.on('soundboard:played', handleSoundboardPlayed);
    return () => {
      socket.off('soundboard:played', handleSoundboardPlayed);
    };
  }, [playSoundboardEvent, socket]);

  // Global keyboard shortcuts (Ctrl+M mute, Ctrl+D deafen) and Push-to-Talk
  useEffect(() => {
    const releasePtt = () => {
      if (!pttActiveRef.current) return;
      pttActiveRef.current = false;
      setPttActive(false);
      const room = roomRef.current;
      if (room) {
        void room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
        setMuted(true);
        socket?.emit('voice:mute-state', {
          muted: true,
          deafened: deafenedRef.current,
        });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      if (e.ctrlKey && !e.altKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'm') {
          e.preventDefault();
          void toggleMute();
          return;
        }
        if (key === 'd') {
          e.preventDefault();
          void toggleDeafen();
          return;
        }
      }

      if (
        pttEnabledRef.current &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        e.code === pttKeyRef.current &&
        roomRef.current &&
        connectedChannelIdRef.current !== null &&
        !deafenedRef.current &&
        !pttActiveRef.current
      ) {
        const room = roomRef.current;
        pttActiveRef.current = true;
        setPttActive(true);
        void enableMicrophoneSafely(room).then((res) => {
          if (!pttActiveRef.current || roomRef.current !== room) return;
          if (!res.ok) {
            pttActiveRef.current = false;
            setPttActive(false);
            setMuted(true);
            setError(res.errorMessage);
            return;
          }
          setError(null);
          setMuted(false);
          socket?.emit('voice:mute-state', {
            muted: false,
            deafened: deafenedRef.current,
          });
        });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === pttKeyRef.current) {
        releasePtt();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releasePtt);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releasePtt);
    };
  }, [enableMicrophoneSafely, socket, toggleDeafen, toggleMute]);

  useEffect(() => {
    void refreshDevices();
    const handleUnload = () => {
      roomRef.current?.disconnect();
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      void cleanupRoom();
    };
  }, [cleanupRoom, refreshDevices]);

  return {
    connectedChannelId,
    connectingChannelId,
    connectionState,
    pingMs,
    connectionQuality,
    muted,
    deafened,
    isScreenSharing,
    screenShares,
    pttEnabled,
    pttKey,
    pttActive,
    voiceThreshold,
    soundboardVolume,
    speakingUserIds,
    userVolumes,
    error,
    audioInputs,
    audioOutputs,
    selectedInputId,
    selectedOutputId,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    toggleScreenShare,
    setUserVolume,
    setAudioInput,
    setAudioOutput,
    setPttEnabled,
    setPttKey,
    setVoiceThreshold,
    setSoundboardVolume,
    playSoundboardEvent,
    refreshDevices,
    clearError,
  };
}
