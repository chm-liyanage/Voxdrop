import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Music,
  Square,
  Upload,
} from 'lucide-react';
import { AUDIO_PRESETS, QUICK_EMOJIS, VISUAL_PRESETS } from '../data/starterPresets';
import { analyzeAudioBlob, buildPreviewStarterWavBlob } from '../utils/audioSynth';
import {
  clampTrimRange,
  formatSeconds,
  MAX_STICKER_DURATION_SEC,
  type CropMode,
  type DeliveryMode,
  type SourceMode,
  type StickerRecord,
  type WhatsAppConnectionState,
} from '../utils/stickerSpec';
import { AudioTrimmer } from './AudioTrimmer';
import { WhatsAppPreview } from './WhatsAppPreview';

interface StudioViewProps {
  waState: WhatsAppConnectionState;
  activeSticker: StickerRecord | null;
  onStickerBuilt: (sticker: StickerRecord) => void;
  onOpenLinkDevice: () => void;
  onSendSticker: (params: {
    stickerId: string;
    recipient: string;
    deliveryMode: DeliveryMode;
  }) => Promise<void>;
}

export function StudioView({
  waState,
  activeSticker,
  onStickerBuilt,
  onOpenLinkDevice,
  onSendSticker,
}: StudioViewProps) {
  const [sourceMode, setSourceMode] = useState<SourceMode>('image-audio');

  // Visual source state
  const [presetVisualId, setPresetVisualId] = useState<string>(VISUAL_PRESETS[0].id);
  const [visualFile, setVisualFile] = useState<File | null>(null);
  const [visualPreviewUrl, setVisualPreviewUrl] = useState<string>(VISUAL_PRESETS[0].imageUrl);
  const [cropMode, setCropMode] = useState<CropMode>('contain');
  const [removeWhiteBg, setRemoveWhiteBg] = useState<boolean>(false);

  // Audio source state
  const [presetAudioId, setPresetAudioId] = useState<string>(AUDIO_PRESETS[0].id);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string>('');
  const [waveform, setWaveform] = useState<number[]>(AUDIO_PRESETS[0].waveform);
  const [sourceDurationSec, setSourceDurationSec] = useState<number>(AUDIO_PRESETS[0].durationSec);
  const [trimStartSec, setTrimStartSec] = useState<number>(0);
  const [trimDurationSec, setTrimDurationSec] = useState<number>(AUDIO_PRESETS[0].durationSec);
  const [normalizeAudio, setNormalizeAudio] = useState<boolean>(true);

  // Microphone recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Metadata state
  const [title, setTitle] = useState('Bass Drop');
  const [packName, setPackName] = useState('VOXDROP Pack');
  const [author, setAuthor] = useState('Chamalsha Liyanage');
  const [emoji, setEmoji] = useState('💿');

  // Build & playback state
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [builtSticker, setBuiltSticker] = useState<StickerRecord | null>(activeSticker);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  // Sync if user loaded a sticker from the Library tab or returned to Studio
  useEffect(() => {
    if (activeSticker) {
      setBuiltSticker(activeSticker);
      setTitle(activeSticker.title);
      setPackName(activeSticker.packName);
      setAuthor(activeSticker.author);
      setEmoji(activeSticker.emoji);
      setWaveform(activeSticker.waveform);
      setSourceDurationSec(activeSticker.durationSec);
      setTrimStartSec(0);
      setTrimDurationSec(activeSticker.durationSec);
      const matchedPreset = VISUAL_PRESETS.find(
        (p) => p.label.toLowerCase() === activeSticker.title.toLowerCase()
      );
      if (matchedPreset) {
        setPresetVisualId(matchedPreset.id);
        setVisualPreviewUrl(matchedPreset.imageUrl);
        setPresetAudioId(matchedPreset.defaultAudioId);
      }
    }
  }, [activeSticker]);

  // Create preview blob URL for selected built-in sound preset
  useEffect(() => {
    if (audioFile) return;
    const wavBlob = buildPreviewStarterWavBlob(presetAudioId);
    const url = URL.createObjectURL(wavBlob);
    setAudioPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [presetAudioId, audioFile]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    };
  }, []);

  function stopPlayback() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    setIsPlaying(false);
    setPlayProgress(0);
  }

  function handleTogglePlay() {
    if (isPlaying) {
      stopPlayback();
      return;
    }

    const playbackSrc = builtSticker ? builtSticker.oggUrl : audioPreviewUrl;
    if (!playbackSrc) return;

    const audio = new Audio(playbackSrc);
    audioElRef.current = audio;

    const startOffset = builtSticker ? 0 : trimStartSec;
    const playLen = builtSticker ? builtSticker.durationSec : trimDurationSec;

    audio.addEventListener('loadedmetadata', () => {
      if (startOffset > 0 && Number.isFinite(audio.duration) && startOffset < audio.duration) {
        audio.currentTime = startOffset;
      }
      audio.play().catch(() => {
        stopPlayback();
      });
    });

    audio.addEventListener('ended', () => {
      stopPlayback();
    });

    setIsPlaying(true);

    const tick = () => {
      if (!audioElRef.current) return;
      const elapsed = Math.max(0, audioElRef.current.currentTime - startOffset);
      const progress = Math.min(1, elapsed / Math.max(0.2, playLen));
      setPlayProgress(progress);
      if (elapsed >= playLen) {
        stopPlayback();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  function handleSelectPresetVisual(presetId: string) {
    const preset = VISUAL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    stopPlayback();
    setVisualFile(null);
    setPresetVisualId(preset.id);
    setVisualPreviewUrl(preset.imageUrl);
    setEmoji(preset.defaultEmoji);
    setTitle(preset.label);
    setRemoveWhiteBg(false);
    setBuiltSticker(null);
    setBuildError(null);

    if (!audioFile) {
      const matchingAudio = AUDIO_PRESETS.find((a) => a.id === preset.defaultAudioId);
      if (matchingAudio) {
        setPresetAudioId(matchingAudio.id);
        setWaveform(matchingAudio.waveform);
        setSourceDurationSec(matchingAudio.durationSec);
        setTrimStartSec(0);
        setTrimDurationSec(matchingAudio.durationSec);
      }
    }
  }

  function handleSelectPresetAudio(presetId: string) {
    const preset = AUDIO_PRESETS.find((a) => a.id === presetId);
    if (!preset) return;
    stopPlayback();
    setAudioFile(null);
    setPresetAudioId(preset.id);
    setWaveform(preset.waveform);
    setSourceDurationSec(preset.durationSec);
    setTrimStartSec(0);
    setTrimDurationSec(preset.durationSec);
    setBuiltSticker(null);
    setBuildError(null);
  }

  async function handleVisualFileChange(file: File | null) {
    if (!file) return;
    stopPlayback();
    setBuildError(null);
    setBuiltSticker(null);
    setVisualFile(file);
    const objectUrl = URL.createObjectURL(file);
    setVisualPreviewUrl(objectUrl);
    setRemoveWhiteBg(false);
    setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Custom Sticker');

    if (sourceMode === 'video' || file.type.startsWith('video/')) {
      try {
        const analysis = await analyzeAudioBlob(file);
        setWaveform(analysis.waveform);
        setSourceDurationSec(analysis.durationSec);
        const clamped = clampTrimRange(0, Math.min(4, analysis.durationSec), analysis.durationSec);
        setTrimStartSec(clamped.startSec);
        setTrimDurationSec(clamped.durationSec);
        setAudioPreviewUrl(objectUrl);
      } catch {
        setSourceDurationSec(6);
        setTrimStartSec(0);
        setTrimDurationSec(4);
      }
    }
  }

  async function handleAudioFileChange(file: File | null) {
    if (!file) return;
    stopPlayback();
    setBuildError(null);
    setBuiltSticker(null);
    setAudioFile(file);
    const objectUrl = URL.createObjectURL(file);
    setAudioPreviewUrl(objectUrl);

    try {
      const analysis = await analyzeAudioBlob(file);
      setWaveform(analysis.waveform);
      setSourceDurationSec(analysis.durationSec);
      const clamped = clampTrimRange(0, Math.min(4, analysis.durationSec), analysis.durationSec);
      setTrimStartSec(clamped.startSec);
      setTrimDurationSec(clamped.durationSec);
    } catch {
      setSourceDurationSec(6);
      setTrimStartSec(0);
      setTrimDurationSec(4);
    }
  }

  async function handleToggleRecording() {
    setMicError(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone recording requires localhost (127.0.0.1) or HTTPS. On mobile LAN, upload an audio file instead.');
      return;
    }

    try {
      stopPlayback();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const recordedBlob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const recordedFile = new File([recordedBlob], `voice-clip-${Date.now()}.webm`, {
          type: recordedBlob.type,
        });
        await handleAudioFileChange(recordedFile);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);

      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          const next = Number((prev + 0.1).toFixed(1));
          if (next >= MAX_STICKER_DURATION_SEC) {
            recorder.stop();
            if (recordTimerRef.current) clearInterval(recordTimerRef.current);
            setIsRecording(false);
            return MAX_STICKER_DURATION_SEC;
          }
          return next;
        });
      }, 100);
    } catch {
      setMicError('Microphone permission was denied. Allow mic access or upload an audio file.');
    }
  }

  function handleChangeStart(nextStart: number) {
    stopPlayback();
    const clamped = clampTrimRange(nextStart, trimDurationSec, sourceDurationSec);
    setTrimStartSec(clamped.startSec);
    setTrimDurationSec(clamped.durationSec);
    setBuiltSticker(null);
  }

  function handleChangeDuration(nextDuration: number) {
    stopPlayback();
    const clamped = clampTrimRange(trimStartSec, nextDuration, sourceDurationSec);
    setTrimStartSec(clamped.startSec);
    setTrimDurationSec(clamped.durationSec);
    setBuiltSticker(null);
  }

  async function handleBuildSticker(e: React.FormEvent) {
    e.preventDefault();
    stopPlayback();
    setBuildError(null);

    if (sourceMode === 'video' && !visualFile) {
      setBuildError('Upload an MP4, WebM, or MOV video clip first.');
      return;
    }

    setIsBuilding(true);
    try {
      const formData = new FormData();
      formData.append('mode', sourceMode);
      formData.append('title', title);
      formData.append('packName', packName);
      formData.append('author', author);
      formData.append('emoji', emoji);
      formData.append('trimStartSec', String(trimStartSec));
      formData.append('trimDurationSec', String(trimDurationSec));
      formData.append('cropMode', cropMode);
      formData.append('removeWhiteBg', String(removeWhiteBg));
      formData.append('normalizeAudio', String(normalizeAudio));

      if (visualFile) {
        formData.append('visual', visualFile);
      } else {
        formData.append('presetVisualId', presetVisualId);
      }

      if (audioFile) {
        formData.append('audio', audioFile);
      } else if (sourceMode !== 'video') {
        formData.append('presetAudioId', presetAudioId);
      }

      const res = await fetch('/api/stickers/process', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to encode audio sticker.');
      }

      setBuiltSticker(data.sticker);
      setWaveform(data.sticker.waveform);
      onStickerBuilt(data.sticker);
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Unable to build audio sticker.');
    } finally {
      setIsBuilding(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Page Title & Mode Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Create an Audio Sticker
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Combine graphics or video with a trimmed Ogg/Opus clip, then send straight to WhatsApp.
          </p>
        </div>

        {/* Source Mode Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Sticker creation mode"
          className="inline-flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-lg self-start sm:self-auto"
        >
          {(
            [
              { id: 'image-audio', label: 'Image + Audio', icon: ImageIcon },
              { id: 'video', label: 'Video Clip', icon: Film },
              { id: 'record', label: 'Record Voice', icon: Mic },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = sourceMode === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => {
                  setSourceMode(tab.id);
                  setBuildError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Composer Controls */}
        <form
          onSubmit={handleBuildSticker}
          className="lg:col-span-7 bg-[#111114] border border-zinc-800/90 rounded-xl divide-y divide-zinc-800/90"
        >
          {/* Section 1: Visual Layer */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-100">
                  {sourceMode === 'video' ? '1. Video source' : '1. Sticker visual'}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {sourceMode === 'video'
                    ? 'Upload an MP4, WebM, or MOV video to extract both animated WebP and Opus audio.'
                    : 'Use a vector starter badge or upload your own PNG, JPG, GIF, or WebP.'}
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{visualFile ? 'Replace File' : sourceMode === 'video' ? 'Upload Video' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept={sourceMode === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'image/png,image/jpeg,image/webp,image/gif'}
                  className="sr-only"
                  onChange={(e) => handleVisualFileChange(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            {sourceMode === 'video' ? (
              <div className="rounded-lg border border-dashed border-zinc-700 bg-[#18181b] p-5 text-center space-y-2">
                {visualFile ? (
                  <div className="flex items-center justify-between gap-3 text-left">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-zinc-200 text-zinc-950 flex items-center justify-center shrink-0">
                        <Film className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-100 truncate">{visualFile.name}</p>
                        <p className="text-xs text-zinc-400 font-mono tabular-nums">
                          {(visualFile.size / (1024 * 1024)).toFixed(2)} MB · Ready for animated WebP + Opus
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVisualFile(null);
                        setVisualPreviewUrl(VISUAL_PRESETS[0].imageUrl);
                      }}
                      className="text-xs font-medium text-zinc-400 hover:text-zinc-100 whitespace-nowrap"
                    >
                      Clear
                    </button>
                  </div>
                ) : (
                  <>
                    <Film className="w-6 h-6 text-zinc-500 mx-auto" aria-hidden="true" />
                    <p className="text-sm font-medium text-zinc-200">
                      Choose a short video clip (MP4, WebM, MOV)
                    </p>
                    <p className="text-xs text-zinc-400">
                      FFmpeg automatically fits animated WebP under 500 KB and trims audio up to 6 seconds.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {VISUAL_PRESETS.map((preset) => {
                  const selected = !visualFile && presetVisualId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-label={`Select ${preset.label} starter badge`}
                      aria-pressed={selected}
                      onClick={() => handleSelectPresetVisual(preset.id)}
                      className={`group text-left rounded-lg border p-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 ${
                        selected
                          ? 'border-zinc-300 bg-zinc-800/80'
                          : 'border-zinc-800 bg-[#18181b] hover:border-zinc-600'
                      }`}
                    >
                      <div className="aspect-square rounded-md bg-[#09090b] p-2 overflow-hidden flex items-center justify-center">
                        <img
                          src={preset.imageUrl}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <p className="mt-2 text-xs font-semibold text-zinc-100 truncate">
                        {preset.label}
                      </p>
                      <p className="hidden sm:block text-[11px] text-zinc-400 truncate">
                        {preset.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {visualFile && sourceMode !== 'video' && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#18181b] border border-zinc-800 text-xs">
                <span className="font-medium text-zinc-200 truncate">
                  Custom visual: {visualFile.name}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectPresetVisual(presetVisualId)}
                  className="text-zinc-400 hover:text-zinc-100 font-medium whitespace-nowrap"
                >
                  Use Starter Badge
                </button>
              </div>
            )}

            {/* Framing & Background options */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-zinc-400">Framing:</span>
                <div className="inline-flex p-0.5 bg-[#18181b] border border-zinc-800 rounded-md">
                  <button
                    type="button"
                    onClick={() => {
                      setCropMode('contain');
                      setBuiltSticker(null);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      cropMode === 'contain' ? 'bg-zinc-200 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Fit (Pad)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCropMode('cover');
                      setBuiltSticker(null);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      cropMode === 'cover' ? 'bg-zinc-200 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Square Crop
                  </button>
                </div>
              </div>

              {sourceMode !== 'video' && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeWhiteBg}
                    onChange={(e) => {
                      setRemoveWhiteBg(e.target.checked);
                      setBuiltSticker(null);
                    }}
                    className="w-4 h-4 rounded border-zinc-600 bg-zinc-900 accent-zinc-200"
                  />
                  <span>Key out white background</span>
                </label>
              )}
            </div>
          </div>

          {/* Section 2: Audio Track & Trimmer */}
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-100">2. Sound track</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {sourceMode === 'record'
                    ? 'Record up to 6 seconds directly from your microphone.'
                    : 'Choose a built-in synth sound or upload MP3, WAV, M4A, or OGG.'}
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                <Music className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{audioFile ? 'Replace Audio' : 'Upload Audio'}</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="sr-only"
                  onChange={(e) => handleAudioFileChange(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            {sourceMode === 'record' ? (
              <div className="rounded-lg border border-zinc-800 bg-[#18181b] p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleRecording}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                      isRecording
                        ? 'bg-red-500 text-white hover:bg-red-600'
                        : 'bg-zinc-200 text-zinc-950 hover:bg-white'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Stop Recording</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4" aria-hidden="true" />
                        <span>Start Recording</span>
                      </>
                    )}
                  </button>
                  <div>
                    <p className="text-sm font-medium text-zinc-100 font-mono tabular-nums">
                      {isRecording
                        ? `Recording · ${formatSeconds(recordSeconds)} / 6.0s`
                        : audioFile
                        ? `Captured: ${audioFile.name}`
                        : 'Ready to record voice'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      Automatically encoded to mono 48kHz Ogg/Opus for WhatsApp.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              sourceMode !== 'video' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {AUDIO_PRESETS.map((preset) => {
                    const selected = !audioFile && presetAudioId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPresetAudio(preset.id)}
                        className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                          selected
                            ? 'border-zinc-300 bg-zinc-800/80'
                            : 'border-zinc-800 bg-[#18181b] hover:border-zinc-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-100 truncate">
                            {preset.label}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                            {formatSeconds(preset.durationSec)}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
                          {preset.summary}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )
            )}

            {micError && (
              <div role="alert" className="flex items-start gap-2 text-xs text-red-300 bg-red-950/60 border border-red-800/70 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{micError}</span>
              </div>
            )}

            {audioFile && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#18181b] border border-zinc-800 text-xs">
                <span className="font-medium text-zinc-200 truncate">
                  Active audio: {audioFile.name}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectPresetAudio(presetAudioId)}
                  className="text-zinc-400 hover:text-zinc-100 font-medium whitespace-nowrap"
                >
                  Reset to Built-in Sound
                </button>
              </div>
            )}

            <AudioTrimmer
              waveform={waveform}
              sourceDurationSec={sourceDurationSec}
              startSec={trimStartSec}
              durationSec={trimDurationSec}
              isPlaying={isPlaying}
              playProgress={playProgress}
              onChangeStart={handleChangeStart}
              onChangeDuration={handleChangeDuration}
              onTogglePlay={handleTogglePlay}
            />

            <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={normalizeAudio}
                onChange={(e) => {
                  setNormalizeAudio(e.target.checked);
                  setBuiltSticker(null);
                }}
                className="w-4 h-4 rounded border-zinc-600 bg-zinc-900 accent-zinc-200"
              />
              <span>Normalize loudness (-16 LUFS) for clear mobile playback</span>
            </label>
          </div>

          {/* Section 3: WhatsApp Pack EXIF Metadata & Build */}
          <div className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-zinc-100">3. Sticker pack details</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="sticker-pack-name" className="block text-xs font-medium text-zinc-300">
                  Pack name
                </label>
                <input
                  id="sticker-pack-name"
                  type="text"
                  value={packName}
                  onChange={(e) => setPackName(e.target.value)}
                  maxLength={48}
                  placeholder="VOXDROP Pack"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181b] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-400/20"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="sticker-author" className="block text-xs font-medium text-zinc-300">
                  Author / Publisher
                </label>
                <input
                  id="sticker-author"
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  maxLength={48}
                  placeholder="Chamalsha Liyanage"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181b] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-400/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-300">Sticker emoji tag</span>
                <div className="flex items-center gap-1.5">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setEmoji(em)}
                      aria-label={`Select emoji ${em}`}
                      aria-pressed={emoji === em}
                      className={`w-8 h-8 rounded-md text-base flex items-center justify-center border transition-colors ${
                        emoji === em
                          ? 'border-zinc-300 bg-zinc-800'
                          : 'border-zinc-800 bg-[#18181b] hover:border-zinc-600'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 min-w-[160px] space-y-1.5">
                <label htmlFor="sticker-title" className="block text-xs font-medium text-zinc-300">
                  Label (for your library)
                </label>
                <input
                  id="sticker-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={48}
                  className="w-full px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#18181b] text-sm text-zinc-100 focus:outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-400/20"
                />
              </div>
            </div>

            {buildError && (
              <div
                role="alert"
                className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-950/60 border border-red-800/70 text-xs text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{buildError}</span>
              </div>
            )}

            <div className="pt-1 flex items-center justify-between gap-4">
              <span className="text-xs text-zinc-400">
                Encodes 512×512 WebP (EXIF) + 48kHz Ogg/Opus
              </span>
              <button
                type="submit"
                disabled={isBuilding}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-semibold hover:bg-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
              >
                {isBuilding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Encoding Sticker...</span>
                  </>
                ) : (
                  <>
                    <Layers className="w-4 h-4" aria-hidden="true" />
                    <span>Build Audio Sticker</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Right Column: Live WhatsApp Preview & Direct Send */}
        <div className="lg:col-span-5 lg:sticky lg:top-6">
          <WhatsAppPreview
            previewImageUrl={visualPreviewUrl}
            previewIsVideo={Boolean(visualFile && visualFile.type.startsWith('video/'))}
            builtSticker={builtSticker}
            packName={packName}
            author={author}
            emoji={emoji}
            durationSec={trimDurationSec}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            waState={waState}
            onOpenLinkDevice={onOpenLinkDevice}
            onSendSticker={onSendSticker}
          />
        </div>
      </div>
    </div>
  );
}
