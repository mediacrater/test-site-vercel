'use client';

// components/scan-workspace.tsx

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Upload,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  captureFramesAt,
  extractFrames,
  extractAudio,
  type ExtractedFrame,
  type ScanType,
} from '@/lib/mediacrater/dissector';
import {
  stripImageMetadata,
  stripVideoMetadata,
} from '@/lib/mediacrater/metadataStrip';
import {
  calculateConfidenceScore,
  isAudioViolation,
  type Violation,
} from '@/lib/mediacrater/scoreCalculator';
import {
  scanVideo,
  scanImage,
  cancelQueuedScan,
  reportQueueTiming,
  waitForQueueTurn,
  uploadVideo,
  deleteUploadedVideo,
  MAX_VIDEO_UPLOAD_BYTES,
  StorageUnavailableError,
  type MetadataReport,
  type VideoScanInput,
} from '@/lib/mediacrater/scanApi';
import {
  resolveCreativeUrl,
  scanImageUrl,
  scanVideoUrl,
} from '@/lib/mediacrater/scanApiUrl';
import {
  beginBackgroundScan,
  clearBackgroundScanState,
  completeBackgroundScan,
  failBackgroundScan,
  updateBackgroundBatchItem,
  updateBackgroundScanProgress,
  useBackgroundScanState,
  type BackgroundBatchItem,
} from '@/lib/mediacrater/backgroundScanStore';
import { supabase } from '@/lib/mediacrater/supabaseClient';
import { uploadScanThumbnail } from '@/lib/mediacrater/thumbnails';

import { ViolationFrames } from '@/components/violation-frames';
import {
  collectEvidenceFrames,
  pickEvidenceFrames,
  type EvidenceFrames,
} from '@/lib/mediacrater/evidenceFrames';
import { loadEvidence, saveEvidence } from '@/lib/mediacrater/evidenceStore';
import { VideoTimeline, violationDomId } from '@/components/video-timeline';
import { markAccountLocked, useAccountLocked } from '@/lib/mediacrater/useAccountLocked';
import { markTrialEnded, useTrialState } from '@/lib/mediacrater/useTrialState';

const PLATFORMS = [
  { value: 'youtube', label: 'YouTube', icon: '/images/platform-icons/youtube.png' },
  { value: 'meta', label: 'Meta (FB/IG)', icon: '/images/platform-icons/meta.png' },
  { value: 'tiktok', label: 'TikTok', icon: '/images/platform-icons/tiktok.png' },
  { value: 'pinterest', label: 'Pinterest', icon: '/images/platform-icons/pinterest.png' },
  { value: 'x', label: 'X (Twitter)', icon: '/images/platform-icons/x.png' },
] as const;

const VALID_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'image/png', 'image/jpeg', 'image/gif'];
const MAX_FILE_BYTES = 1100 * 1024 * 1024;
// Images are sent as base64 inside the scan request, so they must stay well
// under Cloudflare's 100 MB request limit. Matches MAX_IMAGE_MB on the VPS.
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 121;
const MAX_BATCH_FILES = 5;
const BATCH_COOLDOWN_SECONDS = 5;
// Auto-analyze (platform step): seconds between picking the last platform and
// the scan starting, so a wrong click can be undone. The switch is remembered
// per browser under this key.
const AUTO_ANALYZE_DELAY_SECONDS = 3;
const AUTO_ANALYZE_STORAGE_KEY = 'mc-auto-analyze';
// Results carousel: time each violation stays on screen before the next one.
const AUTOPLAY_MS = 1000;

export interface WorkspaceProfile {
  plan: string;
  scans_remaining: number;
  scans_per_month?: number;
  deep_scan_enabled?: boolean;
  audio_analysis?: boolean;
  scan_history?: boolean;
  last_notified_at?: string | null;
  account_status?: string;
}

type CreativeKind =
  | 'video'
  | 'image'
  | 'video_url'
  | 'image_url';

interface CreativeBase {
  id: string;
  displayName: string;
  previewUrl: string;
  platforms: string[];
}

interface ImageCreative
  extends CreativeBase {
  kind: 'image';
  file: File;
}

interface VideoCreative
  extends CreativeBase {
  kind: 'video';
  file: File;
  scanType: ScanType;
  analyzeAudio: boolean;
}

interface ImageUrlCreative
  extends CreativeBase {
  kind: 'image_url';
  sourceUrl: string;
}

interface VideoUrlCreative
  extends CreativeBase {
  kind: 'video_url';
  sourceUrl: string;
  scanType: ScanType;
  analyzeAudio: boolean;
}

type BatchCreative =
  | ImageCreative
  | VideoCreative
  | ImageUrlCreative
  | VideoUrlCreative;

export interface CompletedScanFeedbackItem {
  creativeId: string;
  fileName: string;
  batchPosition: number | null;
  scanIds: string[];
}

export interface CompletedScanFeedbackTarget {
  isBatch: boolean;
  items: CompletedScanFeedbackItem[];
}

interface PlatformResult {
  creativeId: string;
  fileName: string;
  fileKind: CreativeKind;
  batchPosition: number | null;
  scanId: string;
  platform: string;
  riskLevel: string;
  riskClass: string;
  processedViolations: Violation[];
  // CONTENT FILTER: note from the VPS when a deep scan fell back to a
  // standard analysis (result.scanNote), shown above the result.
  scanNote?: string;
  // AUDIO BOX: whether audio analysis was requested for this scan, and the
  // VPS's note when the audio couldn't be used (result.audioNote).
  audioRequested?: boolean;
  audioNote?: string;
}

interface Banner {
  tone: 'error' | 'warning';
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

function isVideoCreative(
  creative: BatchCreative
): creative is
  | VideoCreative
  | VideoUrlCreative {
  return (
    creative.kind === 'video' ||
    creative.kind === 'video_url'
  );
}

function isImageCreative(
  creative: BatchCreative
): creative is
  | ImageCreative
  | ImageUrlCreative {
  return (
    creative.kind === 'image' ||
    creative.kind === 'image_url'
  );
}

// What the results-page video player plays. Uploads play from the local
// file's preview URL. URL scans play straight from the source (browsers can
// play cross-origin video without CORS; CORS only matters for reading
// pixels). The server only accepts https URLs, so anything else is refused
// here too.
function playbackSrcFor(creative: BatchCreative | null): string | null {
  if (!creative) return null;

  if (creative.kind === 'video') {
    return creative.previewUrl || null;
  }

  if (creative.kind === 'video_url') {
    try {
      const parsed = new URL(creative.sourceUrl);
      return parsed.protocol === 'https:' ? parsed.href : null;
    } catch {
      return null;
    }
  }

  return null;
}

function orderCreativesForExecution(
  creatives: BatchCreative[]
) {
  return [
    ...creatives.filter(
      isImageCreative
    ),
    ...creatives.filter(
      isVideoCreative
    ),
  ];
}

function buildFeedbackTarget(
  results: PlatformResult[],
  isBatch: boolean
): CompletedScanFeedbackTarget | null {
  const grouped =
    new Map<
      string,
      CompletedScanFeedbackItem
    >();

  for (const result of results) {
    const existing =
      grouped.get(
        result.creativeId
      );

    if (existing) {
      existing.scanIds.push(
        result.scanId
      );

      continue;
    }

    grouped.set(
      result.creativeId,
      {
        creativeId:
          result.creativeId,
        fileName:
          result.fileName,
        batchPosition:
          result.batchPosition,
        scanIds: [
          result.scanId,
        ],
      }
    );
  }

  const items =
    Array.from(
      grouped.values()
    );

  if (items.length === 0) {
    return null;
  }

  return {
    isBatch,
    items,
  };
}

function waitWithAbort(
  ms: number,
  signal: AbortSignal
): Promise<void> {
  return new Promise(
    (resolve, reject) => {
      if (signal.aborted) {
        reject(
          new DOMException(
            'Aborted',
            'AbortError'
          )
        );

        return;
      }

      const onAbort = () => {
        clearTimeout(timeout);

        reject(
          new DOMException(
            'Aborted',
            'AbortError'
          )
        );
      };

      const timeout =
        window.setTimeout(
          () => {
            signal.removeEventListener(
              'abort',
              onAbort
            );

            resolve();
          },
          ms
        );

      signal.addEventListener(
        'abort',
        onAbort,
        { once: true }
      );
    }
  );
}

function shouldStopBatch(
  error: unknown
) {
  const message =
    error instanceof Error
      ? error.message
      : String(error || '');

  return (
    message.includes(
      'Not authenticated'
    ) ||
    message.includes(
      'Unauthorized'
    ) ||
    message.includes(
      'ACCOUNT_FLAGGED'
    ) ||
    message.includes(
      'locked pending resolution'
    ) ||
    message.includes(
      'Insufficient tokens'
    ) ||
    message.includes(
      'Scan limit reached'
    ) ||
    message.toLowerCase().includes(
      'free trial'
    ) ||
    message.includes(
      'Rate limit exceeded'
    ) ||
    message.includes(
      'already have a scan in progress'
    ) ||
    message.includes(
      'Batch scanning is available on paid plans only'
    ) ||
    message.includes(
      'Invalid batch metadata'
    ) ||
    message.includes(
      'Unable to validate scan batch'
    )
  );
}

export function ScanWorkspace({
  profile,
  onScanComplete,
  onResultsChange,
}: {
  profile: WorkspaceProfile | null;
  onScanComplete: () => Promise<void> | void;
  onResultsChange?: (
    target:
      | CompletedScanFeedbackTarget
      | null
  ) => void;
}) {
  const [
    creatives,
    setCreatives,
  ] =
    useState<BatchCreative[]>([]);

  const [
    urlInput,
    setUrlInput,
  ] =
    useState('');

  const [
    resolvingUrl,
    setResolvingUrl,
  ] =
    useState(false);

  const [
    platformCreativeId,
    setPlatformCreativeId,
  ] =
    useState<string | null>(null);

  const [
    videoCreativeId,
    setVideoCreativeId,
  ] =
    useState<string | null>(null);

  const [
    selectedResultCreativeId,
    setSelectedResultCreativeId,
  ] =
    useState<string | null>(null);

  const [isDragOver, setIsDragOver] =
    useState(false);

  const [canCancel, setCanCancel] =
    useState(true);
  
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progressText, setProgressText] = useState('Initializing...');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [results, setResults] = useState<PlatformResult[] | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [sharedQuotaBlocked, setSharedQuotaBlocked] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const currentJobIdRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // scanId -> { timestamp -> frame data URL }. Kept in a ref, not in
  // PlatformResult, so frames never go through the background scan store.
  const evidenceRef = useRef<Map<string, EvidenceFrames>>(new Map());
    // Which violation card to flash after a timeline bubble is clicked
  // ("scanId:violationIndex").
  const [highlightedViolation, setHighlightedViolation] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const previewUrlsRef =
  useRef<Set<string>>(
    new Set()
  );
  
  const mountedRef = useRef(true);

  const ownsActiveScanRef = useRef(false);

  const backgroundOperationIdRef = useRef<string | null>(null);

  const backgroundScan = useBackgroundScanState();
  
  const canDeepScan =
    Boolean(
      profile?.deep_scan_enabled
    );

  const canAnalyzeAudio =
    Boolean(
      profile?.audio_analysis
    );

  const canBatchScan =
    Boolean(profile) &&
    profile?.plan !== 'free';

  const scansRemaining =
    profile?.scans_remaining ?? 0;

  const accountBlocked = useAccountLocked();
  const trial = useTrialState(scansRemaining);
  
  const videoCreatives =
    creatives.filter(
      (
        creative
      ): creative is
        | VideoCreative
        | VideoUrlCreative =>
        isVideoCreative(creative)
    );

  const platformCreative =
    creatives.find(
      (creative) =>
        creative.id ===
        platformCreativeId
    ) ??
    creatives[0] ??
    null;

  const selectedVideoCreative =
    videoCreatives.find(
      (creative) =>
        creative.id ===
        videoCreativeId
    ) ??
    videoCreatives[0] ??
    null;

  const selectedVideoIsUrl =
  selectedVideoCreative?.kind === 'video_url';
  
  const executionPreview =
    orderCreativesForExecution(
      creatives
    );

  const allCreativesConfigured =
    creatives.length > 0 &&
    creatives.every(
      (creative) =>
        Boolean(creative.platforms[0])
    );

  const totalCost =
    creatives.reduce(
      (
        total,
        creative
      ) => {
        if (!creative.platforms[0]) {
          return total;
        }

        const creativeCost =
          isVideoCreative(creative) &&
          creative.scanType === 'deep'
            ? 2
            : 1;

        return total + creativeCost;
      },
      0
    );

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);
  
  useEffect(() => {
    return () => {
      for (
        const url of
        previewUrlsRef.current
      ) {
        URL.revokeObjectURL(
          url
        );
      }

      previewUrlsRef.current.clear();

      if (timerRef.current) {
        clearInterval(
          timerRef.current
        );
      }
    };
  }, []);

  useEffect(() => {
    if (canAnalyzeAudio) {
      return;
    }

    setCreatives(
      (previous) =>
        previous.map(
          (creative) =>
            isVideoCreative(creative)
              ? {
                  ...creative,
                  analyzeAudio:
                    false,
                }
              : creative
        )
    );
  }, [canAnalyzeAudio]);

  useEffect(() => {
  /*
   * The instance that originally started
   * the scan already owns its live local
   * state.
   *
   * This branch is for a fresh Dashboard
   * instance after navigating away and
   * returning.
   */
    if (
      ownsActiveScanRef.current
    ) {
      return;
    }

    if (
      backgroundScan.status ===
        'preparing' ||
      backgroundScan.status ===
        'running'
    ) {
      setResults(null);
      setBanner(null);
      setIsAnalyzing(true);
      setCanCancel(false);

      setProgressText(
        backgroundScan.message ||
          'Scan in progress...'
      );

      onResultsChange?.(
        null
      );

      if (
        backgroundScan.startedAt
      ) {
        const startedAt =
          Date.parse(
            backgroundScan.startedAt
          );

        if (
          Number.isFinite(
            startedAt
          )
        ) {
          startElapsedTimer(
            startedAt
          );
        }
      }

      return;
    }

    if (
      backgroundScan.status ===
        'completed' &&
      backgroundScan.results
    ) {
      stopElapsedTimer();

      setIsAnalyzing(false);
      setCanCancel(false);

      const restoredResults =
        backgroundScan.results as PlatformResult[];
            evidenceRef.current = loadEvidence();

      setResults(
        restoredResults
      );

      setSelectedResultCreativeId(
        backgroundScan.batchItems[0]
          ?.creativeId ??
          restoredResults[0]
            ?.creativeId ??
          null
      );

      onResultsChange?.(
        buildFeedbackTarget(
          restoredResults,
          backgroundScan.batchItems
            .length > 1
        )
      );

      return;
    }

    if (
      backgroundScan.status ===
      'error'
    ) {
      stopElapsedTimer();

      setIsAnalyzing(false);
      setCanCancel(false);
      setResults(null);

      setBanner((current) =>
        current ?? {
          tone: 'error',
          title: backgroundScan.error?.title || 'Analysis failed',
           message:
            backgroundScan.error?.message ||
             'Something went wrong. Please try again.',
         }
      );

      onResultsChange?.(
        null
      );
    }
  }, [
    backgroundScan.updatedAt,
  ]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const scanUrl = params.get('scan_url');
    if (scanUrl) {
      setUrlInput(scanUrl);
      handleUrlSubmit(scanUrl);
    // clean the URL so a refresh doesn't re-trigger it
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);
  
  function startElapsedTimer(
    startTime = Date.now()
  ) {
    if (timerRef.current) {
      clearInterval(
        timerRef.current
      );
    }

    setElapsedSeconds(
      Math.max(
        0,
        Math.floor(
          (Date.now() -
            startTime) /
            1000
        )
      )
    );
  
    timerRef.current =
      setInterval(() => {
        setElapsedSeconds(
          Math.max(
            0,
            Math.floor(
              (Date.now() -
                startTime) /
                1000
            )
          )
        );
      }, 1000);
  }

  function publishScanProgress(
    message: string,
    status:
      | 'preparing'
      | 'running' = 'running'
    ) {
      const operationId =
        backgroundOperationIdRef.current;

      if (operationId) {
        updateBackgroundScanProgress(
          operationId,
          message,
          status
        );
      }

    if (mountedRef.current) {
      setProgressText(
        message
      );
    }
  }

  
  
  function stopElapsedTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  async function fileToBase64(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  async function createVideoUrlThumbnail(
    videoUrl: string
  ): Promise<string | null> {
    return new Promise(
      (resolve) => {
        const video =
          document.createElement(
            'video'
          );

        const canvas =
          document.createElement(
            'canvas'
          );

        const timeout =
          window.setTimeout(
            () => {
              cleanup();
              resolve(null);
            },
            8000
          );

        const cleanup = () => {
          window.clearTimeout(
            timeout
          );

          video.removeAttribute(
            'src'
          );

          video.load();
        };

        video.crossOrigin =
          'anonymous';
        video.muted = true;
        video.playsInline = true;
        video.preload =
          'metadata';

        video.addEventListener(
          'loadedmetadata',
          () => {
            if (
              Number.isFinite(
                video.duration
              ) &&
              video.duration > 0
            ) {
              video.currentTime =
                Math.min(
                  0.1,
                  video.duration / 2
                );
            }
          },
          {
            once: true,
          }
        );

        video.addEventListener(
          'seeked',
          () => {
            try {
              const ctx =
                canvas.getContext(
                  '2d'
                );

              if (
                !ctx ||
                !video.videoWidth ||
                !video.videoHeight
              ) {
                cleanup();
                resolve(null);
                return;
              }

              const maxLongEdge =
                180;

              const scale =
                Math.min(
                  1,
                  maxLongEdge /
                    Math.max(
                      video.videoWidth,
                      video.videoHeight
                    )
                );

              canvas.width =
                Math.max(
                  1,
                  Math.round(
                    video.videoWidth *
                      scale
                  )
                );

              canvas.height =
                Math.max(
                  1,
                  Math.round(
                    video.videoHeight *
                      scale
                  )
                );

              ctx.drawImage(
                video,
                0,
                0,
                canvas.width,
                canvas.height
              );

              const dataUrl =
                canvas.toDataURL(
                  'image/jpeg',
                  0.55
                );

              cleanup();
              resolve(dataUrl);
            } catch {
              cleanup();
              resolve(null);
            }
          },
          {
            once: true,
          }
        );

        video.addEventListener(
          'error',
          () => {
            cleanup();
            resolve(null);
          },
          {
            once: true,
          }
        );

        video.src = videoUrl;
      }
    );
  }

  async function prepareCreative(
    file: File
  ): Promise<BatchCreative> {
    if (
      !VALID_TYPES.includes(
        file.type
      )
    ) {
      throw new Error(
        'INVALID_FILE_TYPE'
      );
    }

    if (
      file.size >
      MAX_FILE_BYTES
    ) {
      throw new Error(
        'FILE_TOO_LARGE'
      );
    }

    const kind:
      CreativeKind =
        file.type.startsWith(
          'video/'
        )
          ? 'video'
          : 'image';

    if (
      kind === 'image' &&
      file.size > MAX_IMAGE_BYTES
    ) {
      throw new Error(
        'IMAGE_TOO_LARGE'
      );
    }

    const objectUrl =
      URL.createObjectURL(
        file
      );

    try {
      if (kind === 'video') {
        await new Promise<void>(
          (
            resolve,
            reject
          ) => {
            const probe =
              document.createElement(
                'video'
              );

            const timeout =
              window.setTimeout(
                () =>
                  reject(
                    new Error(
                      'CORRUPT_FILE'
                    )
                  ),
                10000
              );

            probe.addEventListener(
              'loadedmetadata',
              () => {
                clearTimeout(
                  timeout
                );

                if (
                  !isFinite(
                    probe.duration
                  ) ||
                  probe.duration <= 0 ||
                  probe.videoWidth ===
                    0 ||
                  probe.videoHeight ===
                    0
                ) {
                  reject(
                    new Error(
                      'CORRUPT_FILE'
                    )
                  );

                  return;
                }

                if (
                  probe.duration >
                  MAX_VIDEO_SECONDS
                ) {
                  reject(
                    new Error(
                      'VIDEO_TOO_LONG'
                    )
                  );

                  return;
                }

                resolve();
              },
              { once: true }
            );

            probe.addEventListener(
              'error',
              () => {
                clearTimeout(
                  timeout
                );

                reject(
                  new Error(
                    'CORRUPT_FILE'
                  )
                );
              },
              { once: true }
            );

            probe.src =
              objectUrl;
          }
        );
      } else {
        await new Promise<void>(
          (
            resolve,
            reject
          ) => {
            const image =
              new Image();

            const timeout =
              window.setTimeout(
                () =>
                  reject(
                    new Error(
                      'CORRUPT_FILE'
                    )
                  ),
                5000
              );

            image.onload = () => {
              clearTimeout(
                timeout
              );

              if (
                image.naturalWidth ===
                  0 ||
                image.naturalHeight ===
                  0
              ) {
                reject(
                  new Error(
                    'CORRUPT_FILE'
                  )
                );

                return;
              }

              resolve();
            };

            image.onerror =
              () => {
                clearTimeout(
                  timeout
                );

                reject(
                  new Error(
                    'CORRUPT_FILE'
                  )
                );
              };

            image.src =
              objectUrl;
          }
        );
      }

      previewUrlsRef.current.add(
        objectUrl
      );

      const base = {
        id:
          crypto.randomUUID(),
        displayName:
          file.name,
        file,
        previewUrl:
          objectUrl,
        platforms: [],
      };

      return kind === 'video'
        ? {
            ...base,
            kind: 'video',
            scanType:
              'regular',
            analyzeAudio:
              false,
          }
        : {
            ...base,
            kind: 'image',
          };
    } catch (error) {
      URL.revokeObjectURL(
        objectUrl
      );

      throw error;
    }
  }

  async function handleUrlSubmit(
    providedUrl?: string
  ) {
    const sourceUrl =
      (providedUrl ?? urlInput).trim();

    if (!sourceUrl) {
      return;
    }

    clearBackgroundScanState();
    setBanner(null);
    setResults(null);
    setSelectedResultCreativeId(
      null
    );
    onResultsChange?.(null);

    if (
      !canBatchScan &&
      creatives.length > 0
    ) {
      setBanner({
        tone: 'warning',
        title:
          'Paid plan required',
        message:
          'Batch scanning is available on paid plans. Free accounts can scan one creative at a time.',
        actionLabel:
          'Upgrade plan',
        onAction: () =>
          window.location.assign(
            '/buy-scans'
          ),
      });

      return;
    }

    const maxFiles =
      canBatchScan
        ? MAX_BATCH_FILES
        : 1;

    if (
      creatives.length + 1 >
      maxFiles
    ) {
      setBanner({
        tone: 'warning',
        title:
          'Batch limit reached',
        message:
          `You can add up to ${maxFiles} creative${maxFiles === 1 ? '' : 's'} at a time.`,
      });

      return;
    }

    setResolvingUrl(true);

    try {
      const resolved =
        await resolveCreativeUrl(
          sourceUrl
        );

      const displayName =
        resolved.fileName ||
        new URL(
          resolved.url
        ).hostname;

      const previewUrl =
        resolved.kind === 'video'
          ? await createVideoUrlThumbnail(
              resolved.url
            )
          : resolved.url;

      const creative:
        BatchCreative =
        resolved.kind === 'video'
          ? {
              id:
                crypto.randomUUID(),
              kind: 'video_url',
              sourceUrl:
                resolved.url,
              displayName,
              previewUrl:
                previewUrl || '',
              platforms: [],
              scanType:
                'regular',
              analyzeAudio:
                false,
            }
          : {
              id:
                crypto.randomUUID(),
              kind: 'image_url',
              sourceUrl:
                resolved.url,
              displayName,
              previewUrl:
                resolved.url,
              platforms: [],
            };

      setCreatives(
        (previous) => [
          ...previous,
          creative,
        ]
      );

      setPlatformCreativeId(
        (previous) =>
          previous ??
          creative.id
      );

      if (
        isVideoCreative(
          creative
        )
      ) {
        setVideoCreativeId(
          (previous) =>
            previous ??
            creative.id
        );
      }

      setUrlInput('');
    } catch (error: any) {
      setBanner({
        tone: 'error',
        title:
          'URL not supported',
        message:
          error?.message ||
          'This URL could not be resolved. Please use a direct image or video URL from a supported source.',
      });
    } finally {
      setResolvingUrl(false);
    }
  }

  async function handleFiles(
    files: File[]
  ) {
    clearBackgroundScanState();
    setBanner(null);
    setResults(null);
    setSelectedResultCreativeId(
      null
    );
    onResultsChange?.(null);

    if (files.length === 0) {
      return;
    }

    const maxFiles =
      canBatchScan
        ? MAX_BATCH_FILES
        : 1;

    if (
      !canBatchScan &&
      (
        files.length > 1 ||
        creatives.length > 0
      )
    ) {
      setBanner({
        tone: 'warning',
        title:
          'Paid plan required',
        message:
          'Batch scanning is available on paid plans. Free accounts can scan one creative at a time.',
        actionLabel:
          'Upgrade plan',
        onAction: () =>
          window.location.assign(
            '/buy-scans'
          ),
      });

      return;
    }

    if (
      creatives.length +
        files.length >
      maxFiles
    ) {
      setBanner({
        tone: 'warning',
        title:
          'Batch limit reached',
        message:
          `You can upload up to ${maxFiles} creative${maxFiles === 1 ? '' : 's'} at a time.`,
      });

      return;
    }

    const prepared:
      BatchCreative[] = [];

    try {
      for (
        const file of files
      ) {
        prepared.push(
          await prepareCreative(
            file
          )
        );
      }
    } catch (error: any) {
      for (
        const creative of
        prepared
      ) {
        if (
          creative.previewUrl
            .startsWith('blob:')
        ) {
          URL.revokeObjectURL(
            creative.previewUrl
          );

          previewUrlsRef.current.delete(
            creative.previewUrl
          );
        }
      }

      if (
        error?.message ===
        'VIDEO_TOO_LONG'
      ) {
        setBanner({
          tone: 'error',
          title:
            'Video too long',
          message:
            'Most platforms recommend 15-60 seconds for optimal engagement. Maximum allowed length is 2 minutes.',
        });
      } else if (
        error?.message ===
        'FILE_TOO_LARGE'
      ) {
        setBanner({
          tone: 'error',
          title:
            'File too large',
          message:
            'Ads are typically under 1 GB. Please compress your video first.',
        });
      } else if (
        error?.message ===
        'IMAGE_TOO_LARGE'
      ) {
        setBanner({
          tone: 'error',
          title:
            'Image too large',
          message:
            'Images must be 20 MB or smaller. Please compress the image and try again.',
        });
      } else if (
        error?.message ===
        'INVALID_FILE_TYPE'
      ) {
        setBanner({
          tone: 'error',
          title:
            'Invalid file type',
          message:
            'Please upload a valid video (MP4, MOV, WebM) or image (PNG, JPG, GIF) file.',
        });
      } else {
        setBanner({
          tone: 'error',
          title:
            'Corrupt file',
          message:
            "Your content seems to be corrupt or we don't support this file type. Please upload another file or convert this file into a supported format.",
        });
      }

      return;
    }

    setCreatives(
      (previous) => [
        ...previous,
        ...prepared,
      ]
    );

    setPlatformCreativeId(
      (previous) =>
        previous ??
        prepared[0]?.id ??
        null
    );

    const firstNewVideo =
      prepared.find(
        (
          creative
        ): creative is VideoCreative =>
          isVideoCreative(creative)
      );

    if (firstNewVideo) {
      setVideoCreativeId(
        (previous) =>
          previous ??
          firstNewVideo.id
      );
    }

    if (
      fileInputRef.current
    ) {
      fileInputRef.current.value =
        '';
    }
  }

  function removeCreative(
    creativeId: string
  ) {
    const creative =
      creatives.find(
        (item) =>
          item.id ===
          creativeId
      );

    if (
      creative?.previewUrl
        .startsWith('blob:')
    ) {
      URL.revokeObjectURL(
        creative.previewUrl
      );

      previewUrlsRef.current.delete(
        creative.previewUrl
      );
    }

    const next =
      creatives.filter(
        (item) =>
          item.id !==
          creativeId
      );

    setCreatives(next);

    setPlatformCreativeId(
      (previous) =>
        previous ===
        creativeId
          ? next[0]?.id ??
            null
          : previous
    );

    const nextVideos =
      next.filter(
        (
          item
        ): item is
          | VideoCreative
          | VideoUrlCreative =>
          isVideoCreative(item)
      );

    setVideoCreativeId(
      (previous) =>
        previous ===
        creativeId
          ? nextVideos[0]
              ?.id ??
            null
          : previous
    );

    clearBackgroundScanState();
    setResults(null);
    setSelectedResultCreativeId(
      null
    );
    onResultsChange?.(null);

    if (
      fileInputRef.current
    ) {
      fileInputRef.current.value =
        '';
    }
  }

  function togglePlatform(
    creativeId: string,
    value: string
  ) {
    setCreatives(
      (previous) =>
        previous.map(
          (creative) =>
            creative.id === creativeId
              ? {
                  ...creative,
                  platforms: [value],
                }
              : creative
        )
    );
  }

  function applyPlatformsToAll() {
    const selectedPlatform =
      platformCreative?.platforms[0];

    if (!selectedPlatform) {
      return;
    }

    setCreatives(
      (previous) =>
        previous.map(
          (creative) => ({
            ...creative,
            platforms: [
              selectedPlatform,
            ],
          })
        )
    );
  }

  function updateSelectedVideo(
    patch: Partial<
      Pick<
        VideoCreative,
        'scanType' |
        'analyzeAudio'
      >
    >
  ) {
    if (
      !selectedVideoCreative
    ) {
      return;
    }

    setCreatives(
      (previous) =>
        previous.map(
          (creative) =>
            creative.id ===
              selectedVideoCreative.id &&
            isVideoCreative(creative)
              ? {
                  ...creative,
                  ...patch,
                }
              : creative
        )
    );
  }

  function applyVideoSettingsToAll() {
    if (
      !selectedVideoCreative
    ) {
      return;
    }

    setCreatives(
      (previous) =>
        previous.map(
          (creative) =>
            isVideoCreative(creative)
              ? {
                  ...creative,
                  scanType:
                    selectedVideoCreative.scanType,
                  analyzeAudio:
                    selectedVideoCreative.analyzeAudio,
                }
              : creative
        )
    );
  }

  function resetForNewScan() {
    for (
      const creative of
      creatives
    ) {
      if (
        creative.previewUrl
          .startsWith('blob:')
      ) {
        URL.revokeObjectURL(
          creative.previewUrl
        );

        previewUrlsRef.current.delete(
          creative.previewUrl
        );
      }
    }

    setCreatives([]);
    evidenceRef.current.clear();
    setPlatformCreativeId(
      null
    );
    setVideoCreativeId(
      null
    );
    setSelectedResultCreativeId(
      null
    );
    setResults(null);
    setBanner(null);

    clearBackgroundScanState();
    onResultsChange?.(null);

    if (
      fileInputRef.current
    ) {
      fileInputRef.current.value =
        '';
    }
  }
  function handleCancelAnalysis() {
    if (!canCancel) {
      return;
    }

    abortControllerRef.current
      ?.abort();

    if (
      currentJobIdRef.current
    ) {
      cancelQueuedScan(
        currentJobIdRef.current
      ).catch((err) =>
        console.warn(
          'Failed to cancel queued scan:',
          err
        )
      );

      currentJobIdRef.current =
        null;
    }

    clearBackgroundScanState();

    ownsActiveScanRef.current =
      false;

    backgroundOperationIdRef.current =
      null;
  }

  async function runBatchCooldown(
    signal: AbortSignal,
    messagePrefix: string
  ) {
    if (mountedRef.current) {
      setCanCancel(true);
    }

    for (
      let remaining =
        BATCH_COOLDOWN_SECONDS;
      remaining >= 1;
      remaining--
    ) {
      publishScanProgress(
        `${messagePrefix} ${remaining} second${remaining === 1 ? '' : 's'}...`,
        'running'
      );

      await waitWithAbort(
        1000,
        signal
      );
    }
  }
  
  async function performAnalysis(
    signal: AbortSignal,
    userId: string,
    executionCreatives:
      BatchCreative[]
  ) {
    evidenceRef.current.clear();
    const isBatch =
      executionCreatives.length >
      1;

    let batchId:
      string | null = null;

    if (isBatch) {
      batchId =
        crypto.randomUUID();

      const {
        error: batchError,
      } =
        await supabase
          .from(
            'scan_batches'
          )
          .insert({
            id: batchId,
            user_id: userId,
            total_creatives:
              executionCreatives.length,
          });

      if (batchError) {
        console.error(
          '[CLIENT BATCH] Could not create batch:',
          batchError
        );

        throw new Error(
          'Unable to create scan batch.'
        );
      }
    }

    const allResults:
      PlatformResult[] = [];

    const completedScanIds:
      string[] = [];

    for (
      let creativeIndex = 0;
      creativeIndex <
      executionCreatives.length;
      creativeIndex++
    ) {
      const creative =
        executionCreatives[
          creativeIndex
        ];

      const batchPosition =
        isBatch
          ? creativeIndex + 1
          : null;

      const operationId =
        backgroundOperationIdRef.current;

      if (
        isBatch &&
        operationId
      ) {
        updateBackgroundBatchItem(
          operationId,
          creative.id,
          {
            status:
              'processing',
            error: null,
          }
        );
      }

      const label =
        isBatch
          ? `Creative ${creativeIndex + 1} of ${executionCreatives.length}`
          : 'Your creative';

      publishScanProgress(
        `${label}: preparing ${creative.kind}...`,
        'preparing'
      );

      const creativeStartTime =
        Date.now();

      let frames:
        ExtractedFrame[] = [];

      let framesExtractedTime:
        number | null = null;

      let audio:
        {
          data: string;
          mimeType: string;
        } |
        null = null;

      // VIDEO UPLOAD: set when the video was uploaded for an upload-based
      // scan; uploadConsumed once the VPS has finished with it (the VPS
      // deletes it then). Anything else gets cleaned up in the finally below.
      let uploadId:
        string | null = null;

      let uploadConsumed = false;

      // Image (or frame) used for the Scan History thumbnail.
      let thumbnailSource:
        string | null = null;

      // METADATA: what the browser removed before sending (images, and
      // uploaded videos). The VPS checks the file itself and logs the result.
      let metadataReport:
        MetadataReport | undefined;

      const audioRequested =
        creative.kind === 'video' &&
        creative.analyzeAudio &&
        canAnalyzeAudio;

      try {
        if (
          creative.kind ===
          'video'
        ) {
          if (
            creative.analyzeAudio &&
            canAnalyzeAudio
          ) {
            publishScanProgress(
              `${label}: preparing audio track...`,
              'preparing'
            );

            audio =
              await extractAudio(
                creative.file,
                signal
              );
          }

          const uploadable =
            creative.file.size <=
              MAX_VIDEO_UPLOAD_BYTES &&
            (creative.file.type === 'video/mp4' ||
              creative.file.type === 'video/quicktime');

          if (uploadable) {
            // METADATA: blank GPS, device, dates, XMP and data tracks in the
            // file before it leaves the browser (lossless, frames untouched).
            publishScanProgress(
              `${label}: removing metadata...`,
              'preparing'
            );

            const stripped =
              await stripVideoMetadata(
                creative.file
              );

            if (stripped.fallback === null) {
              // VIDEO UPLOAD: straight to Cloudflare R2; the AI watches the
              // video instead of browser-extracted frames.
              let lastPublishedPercent = -1;

              publishScanProgress(
                `${label}: uploading video...`,
                'preparing'
              );

              try {
                const uploaded =
                  await uploadVideo(
                    stripped.blob,
                    creative.file.type,
                    signal,
                    (percent) => {
                      if (
                        percent - lastPublishedPercent >= 5 ||
                        percent === 100
                      ) {
                        lastPublishedPercent = percent;
                        publishScanProgress(
                          `${label}: uploading video (${percent}%)...`,
                          'preparing'
                        );
                      }
                    }
                  );

                uploadId =
                  uploaded.uploadId;

                metadataReport =
                  stripped.report;
              } catch (uploadError) {
                // Storage unavailable: use the frame path below. Account
                // errors (limit reached, locked, scan in progress) still stop
                // the scan with their own message.
                if (!(uploadError instanceof StorageUnavailableError)) {
                  throw uploadError;
                }
                console.warn(
                  'Video upload unavailable, using frames instead:',
                  uploadError.message
                );
              }
            } else {
              console.info(
                `Video metadata could not be removed in place (${stripped.fallback}), using frames instead.`
              );
            }
          }

          if (uploadId) {
            if (profile?.scan_history) {
              try {
                const [firstFrame] =
                  await captureFramesAt(
                    creative.file,
                    [0],
                    signal,
                    { maxLongEdge: 400, quality: 0.8 }
                  );

                thumbnailSource =
                  firstFrame?.data ?? null;
              } catch (thumbnailError) {
                console.warn(
                  'Thumbnail frame capture failed (non-fatal):',
                  thumbnailError
                );
              }
            }
          } else {
            // Frame path: WebM, over 500 MB, metadata that can't be removed
            // in place, or storage unavailable. Canvas frames carry no
            // metadata.
            frames =
              await extractFrames(
                creative.file,
                signal,
                creative.scanType
              );

            thumbnailSource =
              frames[0]?.data ?? null;
          }

          framesExtractedTime =
            Date.now();
        } else if (
          creative.kind ===
          'image'
        ) {
          // METADATA: remove EXIF/GPS/XMP/IPTC/comments before the image
          // leaves the browser (lossless; rotated photos are redrawn upright).
          const strippedImage =
            await stripImageMetadata(
              creative.file
            );

          metadataReport =
            strippedImage.report;

          const imageData =
            await fileToBase64(
              strippedImage.blob
            );

          frames = [{
            frameNumber: 1,
            timestamp:
              '00:00.00',
            timestampSeconds:
              0,
            data: imageData,
          }];

          thumbnailSource =
            imageData;

          framesExtractedTime =
            Date.now();
        } else {
          framesExtractedTime =
            Date.now();
        }

        let thumbnailPath:
          string | null = null;

        if (
          profile?.scan_history &&
          thumbnailSource
        ) {
          const thumbnailScanId =
            crypto.randomUUID();

          thumbnailPath =
            await uploadScanThumbnail(
              userId,
              thumbnailScanId,
              thumbnailSource
            );
        }

        const videoInput: VideoScanInput =
          uploadId
            ? { uploadId, metadata: metadataReport }
            : { frames };

        const framesWaitMs =
          framesExtractedTime
            ? framesExtractedTime -
              creativeStartTime
            : 0;

        const batchMeta =
          isBatch &&
          batchId &&
          batchPosition
            ? {
                batchedByClient:
                  true,
                batchId,
                batchPosition,
              }
            : undefined;

        const creativeResults:
          PlatformResult[] = [];

        const creativeScanIds:
          string[] = [];

        let creativeError:
          Error | null = null;

        const selectedPlatforms =
  creative.platforms.slice(
    0,
    1
  );

for (
  let platformIndex = 0;
  platformIndex <
  selectedPlatforms.length;
  platformIndex++
) {
  const platform =
    selectedPlatforms[
      platformIndex
    ];
          const scanId =
            crypto.randomUUID();

          const scanStartTime =
            Date.now();

          const fileName =
            profile?.scan_history
              ? creative.displayName
              : null;

          try {
            publishScanProgress(
              `${label}: analyzing against ${platform.toUpperCase()} policies...`,
              'running'
            );

            if (
              mountedRef.current
            ) {
              setCanCancel(
                false
              );
            }

            let response =
              creative.kind ===
              'video'
                ? await scanVideo(
                    videoInput,
                    audio,
                    platform,
                    creative.scanType,
                    null,
                    signal,
                    scanId,
                    thumbnailPath,
                    fileName,
                    batchMeta
                  )
                : creative.kind ===
                  'video_url'
                  ? await scanVideoUrl(
                      creative.sourceUrl,
                      platform,
                      creative.scanType,
                      null,
                      signal,
                      scanId,
                      null,
                      fileName,
                      batchMeta,
                      false
                    )
                  : creative.kind ===
                    'image_url'
                    ? await scanImageUrl(
                        creative.sourceUrl,
                        platform,
                        null,
                        signal,
                        scanId,
                        null,
                        fileName,
                        batchMeta
                      )
                : await scanImage(
                    frames[0].data,
                    platform,
                    null,
                    signal,
                    scanId,
                    thumbnailPath,
                    fileName,
                    batchMeta,
                    metadataReport
                  );

            let queueEnteredAt:
              number | null = null;

            let queueWaitMs =
              0;

            let jobId:
              string | null = null;

            while (
              'queued' in
                response &&
              response.queued
            ) {
              if (
                !queueEnteredAt
              ) {
                queueEnteredAt =
                  Date.now();
              }

              jobId =
                response.jobId;

              currentJobIdRef.current =
                jobId;

              if (
                mountedRef.current
              ) {
                setCanCancel(
                  true
                );
              }

              publishScanProgress(
                `${label}: queued at position ${response.position}. Waiting for your turn...`,
                'running'
              );

              await waitForQueueTurn(
                jobId,
                signal,
                (position) =>
                  publishScanProgress(
                    `${label}: queued at position ${position}. Waiting for your turn...`,
                    'running'
                  )
              );

              currentJobIdRef.current =
                null;

              queueWaitMs =
                Date.now() -
                (
                  queueEnteredAt as number
                );

              publishScanProgress(
                `${label}: analyzing against ${platform.toUpperCase()} policies...`,
                'running'
              );

              if (
                mountedRef.current
              ) {
                setCanCancel(
                  false
                );
              }

              response =
                creative.kind ===
                'video'
                  ? await scanVideo(
                      videoInput,
                      audio,
                      platform,
                      creative.scanType,
                      jobId,
                      signal,
                      scanId,
                      thumbnailPath,
                      fileName,
                      batchMeta
                    )
                  : creative.kind ===
                    'video_url'
                    ? await scanVideoUrl(
                        creative.sourceUrl,
                        platform,
                        creative.scanType,
                        jobId,
                        signal,
                        scanId,
                        null,
                        fileName,
                        batchMeta,
                        false
                      )
                    : creative.kind ===
                      'image_url'
                      ? await scanImageUrl(
                          creative.sourceUrl,
                          platform,
                          jobId,
                          signal,
                          scanId,
                          null,
                          fileName,
                          batchMeta
                        )
                  : await scanImage(
                      frames[0].data,
                      platform,
                      jobId,
                      signal,
                      scanId,
                      thumbnailPath,
                      fileName,
                      batchMeta,
                      metadataReport
                    );
            }

            const completed =
              response as Extract<
                typeof response,
                {
                  success: true;
                }
              >;

            // VIDEO UPLOAD: the VPS deletes the upload once a scan finishes.
            uploadConsumed = true;

            if (jobId) {
              reportQueueTiming(
                jobId,
                {
                  totalTimeMs:
                    Date.now() -
                    scanStartTime,
                  queueWaitMs,
                  framesWaitMs,
                }
              );
            }

            const {
              riskLevel,
              riskClass,
              processedViolations,
            } =
              calculateConfidenceScore(
                completed.result
                  .violations as Violation[]
              );
            
            if (creative.kind === 'video') {
              // Evidence frames are for what's on screen; audio findings
              // render in their own box without frames.
              const visualViolations =
                processedViolations.filter(
                  (violation) => !isAudioViolation(violation)
                );

              let evidence: EvidenceFrames;

              if (uploadId) {
                publishScanProgress(
                  `${label}: preparing results...`,
                  'running'
                );

                evidence =
                  await collectEvidenceFrames(
                    creative.file,
                    visualViolations,
                    signal
                  );
              } else {
                evidence =
                  pickEvidenceFrames(
                    frames,
                    visualViolations
                  );
              }

              if (Object.keys(evidence).length > 0) {
                evidenceRef.current.set(scanId, evidence);
              }
            }
            
            creativeResults.push({
              creativeId:
                creative.id,
              fileName:
                creative.displayName,
              fileKind:
                creative.kind,
              batchPosition,
              scanId,
              platform:
                completed.result
                  .platform,
              riskLevel,
              riskClass,
              processedViolations,
              scanNote:
                typeof (completed.result as { scanNote?: unknown }).scanNote === 'string'
                  ? ((completed.result as { scanNote?: string }).scanNote)
                  : undefined,
              audioRequested,
              audioNote:
                typeof (completed.result as { audioNote?: unknown }).audioNote === 'string'
                  ? ((completed.result as { audioNote?: string }).audioNote)
                  : undefined,
            });

            creativeScanIds.push(
              scanId
            );
          } catch (
            error: any
          ) {
            if (
              error?.name ===
                'AbortError' ||
              signal.aborted
            ) {
              throw error;
            }

            if (
              isBatch &&
              shouldStopBatch(
                error
              )
            ) {
              throw error;
            }

            if (!isBatch) {
              throw error;
            }

            if (
              !creativeError
            ) {
              creativeError =
                error instanceof
                  Error
                  ? error
                  : new Error(
                      'Creative scan failed.'
                    );
            }
          }

          if (
            isBatch &&
            platformIndex <
              selectedPlatforms.length -
                1
          ) {
            await runBatchCooldown(
              signal,
              `${label}: next platform scan starting in`
            );
          }
        }

        allResults.push(
          ...creativeResults
        );

        completedScanIds.push(
          ...creativeScanIds
        );

        if (
          isBatch &&
          operationId
        ) {
          updateBackgroundBatchItem(
            operationId,
            creative.id,
            {
              status:
                creativeError
                  ? 'error'
                  : 'success',
              scanIds:
                creativeScanIds,
              error:
                creativeError
                  ? 'One or more scans for this creative could not be completed.'
                  : null,
            }
          );
        }
      } catch (
        error: any
      ) {
        if (
          error?.name ===
            'AbortError' ||
          signal.aborted ||
          shouldStopBatch(
            error
          )
        ) {
          throw error;
        }

        if (!isBatch) {
          throw error;
        }

        if (
          operationId
        ) {
          updateBackgroundBatchItem(
            operationId,
            creative.id,
            {
              status: 'error',
              scanIds: [],
              error:
                'This creative could not be prepared or completed.',
            }
          );
        }
      } finally {
        // VIDEO UPLOAD: an upload the VPS never finished with (cancelled while
        // queued, failed before the scan ran) is deleted right away instead
        // of waiting for the server's 30-minute expiry. The VPS refuses this
        // while a scan is using the file, so it can't break a running scan.
        if (
          uploadId &&
          !uploadConsumed
        ) {
          void deleteUploadedVideo(
            uploadId
          );
        }
      }

      if (
        isBatch &&
        creativeIndex <
          executionCreatives.length -
            1
      ) {
        const nextCreative =
          executionCreatives[
            creativeIndex + 1
          ];

        if (
          operationId
        ) {
          updateBackgroundBatchItem(
            operationId,
            nextCreative.id,
            {
              status:
                'cooldown',
            }
          );
        }

        await runBatchCooldown(
          signal,
          `Scan ${creativeIndex + 1} of ${executionCreatives.length} complete. Next scan starting in`
        );
      }
    }

    const operationId =
      backgroundOperationIdRef.current;
    saveEvidence(evidenceRef.current);
    if (operationId) {
      completeBackgroundScan(
        operationId,
        allResults,
        completedScanIds
      );
    }

    if (
      mountedRef.current
    ) {
      setResults(
        allResults
      );

      setSelectedResultCreativeId(
        executionCreatives[0]
          ?.id ??
          allResults[0]
            ?.creativeId ??
          null
      );

      onResultsChange?.(
        buildFeedbackTarget(
          allResults,
          isBatch
        )
      );

      await onScanComplete();
    }
  }
  
  // A timeline marker click shows that violation in the results carousel
  // (ViolationCarousel) and briefly rings it.
  const [carouselJump, setCarouselJump] = useState<CarouselJump | null>(null);

  function focusViolation(scanId: string, violationIndex: number) {
    setCarouselJump({ scanId, violationIndex, nonce: Date.now() });

    document
      .getElementById(violationDomId(scanId, violationIndex))
      ?.closest('[aria-roledescription="carousel"]')
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    setHighlightedViolation(`${scanId}:${violationIndex}`);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }

    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedViolation(null);
      highlightTimerRef.current = null;
    }, 2000);
  }

  async function handleAnalyze() {
    setBanner(null);

    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      setBanner({ tone: 'error', title: 'Not logged in', message: 'Please sign in to run a scan.' });
      return;
    }

    // Free trial over: tell the user now instead of after an upload. The
    // server enforces this too, so this is only a faster message.
    if (trial.phase === 'ended') {
      setBanner({
        tone: 'warning',
        title:
          trial.endReason === 'linked'
            ? 'Free trial already used on this device or network'
            : 'Your free trial has ended',
        message:
          trial.endReason === 'linked'
            ? 'Free trials are limited to one per person. Our automated systems found that this device or network has already used one. Subscribe to continue, or contact support from Settings if you think this is a mistake.'
            : 'Subscribe to keep scanning.',
        actionLabel: 'See plans',
        onAction: () => window.location.assign('/buy-scans'),
      });
      return;
    }

     if (
      creatives.length > 1 &&
      !canBatchScan
    ) {
      setBanner({
        tone: 'warning',
        title:
          'Paid plan required',
        message:
          'Batch scanning is available on paid plans only.',
        actionLabel:
          'Upgrade plan',
        onAction: () =>
          window.location.assign(
            '/buy-scans'
          ),
      });

      return;
    }

    if (
      !allCreativesConfigured
    ) {
      setBanner({
        tone: 'warning',
        title:
          'Choose target platforms',
        message:
          'Every creative needs at least one target platform before analysis can start.',
      });

      return;
    }

    if (
      scansRemaining <
      totalCost
    ) {
      setBanner({
        tone: 'warning',
        title:
          'Not enough scans',
        message:
          creatives.length > 1
            ? `This batch requires ${totalCost} scans. You have ${scansRemaining} remaining. Reduce the selected platforms, use Regular Scan where appropriate, or upgrade your plan.`
            : `This scan requires ${totalCost} scan${totalCost === 1 ? '' : 's'}. You have ${scansRemaining} remaining.`,
        actionLabel:
          'Upgrade plan',
        onAction: () =>
          window.location.assign(
            '/buy-scans'
          ),
      });

      return;
    }

    const executionCreatives =
      orderCreativesForExecution(
        creatives
      );

    const initialBatchItems:
      BackgroundBatchItem[] =
        executionCreatives.length >
        1
          ? executionCreatives.map(
              (
                creative,
                index
              ) => ({
                creativeId:
                  creative.id,
                fileName:
                  creative.displayName,
                fileKind:
                  creative.kind,
                batchPosition:
                  index + 1,
                status:
                  'queued',
                scanIds: [],
                error: null,
              })
            )
          : [];

    const operationId =
      beginBackgroundScan(
        'Preparing analysis...',
        initialBatchItems
      );

    backgroundOperationIdRef.current =
      operationId;

    ownsActiveScanRef.current =
      true;

    setIsAnalyzing(true);
    setResults(null);
    onResultsChange?.(null);
    setCanCancel(true);

    const controller =
      new AbortController();

    abortControllerRef.current =
      controller;

    startElapsedTimer();

    try {
      await performAnalysis(
        controller.signal,
        session.user.id,
        executionCreatives
      );
    } catch (error: any) {
      if (
        error?.name ===
          'AbortError' ||
        controller.signal.aborted
      ) {
        clearBackgroundScanState();

        ownsActiveScanRef.current =
          false;

        backgroundOperationIdRef.current =
          null;

        if (mountedRef.current) {
          setBanner({
            tone: 'error',
            title: 'Analysis cancelled',
            message: '',
          });
        }

        return;
      }

      const message: string = error?.message || '';
      const recordFailure = (
        nextBanner: Banner
      ) => {
        const operationId =
          backgroundOperationIdRef.current;

        if (operationId) {
          failBackgroundScan(
            operationId,
            nextBanner.title,
            nextBanner.message ||
              'Something went wrong. Please try again.'
          );
        }

        if (mountedRef.current) {
          setBanner(
            nextBanner
          );
        }
      };
      const isDuplicateScanError =
        message.includes('Scan already in progress') || message.includes('already have a scan in progress');
      const isRateLimitError = message.includes('Rate limit exceeded') || message.includes('Free tier limit');
      const isSharedQuotaError = message.includes('free scans for this device or network');
      const isTrialError = message.toLowerCase().includes('free trial');
      const isAccountFlaggedError =
        message.includes('ACCOUNT_FLAGGED') || message.includes('locked pending resolution');
      const isAudioLockedError =
        message.includes('Audio analysis unavailable') ||
        message.includes('Audio analysis is available on paid plans only');
      const isBatchLockedError =
        message.includes(
          'Batch scanning unavailable'
        ) ||
        message.includes(
          'Batch scanning is available on paid plans only'
        );

      const isBatchMetadataError =
        message.includes(
          'Invalid batch metadata'
        ) ||
        message.includes(
          'Unable to validate scan batch'
        ) ||
        message.includes(
          'Unable to create scan batch'
        );
      const isTokenError = message.includes('Insufficient tokens');
      const isAuthError = message.includes('Unauthorized') || message.includes('Not authenticated');
      const isCorruptionError =
        message.includes('corrupt') || message.includes('Failed to load') || message.includes('decode');
      const isParseError = message.includes('parse') || message.includes('JSON');

      if (isDuplicateScanError) {
        recordFailure({
          tone: 'error',
          title: 'One scan at a time',
          message: 'You already have a scan in progress. Please wait for it to finish before starting another.',
        });
      } else if (isTrialError) {
        markTrialEnded();
        recordFailure({
          tone: 'warning',
          title: message.includes('already used a free trial')
            ? 'Free trial already used on this device or network'
            : 'Your free trial has ended',
          message,
          actionLabel: 'See plans',
          onAction: () => window.location.assign('/buy-scans'),
        });
      } else if (isSharedQuotaError) {
        setSharedQuotaBlocked(true);
        recordFailure({
          tone: 'warning',
          title: 'Free scans already used on this device or network',
          message: 'The free scans for this device or network have been used up. Upgrade to keep scanning.',
          actionLabel: 'Upgrade plan',
          onAction: () => window.location.assign('/buy-scans'),
        });
      } else if (isRateLimitError) {
        recordFailure({
          tone: 'warning',
          title: 'Scan limit reached',
          message,
          actionLabel: 'Buy tokens',
          onAction: () => window.location.assign('/buy-scans'),
        });
      } else if (isAccountFlaggedError) {
        markAccountLocked();
        const notifiedDate = profile?.last_notified_at
          ? new Date(profile.last_notified_at).toLocaleDateString(undefined, {
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })
          : null;
        recordFailure({
          tone: 'warning',
          title: 'Action required',
          message: `We've paused scanning on this account pending a policy review. ${
            notifiedDate
              ? `We sent an email to both account emails with further instruction on ${notifiedDate}.`
              : 'Check your email for details.'
          }`,
          actionLabel: 'Upgrade plan',
          onAction: () => window.location.assign('/buy-scans'),
        });
      } else if (isAuthError) {
        recordFailure({
          tone: 'error',
          title: 'Session expired',
          message: 'Your session has expired. Please sign out and sign in again.',
        });
      } else if (isTokenError) {
        recordFailure({
          tone: 'warning',
          title: 'Out of tokens',
          message: 'You have no tokens remaining. Purchase more to continue scanning.',
          actionLabel: 'Buy tokens',
          onAction: () => window.location.assign('/buy-scans'),
        });
      } else if (isCorruptionError) {
        recordFailure({
          tone: 'error',
          title: 'Corrupt file',
          message:
            "Your content seems to be corrupt or we don't support this file type. Please upload another file or convert this file into a supported format.",
        });
      } else if (isParseError) {
        recordFailure({
          tone: 'error',
          title: 'Analysis error',
          message:
            'We returned an invalid response. This may be due to complex content or a temporary issue. Please try again or contact support if this persists.',
        });
      } else if (isAudioLockedError) {
        recordFailure({
          tone: 'warning',
          title: 'Paid plan required',
          message: 'Audio analysis is available on paid plans only. Upgrade to analyze spoken claims in your ads.',
          actionLabel: 'Upgrade plan',
          onAction: () => window.location.assign('/buy-scans'),
        });
      } else if (
        isBatchLockedError
      ) {
        recordFailure({
          tone: 'warning',
          title:
            'Paid plan required',
          message:
            'Batch scanning is available on paid plans only.',
          actionLabel:
            'Upgrade plan',
          onAction: () =>
            window.location.assign(
              '/buy-scans'
            ),
        });
      } else if (
        isBatchMetadataError
      ) {
        recordFailure({
          tone: 'error',
          title:
            'Batch could not start',
          message:
            'The batch could not be validated. Please start a new batch and try again.',
        });
      } else {
        const message =
          error instanceof Error && error.message
            ? error.message
            : 'Something went wrong. Please try again or contact support.';

        recordFailure({
          tone: 'error',
          title: 'Analysis failed',
          message,
        });
      }
    } finally {
      stopElapsedTimer();

      if (mountedRef.current) {
        setIsAnalyzing(false);
      }

      abortControllerRef.current =
        null;

      ownsActiveScanRef.current =
        false;

      backgroundOperationIdRef.current =
        null;
    }
  }

  // ---------------------------------------------------------------------------
  // LUXURY TECH REDESIGN: intake is two steps, one question each.
  //   Step 1 "What are you scanning?": drop zone, link field, the list of
  //          creatives, and a "Select platform" button. Reaching the upload
  //          limit (5 on paid plans, 1 on the trial) moves to step 2 on its own.
  //   Step 2 "Where will it run?": platform logos, Analyze, a Cancel button
  //          back to step 1 (uploads are kept), and an auto-analyze switch that
  //          starts the scan a few seconds after a platform is picked, with Undo.
  //          Regular/Deep and audio are unchanged, tucked behind "Scan options".
  // Nothing about how scans run changed: every button calls the same handler
  // as before (handleFiles, handleUrlSubmit, removeCreative, togglePlatform,
  // updateSelectedVideo, applyVideoSettingsToAll, handleAnalyze,
  // handleCancelAnalysis, resetForNewScan).
  // ---------------------------------------------------------------------------

  const maxFiles = canBatchScan ? MAX_BATCH_FILES : 1;

  const [step, setStep] = useState<'upload' | 'platform'>('upload');
  const [platformTarget, setPlatformTarget] = useState<string>('all');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [autoAnalyze, setAutoAnalyze] = useState(false);
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null);
  const autoArmedRef = useRef(false);
  const previousCountRef = useRef(creatives.length);
  const handleAnalyzeRef = useRef(handleAnalyze);
  handleAnalyzeRef.current = handleAnalyze;

  // The auto-analyze switch is remembered in this browser only.
  useEffect(() => {
    try {
      setAutoAnalyze(window.localStorage.getItem(AUTO_ANALYZE_STORAGE_KEY) === 'on');
    } catch {
      // Storage blocked (private mode, strict settings): the switch starts off.
    }
  }, []);

  function setAutoAnalyzeRemembered(next: boolean) {
    setAutoAnalyze(next);
    if (!next) setAutoCountdown(null);
    try {
      window.localStorage.setItem(AUTO_ANALYZE_STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // Not remembered, still works for this visit.
    }
  }

  // Step changes driven by the number of creatives.
  useEffect(() => {
    const previous = previousCountRef.current;
    previousCountRef.current = creatives.length;

    if (creatives.length === 0) {
      setStep('upload');
      setPlatformTarget('all');
      setAutoCountdown(null);
      return;
    }

    // Reaching the limit moves on to the platform step, after a short pause so
    // the last file can be seen landing in the list.
    if (creatives.length >= maxFiles && previous < maxFiles && !isAnalyzing && !results) {
      const timer = window.setTimeout(() => {
        setPlatformTarget('all');
        setStep('platform');
      }, 650);
      return () => window.clearTimeout(timer);
    }
  }, [creatives.length, maxFiles]);

  // A per-creative target that no longer exists falls back to "All".
  useEffect(() => {
    if (platformTarget !== 'all' && !creatives.some((creative) => creative.id === platformTarget)) {
      setPlatformTarget('all');
    }
  }, [creatives, platformTarget]);

  // Auto-analyze: a platform pick arms it; once every creative has a platform
  // the countdown starts. Undo, Cancel or turning the switch off stops it.
  useEffect(() => {
    if (!autoArmedRef.current) return;
    if (!autoAnalyze || step !== 'platform' || isAnalyzing || results) {
      autoArmedRef.current = false;
      return;
    }
    if (!allCreativesConfigured || analyzeDisabled) return;
    autoArmedRef.current = false;
    setAutoCountdown(AUTO_ANALYZE_DELAY_SECONDS);
  }, [creatives, autoAnalyze, step, isAnalyzing, results, allCreativesConfigured]);

  useEffect(() => {
    if (autoCountdown === null) return;
    if (isAnalyzing || step !== 'platform' || !allCreativesConfigured) {
      setAutoCountdown(null);
      return;
    }
    if (autoCountdown <= 0) {
      setAutoCountdown(null);
      handleAnalyzeRef.current();
      return;
    }
    const timer = window.setTimeout(() => setAutoCountdown((value) => (value === null ? null : value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [autoCountdown, isAnalyzing, step, allCreativesConfigured]);

  function goToPlatformStep() {
    if (creatives.length === 0) return;
    setPlatformTarget('all');
    setStep('platform');
  }

  function backToUploadStep() {
    autoArmedRef.current = false;
    setAutoCountdown(null);
    setStep('upload');
  }

  function pickPlatform(value: string) {
    if (platformTarget === 'all' || creatives.length <= 1) {
      setCreatives((previous) => previous.map((creative) => ({ ...creative, platforms: [value] })));
    } else {
      togglePlatform(platformTarget, value);
      // Move on to the next creative that still needs a platform.
      const nextUnset = creatives.find((creative) => creative.id !== platformTarget && !creative.platforms[0]);
      if (nextUnset) {
        setPlatformTarget(nextUnset.id);
        setPlatformCreativeId(nextUnset.id);
      }
    }
    if (autoAnalyze) autoArmedRef.current = true;
  }

  const analyzeDisabled =
    creatives.length === 0 ||
    !allCreativesConfigured ||
    isAnalyzing ||
    sharedQuotaBlocked;

  const isBatchResult = (backgroundScan.batchItems?.length ?? 0) > 1;

  const resultCreativeOptions = isBatchResult
    ? (backgroundScan.batchItems ?? []).map((item) => ({
        creativeId: item.creativeId,
        fileName: item.fileName,
        batchPosition: item.batchPosition,
        status: item.status,
        error: item.error,
      }))
    : Array.from(
        new Map(
          (results ?? []).map((result) => [
            result.creativeId,
            {
              creativeId: result.creativeId,
              fileName: result.fileName,
              batchPosition: result.batchPosition,
              status: 'success' as const,
              error: null,
            },
          ])
        ).values()
      );

  const activeResultCreativeId =
    selectedResultCreativeId ?? resultCreativeOptions[0]?.creativeId ?? results?.[0]?.creativeId ?? null;

  const visibleResults = (results ?? []).filter((result) => result.creativeId === activeResultCreativeId);

  const activeVideoCreative =
    creatives.find(
      (creative) =>
        creative.id === activeResultCreativeId && (creative.kind === 'video' || creative.kind === 'video_url')
    ) ?? null;

  const activeImageCreative =
    creatives.find(
      (creative) =>
        creative.id === activeResultCreativeId && (creative.kind === 'image' || creative.kind === 'image_url')
    ) ?? null;

  const activePlaybackSrc = playbackSrcFor(activeVideoCreative);

  const activeResultOption =
    resultCreativeOptions.find((item) => item.creativeId === activeResultCreativeId) ?? null;

  // Platform step: which creatives a logo click applies to, and the platform
  // they share (if they all have the same one).
  const targetCreatives =
    platformTarget === 'all' ? creatives : creatives.filter((creative) => creative.id === platformTarget);
  const sharedPlatform =
    targetCreatives.length > 0 &&
    targetCreatives.every((creative) => creative.platforms[0] && creative.platforms[0] === targetCreatives[0].platforms[0])
      ? targetCreatives[0].platforms[0]
      : null;
  const someHavePlatform = creatives.some((creative) => creative.platforms[0]);

  function platformLabel(value: string | undefined | null) {
    return PLATFORMS.find((platform) => platform.value === value)?.label ?? (value ? value.toUpperCase() : '');
  }

  function renderBanner() {
    if (!banner) return null;
    const isError = banner.tone === 'error';
    return (
      <div
        role={isError ? 'alert' : 'status'}
        className={`rounded-xl border border-border px-4 py-3 text-sm leading-relaxed ${
          isError ? 'bg-[var(--high-glow)]' : 'bg-[var(--medium-glow)]'
        }`}
      >
        <p className={`font-semibold ${isError ? 'text-sev-high' : 'text-sev-medium'}`}>{banner.title}</p>
        {banner.message && <p className="mt-0.5 text-foreground">{banner.message}</p>}
        {banner.actionLabel && banner.onAction && (
          <button
            type="button"
            onClick={banner.onAction}
            className="mt-2 text-[13px] font-semibold text-link underline underline-offset-2"
          >
            {banner.actionLabel}
          </button>
        )}
      </div>
    );
  }

  function renderStepIndicator(current: 1 | 2) {
    return (
      <div role="img" aria-label={`Step ${current} of 2`} className="flex items-center gap-1.5">
        <span className="h-1 w-7 rounded-full bg-[var(--fg-strong)]" />
        <span
          className={`h-1 w-7 rounded-full transition-colors ${
            current === 2 ? 'bg-[var(--fg-strong)]' : 'bg-[var(--track)]'
          }`}
        />
        <span className="ml-1.5 text-[13px] text-subtle tabular-nums">{current} of 2</span>
      </div>
    );
  }

  function renderCreativeThumb(creative: BatchCreative, size: 'row' | 'chip') {
    const box = size === 'row' ? 'h-11 w-9 rounded-[7px]' : 'h-8 w-[26px] rounded-[6px]';
    return (
      <span className={`${box} block shrink-0 overflow-hidden bg-muted shadow-[0_0_0_1px_var(--border)]`} aria-hidden="true">
        {creative.kind === 'video' ? (
          <video src={creative.previewUrl} muted className="h-full w-full object-cover" />
        ) : creative.previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={creative.previewUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[9px] text-subtle">URL</span>
        )}
      </span>
    );
  }

  function renderPlatformLogo(value: string | undefined, size: number) {
    const platform = PLATFORMS.find((item) => item.value === value);
    if (!platform) return null;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={platform.icon} alt={platform.label} width={size} height={size} className="shrink-0 object-contain" />
    );
  }

  // ------------------------------ Step 1 ------------------------------------
  function renderUploadStep() {
    const left = maxFiles - creatives.length;
    const hasFiles = creatives.length > 0;
    const canAddMore = left > 0;

    return (
      <section aria-labelledby="scan-step-1" className="lux-step-in mx-auto max-w-[760px]">
        <div className="mb-8 flex items-center justify-between gap-4">{renderStepIndicator(1)}</div>

        <h2 id="scan-step-1" className="display-lg text-[clamp(2rem,3.4vw,2.75rem)]">
          What are you scanning?
        </h2>
        <p className="mt-2.5 text-base leading-relaxed text-muted-foreground">
          {canBatchScan
            ? 'Add up to 5 videos or images. You’ll pick the platform next.'
            : 'Add one video or image. You’ll pick the platform next.'}
        </p>

        {canAddMore && (
          <>
            <div
              role="button"
              tabIndex={0}
              aria-label={hasFiles ? 'Upload more videos or images' : 'Upload videos or images'}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                handleFiles(Array.from(e.dataTransfer.files ?? []));
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`lux-glass mt-7 flex w-full cursor-pointer items-center rounded-3xl border-dashed transition-[border-color,box-shadow,min-height] duration-300 ${
                hasFiles ? 'min-h-[112px] flex-row gap-[18px] p-6 text-left' : 'min-h-[300px] flex-col justify-center gap-[18px] p-8 text-center'
              } ${isDragOver ? '!border-primary shadow-[0_0_60px_-14px_var(--glow-1)]' : 'hover:!border-primary/70'}`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple={canBatchScan}
                accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/gif"
                className="hidden"
                onChange={(e) => handleFiles(Array.from(e.target.files ?? []))}
              />
              <span
                aria-hidden="true"
                className={`flex shrink-0 items-center justify-center rounded-[18px] border border-[var(--input)] bg-[radial-gradient(circle_at_50%_30%,var(--glow-1),var(--hover))] ${
                  hasFiles ? 'h-[52px] w-[52px]' : 'h-16 w-16'
                }`}
              >
                <Upload className="h-6 w-6 text-strong" strokeWidth={1.6} />
              </span>
              <span>
                <span className={`block font-medium text-strong ${hasFiles ? 'text-[17px]' : 'text-[21px]'}`}>
                  {!hasFiles
                    ? canBatchScan
                      ? 'Drop up to 5 videos or images'
                      : 'Drop a video or image'
                    : `Drop more, ${left} left`}
                </span>
                <span className="mt-1.5 block text-sm text-subtle">
                  or click to browse. MP4, MOV, WebM, PNG, JPG or GIF. Best at 720p or higher.
                </span>
                {!canBatchScan && !hasFiles && (
                  <span className="mt-1 block text-[13px] text-subtle">Batch scanning is available on paid plans.</span>
                )}
              </span>
            </div>

            <div className="mt-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <label htmlFor="creative-url" className="shrink-0 text-sm text-subtle">
                Or paste a link
              </label>
              <input
                id="creative-url"
                type="url"
                placeholder="https://"
                value={urlInput}
                onChange={(event) => setUrlInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleUrlSubmit();
                  }
                }}
                className="lux-field h-12 min-w-0 flex-1 rounded-xl px-4 text-[15px]"
              />
              <button
                type="button"
                onClick={() => handleUrlSubmit()}
                disabled={!urlInput || resolvingUrl}
                className="lux-ghost h-12 shrink-0 rounded-xl px-5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resolvingUrl ? 'Checking...' : 'Add URL'}
              </button>
            </div>
          </>
        )}

        {banner && <div className="mt-4">{renderBanner()}</div>}

        {hasFiles && (
          <>
            <ul aria-label="Creatives to scan" className="mt-[18px] flex flex-col gap-2">
              {creatives.map((creative) => {
                const executionPosition = executionPreview.findIndex((item) => item.id === creative.id) + 1;
                return (
                  <li key={creative.id} className="lux-glass lux-row-in flex items-center gap-3.5 rounded-[14px] py-1.5 pl-2 pr-1.5">
                    {renderCreativeThumb(creative, 'row')}
                    <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2.5">
                      <span className="truncate text-[15px] font-medium text-strong">{creative.displayName}</span>
                      <span className="shrink-0 text-[13px] text-subtle">
                        {isVideoCreative(creative) ? 'Video' : 'Image'}
                        {creatives.length > 1 && `, batch position ${executionPosition}`}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCreative(creative.id)}
                      aria-label={`Remove ${creative.displayName}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-subtle transition-colors hover:bg-[var(--hover)] hover:text-strong"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {creatives.length > 1 && (
              <p className="mt-2 text-[13px] text-subtle">
                Images are processed before videos. Batch position follows execution order.
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3.5">
              <button
                type="button"
                onClick={goToPlatformStep}
                className="lux-cta inline-flex h-[54px] items-center gap-2.5 rounded-2xl px-7 text-base font-semibold"
              >
                Select platform
                <ChevronRight className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  // ------------------------------ Step 2 ------------------------------------
  function renderScanOptions() {
    if (videoCreatives.length === 0 || !selectedVideoCreative) return null;
    const summary = `${selectedVideoCreative.scanType === 'deep' ? 'Deep scan' : 'Regular scan'}, audio ${
      canAnalyzeAudio && !selectedVideoIsUrl && selectedVideoCreative.analyzeAudio ? 'on' : 'off'
    }`;

    return (
      <div className="mt-6">
        <button
          type="button"
          onClick={() => setOptionsOpen((open) => !open)}
          aria-expanded={optionsOpen}
          aria-controls="scan-options-panel"
          className="inline-flex items-center gap-2 rounded-lg py-2 text-sm font-medium text-link"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Scan options
          <span className="font-normal text-subtle">({summary}{videoCreatives.length > 1 ? `, ${selectedVideoCreative.displayName}` : ''})</span>
          <ChevronDown className={`h-4 w-4 transition-transform ${optionsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {optionsOpen && (
          <div id="scan-options-panel" className="lux-glass lux-row-in mt-2 space-y-5 rounded-2xl p-5">
            {videoCreatives.length > 1 && (
              <div className="flex flex-wrap items-center gap-2.5">
                <label htmlFor="video-settings-target" className="text-sm text-subtle">
                  Settings for
                </label>
                <select
                  id="video-settings-target"
                  value={selectedVideoCreative.id}
                  onChange={(event) => setVideoCreativeId(event.target.value)}
                  className="lux-field h-10 max-w-64 rounded-xl px-3 text-sm"
                >
                  {videoCreatives.map((creative) => (
                    <option key={creative.id} value={creative.id}>
                      {creative.displayName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={applyVideoSettingsToAll}
                  className="lux-ghost h-10 rounded-xl px-3.5 text-[13px] font-medium"
                >
                  Apply video settings to all
                </button>
              </div>
            )}

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-strong">Scan type</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                    selectedVideoCreative.scanType === 'regular' ? 'lux-selected' : 'border-border hover:bg-[var(--hover)]'
                  }`}
                >
                  <input
                    type="radio"
                    name={`scanType-${selectedVideoCreative.id}`}
                    checked={selectedVideoCreative.scanType === 'regular'}
                    onChange={() => updateSelectedVideo({ scanType: 'regular' })}
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span>
                    <span className="block text-sm font-medium text-strong">Regular Scan</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                      Fast and optimized for standard commercials, &quot;talking head&quot; videos, and VSLs
                    </span>
                  </span>
                </label>
                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                    !canDeepScan
                      ? 'cursor-not-allowed border-border opacity-60'
                      : selectedVideoCreative.scanType === 'deep'
                      ? 'lux-selected cursor-pointer'
                      : 'cursor-pointer border-border hover:bg-[var(--hover)]'
                  }`}
                >
                  <input
                    type="radio"
                    name={`scanType-${selectedVideoCreative.id}`}
                    disabled={!canDeepScan}
                    checked={selectedVideoCreative.scanType === 'deep'}
                    onChange={() => updateSelectedVideo({ scanType: 'deep' })}
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span>
                    <span className="block text-sm font-medium text-strong">
                      Deep Scan
                      {!canDeepScan && (
                        <span className="ml-1.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                          Paid plan required
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                      Costs 2 scans and takes longer. We analyze your ad more carefully, step by step, to catch subtler
                      issues a Regular scan can miss.
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>

            <label
              className={`flex items-center justify-between gap-5 rounded-xl border border-border p-3.5 ${
                canAnalyzeAudio && !selectedVideoIsUrl ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
              }`}
            >
              <span>
                <span className="block text-sm font-medium text-strong">
                  Analyze Audio Content
                  {!canAnalyzeAudio && (
                    <span className="ml-1.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                      Paid plan required
                    </span>
                  )}
                  {selectedVideoIsUrl && (
                    <span className="ml-1.5 rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      File upload only
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-[13px] text-muted-foreground">
                  Voiceovers and spoken claims, checked against the same policies.
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                disabled={!canAnalyzeAudio || selectedVideoIsUrl}
                checked={canAnalyzeAudio && !selectedVideoIsUrl && selectedVideoCreative.analyzeAudio}
                onChange={(event) => updateSelectedVideo({ analyzeAudio: event.target.checked })}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="relative h-[30px] w-[52px] shrink-0 rounded-full bg-[var(--track)] transition-[background,box-shadow] peer-checked:bg-[linear-gradient(90deg,#2f6bff,#6fa0ff)] peer-checked:shadow-[0_0_18px_rgba(76,141,255,0.55)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ring)] after:absolute after:left-[3px] after:top-[3px] after:h-6 after:w-6 after:rounded-full after:bg-[var(--knob)] after:shadow after:transition-[left] peer-checked:after:left-[25px]"
              />
            </label>
          </div>
        )}
      </div>
    );
  }

  function renderPlatformStep() {
    const counting = autoCountdown !== null;
    return (
      <section aria-labelledby="scan-step-2" className="lux-step-in mx-auto max-w-[760px]">
        <div className="mb-8 flex items-center gap-3.5">
          <button
            type="button"
            onClick={backToUploadStep}
            className="lux-ghost inline-flex h-11 items-center gap-2 rounded-xl pl-3.5 pr-[18px] text-sm font-medium"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            Cancel
          </button>
          {renderStepIndicator(2)}
        </div>

        <h2 id="scan-step-2" className="display-lg text-[clamp(2rem,3.4vw,2.75rem)]">
          Where will it run?
        </h2>
        <p className="mt-2.5 text-base leading-relaxed text-muted-foreground">
          {creatives.length > 1
            ? `One platform for all ${creatives.length} creatives, or pick one to set it on its own.`
            : 'Pick the platform you’re advertising on. Choose one target platform per creative.'}
        </p>

        {creatives.length > 1 && (
          <div role="radiogroup" aria-label="Which creatives the platform applies to" className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              role="radio"
              aria-checked={platformTarget === 'all'}
              onClick={() => setPlatformTarget('all')}
              className={`h-11 rounded-full border px-4 text-sm font-medium text-strong transition-colors ${
                platformTarget === 'all' ? 'border-[var(--fg-strong)] bg-[var(--sel)]' : 'border-[var(--input)] hover:bg-[var(--hover)]'
              }`}
            >
              All {creatives.length} creatives
            </button>
            {creatives.map((creative) => {
              const selected = platformTarget === creative.id;
              return (
                <button
                  key={creative.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setPlatformTarget(creative.id);
                    setPlatformCreativeId(creative.id);
                  }}
                  className={`inline-flex h-11 max-w-[240px] items-center gap-2 rounded-full border py-0 pl-1.5 pr-3.5 text-sm transition-colors ${
                    selected ? 'border-[var(--fg-strong)] bg-[var(--sel)] text-strong' : 'border-[var(--input)] text-foreground hover:bg-[var(--hover)]'
                  }`}
                >
                  {renderCreativeThumb(creative, 'chip')}
                  <span className="truncate">{creative.displayName}</span>
                  {renderPlatformLogo(creative.platforms[0], 18)}
                </button>
              );
            })}
          </div>
        )}

        <div role="radiogroup" aria-label="Target platform" className="mt-7 grid grid-cols-3 gap-3.5 sm:grid-cols-5">
          {PLATFORMS.map((platform) => {
            const checked = sharedPlatform === platform.value;
            return (
              <button
                key={platform.value}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={platform.label}
                title={platform.label}
                onClick={() => pickPlatform(platform.value)}
                className={`group flex aspect-square items-center justify-center rounded-3xl border-2 transition-[transform,box-shadow,background] duration-300 hover:-translate-y-[3px] ${
                  checked ? 'lux-selected' : 'border-[var(--glass-border)] bg-[var(--tile)]'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={platform.icon}
                  alt=""
                  className={`h-auto w-[44%] transition-[opacity,filter] duration-200 ${
                    checked ? 'opacity-100' : 'opacity-55 grayscale-[0.7] group-hover:opacity-100 group-hover:grayscale-0'
                  }`}
                />
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="mt-4 min-h-[22px] text-[15px] text-muted-foreground">
          {sharedPlatform
            ? `Checked against ${platformLabel(sharedPlatform)} ad policies.`
            : someHavePlatform
            ? 'Different platforms per creative.'
            : 'No platform picked yet.'}
        </p>

        {renderScanOptions()}

        {banner && <div className="mt-5">{renderBanner()}</div>}

        <div className="mt-7 flex items-stretch gap-2.5">
          <button
            type="button"
            onClick={() => setAutoAnalyzeRemembered(!autoAnalyze)}
            aria-pressed={autoAnalyze}
            aria-label="Auto-analyze: start the scan as soon as a platform is picked"
            title="Auto-analyze: start the scan as soon as a platform is picked"
            className={`flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-2xl transition-[box-shadow,background] duration-300 ${
              autoAnalyze ? 'lux-selected border-2 text-[#6f9bff]' : 'lux-ghost text-muted-foreground'
            }`}
          >
            <Zap className="h-[22px] w-[22px]" fill="currentColor" strokeWidth={0} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setAutoCountdown(null);
              handleAnalyze();
            }}
            disabled={analyzeDisabled}
            id="Philippians 4:13"
            className="lux-cta relative flex h-[58px] flex-1 items-center justify-center gap-2.5 overflow-hidden rounded-2xl text-[17px] font-semibold disabled:!transform-none"
          >
            {counting && (
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-[linear-gradient(90deg,rgba(76,141,255,0.25),rgba(76,141,255,0.45))]"
                style={{ animation: `lux-fill ${AUTO_ANALYZE_DELAY_SECONDS}s linear forwards` }}
              />
            )}
            <span className="relative">
              {counting
                ? `Starting in ${autoCountdown}…`
                : !allCreativesConfigured
                ? autoAnalyze
                  ? 'Pick a platform to start'
                  : 'Pick a platform'
                : creatives.length > 1
                ? 'Analyze Batch'
                : 'Analyze Ad'}
            </span>
            {allCreativesConfigured && <Play className="relative h-4 w-4" fill="currentColor" strokeWidth={0} aria-hidden="true" />}
          </button>

          {counting && (
            <button
              type="button"
              onClick={() => setAutoCountdown(null)}
              className="lux-ghost h-[58px] shrink-0 rounded-2xl px-[22px] text-[15px] font-medium"
            >
              Undo
            </button>
          )}
        </div>

        <p className="mt-3.5 text-sm text-muted-foreground tabular-nums">
          Scan cost:{' '}
          <strong className="font-medium text-strong">
            {totalCost} scan{totalCost === 1 ? '' : 's'}
          </strong>
          .{' '}
          {accountBlocked ? (
            <span className="font-semibold text-sev-high">Action required</span>
          ) : sharedQuotaBlocked ? (
            <span className="font-semibold text-sev-high">0 remaining (shared on this device or network)</span>
          ) : (
            <span>{scansRemaining} remaining.</span>
          )}{' '}
          {autoAnalyze && <span className="text-subtle">Auto-analyze is on.</span>}
        </p>
      </section>
    );
  }

  // --------------------------- Analyzing screen -----------------------------
  function renderAnalyzing() {
    const { label, detail } = splitProgress(progressText);
    const stage = scanStage(progressText);
    const batchItems = backgroundScan.batchItems ?? [];
    const isBatch = batchItems.length > 1;
    const previewCreative = creatives[0] ?? null;
    const minutes = Math.floor(elapsedSeconds / 60);
    const seconds = elapsedSeconds % 60;

    return (
      <section aria-labelledby="scan-running-title" className="lux-step-in">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div>
            <h2 id="scan-running-title" className="display-md text-[clamp(1.75rem,2.6vw,2.25rem)]">
              {isBatch ? 'Analyzing Your Batch...' : 'Analyzing Your Ad...'}
            </h2>
            <p className="mt-1.5 text-sm text-subtle tabular-nums" aria-label={`Elapsed ${elapsedSeconds} seconds`}>
              Elapsed {minutes}:{seconds < 10 ? '0' : ''}
              {seconds}
            </p>
          </div>
          {canCancel && (
            <button
              type="button"
              onClick={handleCancelAnalysis}
              className="lux-ghost h-11 shrink-0 rounded-xl px-[18px] text-sm font-medium"
            >
              Cancel
            </button>
          )}
        </div>

        <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
          {/* The creative under a scanning beam */}
          <div
            aria-hidden="true"
            className="relative mx-auto aspect-[9/16] w-full max-w-[220px] overflow-hidden rounded-[18px] bg-[var(--ink)] shadow-[0_0_0_1px_var(--border),0_40px_80px_-30px_var(--glow-1)]"
          >
            {previewCreative?.kind === 'video' ? (
              <video src={previewCreative.previewUrl} muted className="h-full w-full object-cover opacity-80" />
            ) : previewCreative?.previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewCreative.previewUrl} alt="" className="h-full w-full object-cover opacity-80" />
            ) : null}
            <span className="absolute inset-0 bg-[linear-gradient(rgba(143,180,255,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(143,180,255,0.08)_1px,transparent_1px)] bg-[size:22px_22px]" />
            <span className="absolute inset-x-0 h-[30%] bg-[linear-gradient(180deg,transparent,rgba(111,155,255,0.35),transparent)] motion-safe:animate-[lux-beam_2.4s_linear_infinite]" />
          </div>

          <div className="min-w-0">
            <ol className="space-y-3" aria-label="Scan progress">
              {SCAN_STAGES.map((name, index) => {
                const done = index < stage;
                const active = index === stage;
                return (
                  <li key={name} className="flex items-center gap-3">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        done
                          ? 'border-transparent bg-sev-low text-black motion-safe:animate-[lux-pop_0.4s_ease-out]'
                          : active
                          ? 'border-primary text-primary'
                          : 'border-[var(--input)] text-subtle'
                      }`}
                      aria-hidden="true"
                    >
                      {done ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      ) : active ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                    </span>
                    <span className={`text-[15px] ${done || active ? 'text-strong' : 'text-subtle'} ${active ? 'font-medium' : ''}`}>
                      {name}
                      <span className="sr-only">{done ? ' (done)' : active ? ' (in progress)' : ''}</span>
                    </span>
                  </li>
                );
              })}
            </ol>

            <div className="mt-6 grid grid-cols-5 gap-1.5" aria-hidden="true">
              {SCAN_STAGES.map((name, index) => (
                <span key={name} className="relative h-1.5 overflow-hidden rounded-full bg-[var(--track)]">
                  {index < stage && <span className="absolute inset-0 bg-[linear-gradient(90deg,#4c8dff,#9dbbff)]" />}
                  {index === stage && (
                    <span className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(143,180,255,0.9),transparent)] motion-safe:animate-[lux-shimmer_1.4s_ease-in-out_infinite]" />
                  )}
                </span>
              ))}
            </div>

            <p className="mt-5 text-[15px] font-medium text-strong" aria-live="polite">
              {label && <span className="text-muted-foreground">{label}: </span>}
              {detail}
            </p>

            {isBatch && (
              <ul className="mt-5 space-y-1.5" aria-label="Creatives in this batch">
                {batchItems.map((item) => (
                  <li key={item.creativeId} className="flex items-center gap-2.5 text-sm">
                    {item.status === 'processing' ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-label="Processing" />
                    ) : item.status === 'success' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-sev-low" aria-label="Complete" />
                    ) : item.status === 'error' ? (
                      <XCircle className="h-4 w-4 shrink-0 text-sev-high" aria-label="Failed" />
                    ) : (
                      <Pause
                        className={`h-4 w-4 shrink-0 ${item.status === 'cooldown' ? 'text-sev-medium' : 'text-subtle'}`}
                        aria-label={item.status === 'cooldown' ? 'Waiting for cooldown' : 'Queued'}
                      />
                    )}
                    <span className="text-subtle tabular-nums">#{item.batchPosition}</span>
                    <span className="truncate text-foreground">{item.fileName}</span>
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-6 max-w-lg text-[13px] leading-relaxed text-subtle">
              Your scan keeps running while you use other Mediacrater pages, and the Dashboard link shows when it’s done.
              Don’t refresh or close this tab until it finishes.
            </p>
            {!canCancel && (
              <p className="mt-1.5 text-[13px] text-subtle">Your scan is now running and can no longer be cancelled.</p>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ------------------------------- Results ----------------------------------
  function renderResults() {
    const first = visibleResults[0];
    const title = activeResultOption?.fileName ?? first?.fileName ?? 'Analysis Results';
    const previewImage = activeImageCreative?.previewUrl || null;
    const hasMedia = Boolean((activePlaybackSrc && first) || previewImage);

    return (
      <section aria-labelledby="results-title" className="lux-step-in">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">
              Analysis Results{first ? `, ${visibleResults.map((r) => platformLabel(r.platform)).join(', ')}` : ''}
            </p>
            <h2 id="results-title" className="display-md mt-1 truncate text-[clamp(1.6rem,2.4vw,2.25rem)]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetForNewScan}
            className="lux-cta inline-flex h-12 shrink-0 items-center gap-2 rounded-[14px] px-[22px] text-[15px] font-semibold"
          >
            <Plus className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
            New Scan
          </button>
        </div>

        {isBatchResult && (
          <>
            <div role="tablist" aria-label="Creatives in this batch" className="mt-[18px] flex gap-7 overflow-x-auto border-b border-border">
              {resultCreativeOptions.map((item) => {
                const selected = activeResultCreativeId === item.creativeId;
                return (
                  <button
                    key={item.creativeId}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedResultCreativeId(item.creativeId)}
                    className={`-mb-px flex h-11 shrink-0 items-center gap-1.5 border-b-2 text-[15px] font-medium transition-colors ${
                      selected ? 'border-[var(--fg-strong)] text-strong' : 'border-transparent text-subtle hover:text-foreground'
                    }`}
                  >
                    <span className="tabular-nums">#{item.batchPosition}</span> {item.fileName}
                    {item.status === 'success' ? (
                      <Check className="h-4 w-4 text-sev-low" aria-label="complete" />
                    ) : item.status === 'error' ? (
                      <X className="h-4 w-4 text-sev-high" aria-label="failed" />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-[13px] text-subtle">
              {backgroundScan.batchItems.filter((item) => item.status === 'success').length} of{' '}
              {backgroundScan.batchItems.length} creatives completed without errors.
            </p>
          </>
        )}

        {activeResultOption?.status === 'error' && (
          <div role="alert" className="mt-4 rounded-xl border border-border bg-[var(--high-glow)] px-4 py-3 text-sm text-foreground">
            {activeResultOption.error || 'One or more scans for this creative could not be completed.'}
          </div>
        )}

        <div className={`mt-6 grid gap-10 ${hasMedia ? 'lg:grid-cols-[280px_minmax(0,1fr)]' : ''}`}>
          {hasMedia && (
            <div className="mx-auto w-full max-w-[300px] lg:mx-0">
              {activePlaybackSrc && first ? (
                <VideoTimeline
                  key={first.scanId}
                  src={activePlaybackSrc}
                  violations={first.processedViolations}
                  onSelectViolation={(violationIndex) => focusViolation(first.scanId, violationIndex)}
                />
              ) : previewImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewImage}
                  alt={`Scanned creative: ${title}`}
                  className="w-full rounded-[18px] object-contain shadow-[0_0_0_1px_var(--border),0_40px_80px_-30px_var(--glow-1)]"
                />
              ) : null}
            </div>
          )}

          <div className="min-w-0 space-y-8">
            {visibleResults.map((r) => (
              <ViolationCarousel
                key={`${r.creativeId}:${r.platform}:${r.scanId}`}
                result={r}
                platformName={platformLabel(r.platform)}
                evidence={evidenceRef.current.get(r.scanId)}
                jump={carouselJump && carouselJump.scanId === r.scanId ? carouselJump : null}
                highlighted={highlightedViolation}
              />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="relative">
      {!isAnalyzing && !results && (step === 'platform' && creatives.length > 0 ? renderPlatformStep() : renderUploadStep())}
      {isAnalyzing && renderAnalyzing()}
      {results && !isAnalyzing && renderResults()}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Helpers for the analyzing screen. The stage names follow the progress
// messages the scan already publishes (publishScanProgress), so the ticks
// only move when the scan really moves.
// ----------------------------------------------------------------------------

const SCAN_STAGES = [
  'Preparing your creative',
  'Removing file metadata',
  'Uploading securely',
  'Checking against ad policies',
  'Preparing your results',
] as const;

function scanStage(text: string): number {
  const t = text.toLowerCase();
  if (t.includes('starting in')) return SCAN_STAGES.length; // between scans in a batch: this one is done
  if (t.includes('preparing results')) return 4;
  if (t.includes('analyzing against') || t.includes('queued at position')) return 3;
  if (t.includes('uploading')) return 2;
  if (t.includes('removing metadata')) return 1;
  return 0;
}

/** "Creative 2 of 3: uploading video (40%)..." -> label + detail. */
function splitProgress(text: string): { label: string | null; detail: string } {
  const match = /^((?:Creative \d+ of \d+)|(?:Your creative)): (.*)$/.exec(text);
  if (!match) return { label: null, detail: text };
  const detail = match[2];
  return { label: match[1], detail: detail.charAt(0).toUpperCase() + detail.slice(1) };
}

// ----------------------------------------------------------------------------
// Results: one violation at a time in a carousel.
//   - "2/3 violations" counter when there is more than one. With exactly one,
//     the risk level and platform show instead ("High Risk on Meta (FB/IG)").
//   - Moves to the next violation every second (AUTOPLAY_MS) and pauses while
//     the pointer is over it or keyboard focus is inside it. A pause button,
//     previous/next arrows and dots are always there; using them stops the
//     automatic scrolling. Reduced motion turns it off.
//   - A timeline marker click (VideoTimeline) jumps to that violation.
// ----------------------------------------------------------------------------

interface CarouselJump {
  scanId: string;
  violationIndex: number;
  nonce: number;
}

function ViolationCarousel({
  result,
  platformName,
  evidence,
  jump,
  highlighted,
}: {
  result: PlatformResult;
  platformName: string;
  evidence: EvidenceFrames | undefined;
  jump: CarouselJump | null;
  highlighted: string | null;
}) {
  // Visual findings first, then spoken-word findings, each keeping its index
  // in processedViolations (what the timeline and evidence frames use).
  const items = [
    ...result.processedViolations
      .map((violation, index) => ({ violation, index }))
      .filter(({ violation }) => !isAudioViolation(violation)),
    ...result.processedViolations
      .map((violation, index) => ({ violation, index }))
      .filter(({ violation }) => isAudioViolation(violation)),
  ];
  const count = items.length;
  const audioCount = items.filter(({ violation }) => isAudioViolation(violation)).length;

  const [current, setCurrent] = useState(0);
  const [auto, setAuto] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    try {
      setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
      setReduced(false);
    }
  }, []);

  useEffect(() => {
    if (count < 2 || !auto || hovered || reduced) return;
    const timer = window.setInterval(() => setCurrent((value) => (value + 1) % count), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [count, auto, hovered, reduced]);

  useEffect(() => {
    if (!jump) return;
    const position = items.findIndex(({ index }) => index === jump.violationIndex);
    if (position >= 0) {
      setCurrent(position);
      setAuto(false);
    }
  }, [jump?.nonce]);

  const index = Math.min(current, Math.max(0, count - 1));
  const go = (next: number) => {
    setCurrent(((next % count) + count) % count);
    setAuto(false);
  };

  const severityColor = (severity: string | undefined) => {
    const s = (severity || 'medium').toLowerCase();
    return s === 'high' ? 'var(--sev-high)' : s === 'low' ? 'var(--sev-low)' : 'var(--sev-medium)';
  };
  const severityGlow = (severity: string | undefined) => {
    const s = (severity || 'medium').toLowerCase();
    return s === 'high' ? 'var(--high-glow)' : s === 'low' ? 'var(--low-glow)' : 'var(--medium-glow)';
  };

  const riskColor =
    result.riskClass === 'confidence-low'
      ? 'var(--sev-high)'
      : result.riskClass === 'confidence-medium'
      ? 'var(--sev-medium)'
      : 'var(--sev-low)';

  return (
    <div>
      {result.scanNote && (
        <div className="mb-4 rounded-xl border border-border bg-[var(--medium-glow)] px-4 py-3 text-sm text-foreground">
          {result.scanNote}
        </div>
      )}
      {result.audioNote && (
        <div className="mb-4 rounded-xl border border-border bg-[var(--medium-glow)] px-4 py-3 text-sm text-foreground">
          <span className="font-semibold">Audio: </span>
          {result.audioNote}
        </div>
      )}

      {count === 0 ? (
        <div className="lux-glass relative overflow-hidden rounded-[22px] p-8 text-center">
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-10 h-16 w-16 -translate-x-1/2 rounded-full border-2 border-sev-low motion-safe:animate-[lux-ring_1.6s_ease-out_infinite]"
          />
          <span className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-sev-low text-black motion-safe:animate-[lux-pop_0.5s_ease-out]">
            <Check className="h-8 w-8" strokeWidth={3} aria-hidden="true" />
          </span>
          <p className="mt-5 text-xl font-medium text-strong">No violations detected for this platform!</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {platformName}
            {result.audioRequested && !result.audioNote ? '. No audio violations detected either.' : '.'} Platforms
            still make the final call when you upload.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              {count > 1 ? (
                <p aria-live="polite" className="inline-flex items-center gap-2 text-[15px] font-medium text-strong tabular-nums">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full transition-colors"
                    style={{
                      background: severityColor(items[index].violation.severity),
                      boxShadow: `0 0 10px ${severityColor(items[index].violation.severity)}`,
                    }}
                  />
                  {index + 1}/{count} violations
                </p>
              ) : (
                <p className="inline-flex items-center gap-2 text-[15px] font-medium" style={{ color: riskColor }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M6 1 11.5 11H.5Z" fill="currentColor" />
                  </svg>
                  {result.riskLevel} on {platformName}
                </p>
              )}
              <h3 className="mt-1.5 text-[clamp(1.2rem,1.8vw,1.5rem)] font-medium leading-snug tracking-[-0.02em] text-strong">
                <span className="motion-safe:animate-[lux-pop_0.5s_ease-out] inline-block">{count}</span>{' '}
                {count === 1 ? 'thing' : 'things'} to fix
                {count > 1 ? ` on ${platformName}` : ''}
                {audioCount > 0 ? `, ${audioCount} in the audio` : ''}.
              </h3>
            </div>
            {count > 1 && (
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => setAuto((value) => !value)}
                  aria-label={auto ? 'Pause auto-scroll' : 'Resume auto-scroll'}
                  className="lux-ghost flex h-11 w-11 items-center justify-center rounded-xl"
                >
                  {auto ? (
                    <Pause className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => go(index - 1)}
                  aria-label="Previous violation"
                  className="lux-ghost flex h-11 w-11 items-center justify-center rounded-xl"
                >
                  <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => go(index + 1)}
                  aria-label="Next violation"
                  className="lux-ghost flex h-11 w-11 items-center justify-center rounded-xl"
                >
                  <ChevronRight className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="Violations"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setHovered(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHovered(false);
            }}
            className="relative mt-[18px] overflow-hidden rounded-[22px]"
          >
            <div
              className="flex transition-transform duration-[450ms] ease-[cubic-bezier(0.22,0.8,0.24,1)]"
              style={{ transform: `translateX(-${index * 100}%)` }}
            >
              {items.map(({ violation, index: violationIndex }, position) => {
                const isCurrent = position === index;
                const audio = isAudioViolation(violation);
                const color = severityColor(violation.severity);
                const location = violation.timestamps?.length
                  ? violation.timestamps.join(', ')
                  : violation.frames?.length
                  ? `Frames ${violation.frames.join(', ')}`
                  : null;
                const isHighlighted = highlighted === `${result.scanId}:${violationIndex}`;
                return (
                  <article
                    key={`${violationIndex}`}
                    id={violationDomId(result.scanId, violationIndex)}
                    role="group"
                    aria-roledescription="slide"
                    aria-label={`${position + 1} of ${count}: ${violation.type || 'Violation'}`}
                    aria-hidden={!isCurrent}
                    className={`lux-glass w-full shrink-0 rounded-[22px] px-[30px] py-7 ${isHighlighted ? 'ring-2 ring-primary' : ''}`}
                    style={{
                      background: `radial-gradient(90% 70% at 0% 0%, ${severityGlow(violation.severity)}, transparent 60%), var(--glass)`,
                      visibility: isCurrent ? 'visible' : 'hidden',
                      transition: isCurrent ? 'visibility 0s' : 'visibility 0s linear 0.45s',
                    }}
                  >
                    <p className="flex items-center gap-2 text-sm font-medium capitalize" style={{ color }}>
                      {audio && <Mic className="h-[15px] w-[15px]" aria-hidden="true" />}
                      <span>
                        {(violation.severity || 'medium').toLowerCase()} risk
                        {(audio || location) && (
                          <span className="font-normal normal-case text-subtle">
                            {audio ? ', audio' : ''}
                            {location ? `, ${location}` : ''}
                          </span>
                        )}
                      </span>
                    </p>
                    <h4 className="mt-2 text-2xl font-medium tracking-[-0.02em] text-strong">
                      {violation.type || 'Other'}
                    </h4>
                    {violation.reason && (
                      <p
                        className="mt-3.5 border-l-[3px] pl-3.5 text-[17px] leading-relaxed text-strong"
                        style={{ borderLeftColor: color }}
                      >
                        {violation.reason}
                      </p>
                    )}
                    {!audio && (
                      <div className="mt-4">
                        <ViolationFrames violation={violation} evidence={evidence} />
                      </div>
                    )}
                    {violation.suggestedFix && (
                      <div className="mt-[18px] rounded-2xl border border-[var(--fix-line)] bg-[var(--fix-bg)] px-5 py-4">
                        <p className="text-[13px] font-medium text-[var(--fix-fg)]">Suggested fix</p>
                        <p className="mt-1 text-[15px] leading-relaxed text-foreground">{violation.suggestedFix}</p>
                        {violation.editingWorkaround && (
                          <details className="mt-2.5">
                            <summary className="cursor-pointer text-sm font-medium text-[var(--fix-fg)]">
                              Can&apos;t reshoot? Try these editing fixes instead
                            </summary>
                            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                              {violation.editingWorkaround}
                            </p>
                          </details>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>

          {count > 1 && (
            <div className="mt-2 flex justify-center gap-0.5">
              {items.map(({ violation, index: violationIndex }, position) => (
                <button
                  key={violationIndex}
                  type="button"
                  onClick={() => go(position)}
                  aria-label={`Show violation ${position + 1}: ${violation.type || 'Violation'}`}
                  aria-current={position === index}
                  className="flex h-7 w-8 items-center justify-center"
                >
                  <span
                    aria-hidden="true"
                    className={`block h-1.5 rounded-full transition-[width,background] duration-300 ${
                      position === index ? 'w-[22px] bg-[var(--fg-strong)]' : 'w-1.5 bg-[var(--input)]'
                    }`}
                  />
                </button>
              ))}
            </div>
          )}

          {result.audioRequested && audioCount === 0 && !result.audioNote && (
            <p className="mt-3 flex items-center gap-2 text-sm text-sev-low">
              <Check className="h-4 w-4" aria-hidden="true" /> No audio violations detected.
            </p>
          )}
        </>
      )}
    </div>
  );
}
