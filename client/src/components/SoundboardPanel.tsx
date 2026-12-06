import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Link2,
  Loader2,
  Music,
  Play,
  Plus,
  Search,
  Square,
  Star,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';

export interface SoundboardItem {
  id: number;
  name: string;
  sizeBytes: number;
  uploadedBy: number;
  sourceUrl?: string | null;
}

export interface MyInstantsSearchResult {
  name: string;
  audioUrl: string;
}

export interface SoundboardPanelProps {
  open: boolean;
  onClose: () => void;
  channelId: number | null;
  customSounds: SoundboardItem[];
  currentUserId: number;
  isAdmin: boolean;
  soundboardVolume: number;
  onChangeVolume: (vol: number) => void;
  onPlayBuiltin?: (id: string) => void;
  onPlayCustom: (id: number) => void;
  onUploadSound: (name: string, dataBase64: string) => Promise<void>;
  onDeleteSound: (id: number) => Promise<void>;
  onSearchMyInstants: (query: string) => Promise<MyInstantsSearchResult[]>;
  onAddMyInstantsLink: (url: string, name?: string) => Promise<void>;
}

type TabId = 'sounds' | 'search' | 'add';

const MAX_SOUND_BYTES = 256000; // 250 KB
const FAVORITES_STORAGE_KEY = 'hz_soundboard_favorites';

function loadFavoriteIds(): Set<number> {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is number => typeof v === 'number' && Number.isInteger(v)));
  } catch {
    return new Set();
  }
}

function saveFavoriteIds(ids: Set<number>): void {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore storage errors
  }
}

export function SoundboardPanel({
  open,
  onClose,
  channelId,
  customSounds,
  currentUserId,
  isAdmin,
  soundboardVolume,
  onChangeVolume,
  onPlayCustom,
  onUploadSound,
  onDeleteSound,
  onSearchMyInstants,
  onAddMyInstantsLink,
}: SoundboardPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>('sounds');
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(loadFavoriteIds);

  // Saved sounds delete state
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [soundsError, setSoundsError] = useState<string | null>(null);

  // MyInstants search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MyInstantsSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [previewingUrl, setPreviewingUrl] = useState<string | null>(null);
  const [addingUrl, setAddingUrl] = useState<string | null>(null);
  const [addedUrls, setAddedUrls] = useState<Set<string>>(new Set());

  // Link add state
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');
  const [addingLink, setAddingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);

  // Local file upload state
  const [soundName, setSoundName] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Newest sounds first (id DESC)
  const sortedSounds = useMemo(
    () => [...customSounds].sort((a, b) => b.id - a.id),
    [customSounds]
  );

  const favoriteSounds = useMemo(
    () => sortedSounds.filter((s) => favoriteIds.has(s.id)),
    [favoriteIds, sortedSounds]
  );

  function stopPreview() {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
      previewAudioRef.current = null;
    }
    setPreviewingUrl(null);
  }

  // Keep preview volume synced when slider changes
  useEffect(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.volume = Math.max(0, Math.min(1, soundboardVolume / 100));
    }
  }, [soundboardVolume]);

  // Stop any local preview when modal closes or unmounts
  useEffect(() => {
    if (!open) {
      stopPreview();
    }
    return () => {
      stopPreview();
    };
  }, [open]);

  if (!open) return null;

  function toggleFavorite(soundId: number) {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(soundId)) {
        next.delete(soundId);
      } else {
        next.add(soundId);
      }
      saveFavoriteIds(next);
      return next;
    });
  }

  function handleTogglePreview(audioUrl: string) {
    if (previewingUrl === audioUrl) {
      stopPreview();
      return;
    }
    stopPreview();
    const previewSrc = `/api/soundboard/myinstants/preview?url=${encodeURIComponent(audioUrl)}`;
    const audio = new Audio(previewSrc);
    audio.volume = Math.max(0, Math.min(1, soundboardVolume / 100));
    previewAudioRef.current = audio;
    setPreviewingUrl(audioUrl);

    const onDone = () => {
      if (previewAudioRef.current === audio) {
        previewAudioRef.current = null;
        setPreviewingUrl(null);
      }
    };
    audio.addEventListener('ended', onDone, { once: true });
    audio.addEventListener('error', onDone, { once: true });
    void audio.play().catch(onDone);
  }

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchError(null);
    setSearching(true);
    setHasSearched(true);
    stopPreview();
    try {
      const results = await onSearchMyInstants(q);
      setSearchResults(results);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleAddSearchResult(item: MyInstantsSearchResult) {
    setSearchError(null);
    setAddingUrl(item.audioUrl);
    try {
      await onAddMyInstantsLink(item.audioUrl, item.name);
      setAddedUrls((prev) => new Set(prev).add(item.audioUrl));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to add sound.');
    } finally {
      setAddingUrl(null);
    }
  }

  async function handleLinkSubmit(e: FormEvent) {
    e.preventDefault();
    setLinkError(null);
    setLinkSuccess(null);

    const trimmedUrl = linkUrl.trim();
    const trimmedName = linkName.trim();
    if (!trimmedUrl) {
      setLinkError('Please paste a myinstants.com link.');
      return;
    }

    setAddingLink(true);
    try {
      await onAddMyInstantsLink(trimmedUrl, trimmedName || undefined);
      setLinkUrl('');
      setLinkName('');
      setLinkSuccess('Sound added to the server!');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Failed to add link.');
    } finally {
      setAddingLink(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    setUploadSuccess(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_SOUND_BYTES) {
      setSelectedFile(null);
      setUploadError('File size must be at most 250 KB.');
      return;
    }
    setSelectedFile(file);
    if (!soundName.trim()) {
      const base = file.name.replace(/\.[^.]+$/, '').slice(0, 28);
      setSoundName(base);
    }
  }

  async function handleUploadSubmit(e: FormEvent) {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    const trimmedName = soundName.trim();
    if (!trimmedName) {
      setUploadError('Please enter a name for the sound.');
      return;
    }
    if (!selectedFile) {
      setUploadError('Please select an audio file.');
      return;
    }
    if (selectedFile.size > MAX_SOUND_BYTES) {
      setUploadError('File size must be at most 250 KB.');
      return;
    }

    setUploading(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(selectedFile);
      });

      await onUploadSound(trimmedName, dataBase64);
      setSoundName('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadSuccess('Sound file uploaded!');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload sound.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: number) {
    setSoundsError(null);
    setDeletingId(id);
    try {
      await onDeleteSound(id);
      if (favoriteIds.has(id)) {
        setFavoriteIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          saveFavoriteIds(next);
          return next;
        });
      }
    } catch (err) {
      setSoundsError(err instanceof Error ? err.message : 'Failed to delete sound.');
    } finally {
      setDeletingId(null);
    }
  }

  function renderSoundCard(s: SoundboardItem, keyPrefix: string) {
    const canDelete = isAdmin || s.uploadedBy === currentUserId;
    const isFav = favoriteIds.has(s.id);

    return (
      <div
        key={`${keyPrefix}-${s.id}`}
        className="group flex items-center justify-between gap-1 rounded-lg bg-[var(--hz-bg-rail,#1E1F22)] hover:bg-[var(--hz-bg-hover,#35373C)] border border-white/5 px-2.5 py-2 transition-colors min-w-0"
      >
        <button
          type="button"
          disabled={channelId === null}
          onClick={() => onPlayCustom(s.id)}
          className="flex-1 min-w-0 text-left text-xs font-medium text-[#DBDEE1] hover:text-white disabled:opacity-45 disabled:cursor-not-allowed truncate cursor-pointer"
          title={s.name}
        >
          🔊 {s.name}
        </button>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            title={isFav ? 'Remove from favorites' : 'Add to favorites'}
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(s.id);
            }}
            className={`p-0.5 rounded cursor-pointer transition-colors ${
              isFav
                ? 'text-[#FEE75C]'
                : 'text-[#949BA4] hover:text-[#FEE75C]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
          </button>
          {canDelete && (
            <button
              type="button"
              title="Delete sound"
              disabled={deletingId === s.id}
              onClick={(e) => {
                e.stopPropagation();
                void handleDelete(s.id);
              }}
              className="text-[#949BA4] hover:text-[#FA777C] p-0.5 cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85vh] bg-[var(--hz-bg-chat,#313338)] rounded-xl border border-white/10 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[var(--hz-bg-sidebar,#2B2D31)] border-b border-black/25 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Music className="w-4 h-4 text-[var(--hz-accent,#5865F2)] shrink-0" />
            <h2 className="text-sm font-semibold text-white">Soundboard</h2>
            {channelId === null && (
              <span className="text-[11px] text-[#949BA4] truncate">(Not connected to a voice channel)</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#949BA4] hover:text-white p-1 rounded cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-3 pt-2 bg-[var(--hz-bg-sidebar,#2B2D31)] border-b border-black/25 flex items-center gap-1 shrink-0">
          {(
            [
              { id: 'sounds', label: 'Sounds' },
              { id: 'search', label: 'Search MyInstants' },
              { id: 'add', label: 'Link / File' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id !== 'search') stopPreview();
                  setActiveTab(tab.id);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-t-md border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-white border-[var(--hz-accent,#5865F2)] bg-[var(--hz-bg-chat,#313338)]/60'
                    : 'text-[#949BA4] border-transparent hover:text-[#DBDEE1]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Volume bar */}
        <div className="px-4 py-2.5 bg-[var(--hz-bg-panel,#232428)] border-b border-black/20 flex items-center gap-3 shrink-0">
          <Volume2 className="w-4 h-4 text-[#B5BAC1] shrink-0" />
          <input
            type="range"
            min={0}
            max={100}
            value={soundboardVolume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            className="flex-1 accent-[var(--hz-accent,#5865F2)] cursor-pointer"
          />
          <span className="text-xs font-mono text-[#DBDEE1] w-9 text-right">
            {soundboardVolume}%
          </span>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {activeTab === 'sounds' && (
            <>
              {soundsError && (
                <div className="text-xs text-[#FA777C]">{soundsError}</div>
              )}

              {/* User's local favorites (newest first) */}
              {favoriteSounds.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FEE75C] mb-2">
                    <Star className="w-3.5 h-3.5 fill-current" />
                    My Favorites ({favoriteSounds.length})
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {favoriteSounds.map((s) => renderSoundCard(s, 'fav'))}
                  </div>
                </div>
              )}

              {/* All shared sounds (newest first) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#949BA4]">
                    All Sounds ({sortedSounds.length}/40)
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('search')}
                    className="flex items-center gap-1 text-xs font-medium text-[var(--hz-accent,#5865F2)] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Sound
                  </button>
                </div>

                {sortedSounds.length === 0 ? (
                  <div className="text-xs text-[#949BA4] bg-[var(--hz-bg-rail,#1E1F22)]/60 rounded-lg p-4 text-center">
                    No sounds added yet. You can add sounds from the &quot;Search MyInstants&quot; or &quot;Link / File&quot; tab.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {sortedSounds.map((s) => renderSoundCard(s, 'all'))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'search' && (
            <div className="space-y-3">
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#949BA4] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    maxLength={60}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search sounds on MyInstants (e.g. vine boom, bruhh)"
                    className="w-full bg-[var(--hz-bg-rail,#1E1F22)] text-xs text-white rounded-md pl-8 pr-3 py-2 outline-none focus:ring-1 focus:ring-[var(--hz-accent,#5865F2)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !searchQuery.trim()}
                  className="bg-[var(--hz-accent,#5865F2)] hover:bg-[var(--hz-accent-hover,#4752C4)] disabled:opacity-50 text-white text-xs font-medium px-3.5 py-2 rounded-md cursor-pointer shrink-0"
                >
                  {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
                </button>
              </form>

              {searchError && (
                <div className="text-xs text-[#FA777C]">{searchError}</div>
              )}

              {searching ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#949BA4]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Searching...
                </div>
              ) : searchResults.length > 0 ? (
                <div className="space-y-1.5">
                  {searchResults.map((r) => {
                    const isPreviewing = previewingUrl === r.audioUrl;
                    const isAdding = addingUrl === r.audioUrl;
                    const isAdded =
                      addedUrls.has(r.audioUrl) ||
                      customSounds.some((cs) => cs.sourceUrl === r.audioUrl);

                    return (
                      <div
                        key={r.audioUrl}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[var(--hz-bg-rail,#1E1F22)] border border-white/5 px-3 py-2"
                      >
                        <span
                          className="text-xs text-[#DBDEE1] truncate flex-1 min-w-0"
                          title={r.name}
                        >
                          {r.name}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePreview(r.audioUrl)}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                              isPreviewing
                                ? 'bg-[#DA373C]/20 text-[#FA777C] hover:bg-[#DA373C]/30'
                                : 'bg-[var(--hz-bg-hover,#35373C)] text-[#DBDEE1] hover:text-white'
                            }`}
                            title="Only you can hear this"
                          >
                            {isPreviewing ? (
                              <>
                                <Square className="w-3 h-3 fill-current" />
                                Stop
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 fill-current" />
                                Preview
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isAdding || isAdded}
                            onClick={() => void handleAddSearchResult(r)}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                              isAdded
                                ? 'bg-[#23A55A]/20 text-[#23A55A] cursor-default'
                                : 'bg-[var(--hz-accent,#5865F2)] hover:bg-[var(--hz-accent-hover,#4752C4)] text-white cursor-pointer disabled:opacity-50'
                            }`}
                          >
                            {isAdding ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : isAdded ? (
                              <>
                                <Check className="w-3 h-3" />
                                Added
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" />
                                Add
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : hasSearched ? (
                <div className="py-6 text-center text-xs text-[#949BA4]">
                  No results found. Try another keyword.
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-[#949BA4]">
                  Search sounds on MyInstants, preview them privately, and add them to the server in one click.
                </div>
              )}
            </div>
          )}

          {activeTab === 'add' && (
            <div className="space-y-4">
              {/* MyInstants link form */}
              <form
                onSubmit={handleLinkSubmit}
                className="p-3 rounded-lg bg-[var(--hz-bg-rail,#1E1F22)] border border-white/10 space-y-2.5"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#DBDEE1]">
                  <Link2 className="w-3.5 h-3.5 text-[var(--hz-accent,#5865F2)]" />
                  Add MyInstants Link
                </div>
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    setLinkError(null);
                    setLinkSuccess(null);
                  }}
                  placeholder="https://www.myinstants.com/en/instant/..."
                  className="w-full bg-[var(--hz-bg-sidebar,#2B2D31)] text-xs text-white rounded px-2.5 py-2 outline-none focus:ring-1 focus:ring-[var(--hz-accent,#5865F2)]"
                />
                <input
                  type="text"
                  maxLength={32}
                  value={linkName}
                  onChange={(e) => setLinkName(e.target.value)}
                  placeholder="Custom name (optional)"
                  className="w-full bg-[var(--hz-bg-sidebar,#2B2D31)] text-xs text-white rounded px-2.5 py-2 outline-none focus:ring-1 focus:ring-[var(--hz-accent,#5865F2)]"
                />
                {linkError && <div className="text-xs text-[#FA777C]">{linkError}</div>}
                {linkSuccess && <div className="text-xs text-[#23A55A]">{linkSuccess}</div>}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={addingLink || !linkUrl.trim()}
                    className="flex items-center gap-1.5 bg-[var(--hz-accent,#5865F2)] hover:bg-[var(--hz-accent-hover,#4752C4)] disabled:opacity-50 text-white text-xs font-medium px-3 py-1.5 rounded cursor-pointer"
                  >
                    {addingLink ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    {addingLink ? 'Adding...' : 'Add Link'}
                  </button>
                </div>
              </form>

              <div className="flex items-center gap-2 text-[11px] text-[#949BA4]">
                <div className="h-px flex-1 bg-white/10" />
                <span>or upload a local file</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              {/* Local 250 KB file upload form */}
              <form
                onSubmit={handleUploadSubmit}
                className="p-3 rounded-lg bg-[var(--hz-bg-rail,#1E1F22)] border border-white/10 space-y-2.5"
              >
                <div className="text-[11px] text-[#949BA4]">
                  + Add Sound (Max 250 KB, MP3/WAV/OGG/WebM)
                </div>
                <input
                  type="text"
                  maxLength={32}
                  value={soundName}
                  onChange={(e) => setSoundName(e.target.value)}
                  placeholder="Sound name (e.g. Applause)"
                  className="w-full bg-[var(--hz-bg-sidebar,#2B2D31)] text-xs text-white rounded px-2.5 py-2 outline-none focus:ring-1 focus:ring-[var(--hz-accent,#5865F2)]"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,.mp3,.wav,.ogg,.webm"
                  onChange={handleFileChange}
                  className="block w-full text-xs text-[#B5BAC1] file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-medium file:bg-[var(--hz-bg-hover,#35373C)] file:text-white hover:file:bg-[#404249] cursor-pointer"
                />
                {selectedFile && (
                  <div className="text-[11px] text-[#949BA4]">
                    {selectedFile.name} ({Math.ceil(selectedFile.size / 1024)} KB)
                  </div>
                )}
                {uploadError && <div className="text-xs text-[#FA777C]">{uploadError}</div>}
                {uploadSuccess && <div className="text-xs text-[#23A55A]">{uploadSuccess}</div>}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={uploading}
                    className="flex items-center gap-1.5 bg-[var(--hz-accent,#5865F2)] hover:bg-[var(--hz-accent-hover,#4752C4)] disabled:opacity-50 text-white text-xs font-medium px-3 py-1.5 rounded cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Upload'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
