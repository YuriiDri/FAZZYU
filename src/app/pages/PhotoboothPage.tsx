import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Camera,
  Download,
  Trash2,
  Sparkles,
  X,
  Maximize2,
  Minimize2,
  Eye,
  QrCode,
  Upload,
  RotateCcw,
  KeyRound,
  FlipHorizontal2,
  Mail,
  ImagePlus,
  Images,
  Loader2,
  Pencil,
} from "lucide-react";
import { Rnd } from "react-rnd";
import jsQR from "jsqr";
import { toPng } from "html-to-image";
import { toast } from "sonner";
import { useAppData, supabase } from "@/app/context/AppDataContext";
import {
  PHOTOBOOTH_PRESETS,
  PHOTOBOOTH_FILTERS,
  getPresetById,
  getFilterById,
  isShortShareCode,
  hydratePayloadFromDbRow,
  decodePhotoboothQR,
  encodePhotoboothCode,
  type PhotoboothQRPayload,
  type PhotoboothFilterId,
} from "@/app/utils/photoboothThemes";

// Import your custom flower widget image
import imgWidgetFlower from "@/imports/widget-flower.jpg";

type Sticker = {
  id: string;
  type: "text" | "emoji" | "badge";
  content: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type SwapSlotTarget = "leftPolaroid" | "rightPolaroid" | "scrapbookCard" | null;

type LightboxState = {
  src: string;
  filename: string;
  isStrip?: boolean;
};

function isExternalHttpUrl(url?: string | null): boolean {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

function getCorsAttr(url?: string | null): "anonymous" | undefined {
  return isExternalHttpUrl(url) ? "anonymous" : undefined;
}

/**
 * Queries the existing `photobooth_qr_code` table safely across
 * lowercase / snake_case / quoted PascalCase column conventions.
 */
async function fetchPhotoboothRowByShareCode(
  rawCode: string
): Promise<Record<string, unknown> | null> {
  const normalized = rawCode.trim().toUpperCase();
  const columnCandidates = ["sharecode", "share_code", "ShareCode"];

  for (const col of columnCandidates) {
    const { data, error } = await supabase
      .from("photobooth_qr_code")
      .select("*")
      .ilike(col, normalized)
      .maybeSingle();

    if (!error) {
      return (data as Record<string, unknown>) ?? null;
    }

    // 42703 = undefined column in PostgreSQL; try next naming convention
    if (error.code !== "42703") {
      throw error;
    }
  }

  return null;
}

/**
 * Fetches external http(s) images inside the capture stage using CORS reload
 * and temporarily replaces their src with same-origin data URLs so html-to-image
 * never fails on a non-CORS cached response.
 */
async function inlineExternalImagesForCapture(
  rootEl: HTMLElement
): Promise<{ restore: () => void; skippedCount: number }> {
  const imgs = Array.from(rootEl.querySelectorAll("img"));
  const restores: (() => void)[] = [];
  let skippedCount = 0;

  await Promise.all(
    imgs.map(async (img) => {
      const currentSrc = img.getAttribute("src") || "";
      if (!currentSrc || !isExternalHttpUrl(currentSrc)) return;
      if (img.closest('[data-capture-ignore="true"]')) return;

      const prevSrc = img.getAttribute("src");
      const prevCrossOrigin = img.getAttribute("crossorigin");

      try {
        let blob: Blob | null = null;
        try {
          const res = await fetch(currentSrc, {
            mode: "cors",
            cache: "reload",
          });
          if (res.ok) blob = await res.blob();
        } catch {
          const res2 = await fetch(currentSrc, { mode: "cors" });
          if (res2.ok) blob = await res2.blob();
        }

        if (!blob) {
          throw new Error("Empty image response");
        }

        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === "string") resolve(reader.result);
            else reject(new Error("Could not encode image"));
          };
          reader.onerror = () => reject(new Error("FileReader failed"));
          reader.readAsDataURL(blob!);
        });

        img.removeAttribute("crossorigin");
        img.setAttribute("src", dataUrl);
        await img.decode().catch(() => {});

        restores.push(() => {
          if (prevCrossOrigin !== null) {
            img.setAttribute("crossorigin", prevCrossOrigin);
          }
          if (prevSrc !== null) {
            img.setAttribute("src", prevSrc);
          }
        });
      } catch (err) {
        skippedCount += 1;
        console.warn(
          "Skipping external image blocked by CORS during capture:",
          currentSrc,
          err
        );
        const prevIgnore = img.getAttribute("data-capture-ignore");
        img.setAttribute("data-capture-ignore", "true");
        restores.push(() => {
          if (prevIgnore === null) img.removeAttribute("data-capture-ignore");
          else img.setAttribute("data-capture-ignore", prevIgnore);
        });
      }
    })
  );

  return {
    restore: () => {
      for (const fn of restores) fn();
    },
    skippedCount,
  };
}

/**
 * Draws a live `<video>` element onto an offscreen canvas using exact
 * CSS `object-cover` math, mirror orientation, and active color filter.
 */
function captureVideoFrameDataUrl(
  video: HTMLVideoElement,
  targetWidth: number,
  targetHeight: number,
  isMirrored: boolean,
  cssFilter: string
): string | null {
  if (
    video.readyState < 2 ||
    !video.videoWidth ||
    !video.videoHeight ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {
    return null;
  }

  const dpr = Math.min(window.devicePixelRatio || 2, 2);
  const maxEdge = 1920;
  const rawW = Math.round(targetWidth * dpr);
  const rawH = Math.round(targetHeight * dpr);
  const clampRatio = Math.min(1, maxEdge / Math.max(rawW, rawH));

  const outW = Math.max(1, Math.round(rawW * clampRatio));
  const outH = Math.max(1, Math.round(rawH * clampRatio));

  const offCanvas = document.createElement("canvas");
  offCanvas.width = outW;
  offCanvas.height = outH;
  const ctx = offCanvas.getContext("2d");
  if (!ctx) return null;

  const vidAspect = video.videoWidth / video.videoHeight;
  const boxAspect = targetWidth / targetHeight;

  let sx = 0;
  let sy = 0;
  let sw = video.videoWidth;
  let sh = video.videoHeight;

  if (vidAspect > boxAspect) {
    sw = video.videoHeight * boxAspect;
    sx = (video.videoWidth - sw) / 2;
  } else {
    sh = video.videoWidth / boxAspect;
    sy = (video.videoHeight - sh) / 2;
  }

  ctx.save();
  if (typeof ctx.filter === "string" && cssFilter && cssFilter !== "none") {
    ctx.filter = cssFilter;
  }
  if (isMirrored) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
  ctx.restore();

  return offCanvas.toDataURL("image/png");
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (isExternalHttpUrl(src)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxAspect = dw / Math.max(1, dh);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgAspect > boxAspect) {
    sw = img.naturalHeight * boxAspect;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxAspect;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

/**
 * Decorative sage-green vine sprig (inline SVG so capture always works offline/CORS-free)
 */
function VineSprig({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 90 140"
      className={`w-12 h-20 sm:w-14 sm:h-22 lg:w-16 lg:h-24 pointer-events-none select-none opacity-85 ${
        flip ? "-scale-x-100" : ""
      }`}
      fill="none"
    >
      <path
        d="M8 0 C18 32, 34 62, 52 98 C60 114, 64 126, 66 138"
        stroke="#6d8263"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <ellipse cx="22" cy="24" rx="13" ry="6.5" transform="rotate(-28 22 24)" fill="#7d9870" />
      <ellipse cx="14" cy="44" rx="12" ry="6" transform="rotate(34 14 44)" fill="#667f5a" />
      <ellipse cx="38" cy="54" rx="13" ry="6.5" transform="rotate(-22 38 54)" fill="#89a47b" />
      <ellipse cx="30" cy="76" rx="12" ry="6" transform="rotate(32 30 76)" fill="#728d65" />
      <ellipse cx="54" cy="88" rx="12" ry="5.8" transform="rotate(-26 54 88)" fill="#859f77" />
      <ellipse cx="48" cy="110" rx="11" ry="5.2" transform="rotate(28 48 110)" fill="#6b845e" />
      <ellipse cx="67" cy="126" rx="9" ry="4.5" transform="rotate(-15 67 126)" fill="#90ab82" />
    </svg>
  );
}

/**
 * Miniature wooden clothespin shown clipped to the twine garland
 */
function Clothespin() {
  return (
    <div className="w-2.5 h-6 sm:w-3 sm:h-[26px] rounded-[2px] bg-gradient-to-b from-[#d8b184] via-[#c39562] to-[#9b7143] border border-[#6e4b28]/60 shadow-md flex flex-col items-center justify-center z-20 pointer-events-none">
      <div className="w-full h-[2px] bg-[#6e4b28]/70 my-[1px]" />
    </div>
  );
}

export default function PhotoboothPage() {
  const { logPhotoboothActivity } = useAppData();

  const [hasPermission, setHasPermission] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Camera Window Controls
  const [isMirrored, setIsMirrored] = useState(true);
  const [activeFilterId, setActiveFilterId] =
    useState<PhotoboothFilterId>("original");
  const [isCapturing, setIsCapturing] = useState(false);
  const [isGeneratingStrip, setIsGeneratingStrip] = useState(false);

  // Active Custom Photobooth Theme (loaded via QR Scanner, Short Code, or URL)
  const [customTheme, setCustomTheme] = useState<PhotoboothQRPayload | null>(
    null
  );

  // Local Recipient-Editable Slots for Cozy Polaroid / Scrapbook Layout
  const [leftPolaroidSrc, setLeftPolaroidSrc] = useState<string>("");
  const [rightPolaroidSrc, setRightPolaroidSrc] = useState<string>("");
  const [leftPolaroidCaption, setLeftPolaroidCaption] = useState<string>("");
  const [rightPolaroidCaption, setRightPolaroidCaption] = useState<string>("");
  const [scrapbookImgSrc, setScrapbookImgSrc] = useState<string>("");

  // Modals: Envelope Letter, Swap Slot Photo, QR Scanner, Lightbox
  const [isLetterOpen, setIsLetterOpen] = useState(false);
  const [swapTarget, setSwapTarget] = useState<SwapSlotTarget>(null);
  const [tempCaption, setTempCaption] = useState("");
  const slotUploadRef = useRef<HTMLInputElement>(null);

  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [pastedCode, setPastedCode] = useState("");
  const [isLookingUpCode, setIsLookingUpCode] = useState(false);
  const scannerVideoRef = useRef<HTMLVideoElement>(null);
  const qrFileInputRef = useRef<HTMLInputElement>(null);
  const isResolvingRef = useRef(false);

  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const [currentTime, setCurrentTime] = useState(new Date());
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== "undefined" ? window.innerWidth : 1200,
    vh: typeof window !== "undefined" ? window.innerHeight - 72 : 800,
  }));

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setViewport({
        vw: window.innerWidth,
        vh: window.innerHeight - 72,
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const captureFrameRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  const activePreset = getPresetById(
    customTheme?.presetId ?? PHOTOBOOTH_PRESETS[0].id
  );
  const activeFilter = getFilterById(activeFilterId);
  const isCozyLayout = activePreset.layoutVariant === "cozy-polaroid";
  const activeLocation =
    customTheme?.locationLabel?.trim() ||
    activePreset.defaultLocation ||
    "Parañaque City";

  const resolvedLeftPolaroid =
    leftPolaroidSrc ||
    customTheme?.leftPolaroidUrl ||
    activePreset.defaultLeftPolaroidUrl ||
    "";
  const resolvedRightPolaroid =
    rightPolaroidSrc ||
    customTheme?.rightPolaroidUrl ||
    activePreset.defaultRightPolaroidUrl ||
    "";
  const resolvedLeftCaption =
    leftPolaroidCaption ||
    customTheme?.leftCaption ||
    activePreset.defaultPolaroidCaptions?.[0] ||
    "us forever ♡";
  const resolvedRightCaption =
    rightPolaroidCaption ||
    customTheme?.rightCaption ||
    activePreset.defaultPolaroidCaptions?.[1] ||
    "my favorite day ✿";
  const resolvedScrapbookImg =
    scrapbookImgSrc ||
    customTheme?.scrapbookImageUrl ||
    activePreset.defaultScrapbookImageUrl ||
    imgWidgetFlower;
  const resolvedScrapbookTitle =
    customTheme?.scrapbookTitle ||
    activePreset.defaultScrapbookTitle ||
    "Our Little Note";
  const resolvedScrapbookText =
    customTheme?.scrapbookText ||
    customTheme?.subtitle ||
    activePreset.defaultScrapbookText ||
    "A keepsake filled with warm memories from Yuri's Craft.";
  const resolvedEnvelopeLetter =
    customTheme?.envelopeLetter ||
    activePreset.defaultEnvelopeLetter ||
    "Thank you for opening this little QR gift photobooth. Capture your favorite moments and keep them forever! ♡";

  async function handleStartPhotobooth() {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: false,
      });
      setStream(mediaStream);
      setHasPermission(true);
      logPhotoboothActivity(customTheme?.shareCode);
      toast.success("Camera connected securely.");
    } catch (err) {
      console.error(err);
      toast.error("Camera access denied or unavailable.");
    }
  }

  useEffect(() => {
    if (hasPermission && stream && videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [hasPermission, stream, isFullscreen, isCozyLayout]);

  useEffect(() => {
    return () => {
      if (stream) stream.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  // Apply decoded QR, short-code DB row, or pasted code payload to the Photobooth
  const applyScannedTheme = useCallback(
    (payload: PhotoboothQRPayload) => {
      const preset = getPresetById(payload.presetId);
      setCustomTheme(payload);
      setPastedCode("");
      setIsScannerOpen(false);

      // Reset local slot overrides so the newly unlocked theme's photos load in
      setLeftPolaroidSrc("");
      setRightPolaroidSrc("");
      setScrapbookImgSrc("");
      setLeftPolaroidCaption(
        payload.leftCaption || preset.defaultPolaroidCaptions?.[0] || ""
      );
      setRightPolaroidCaption(
        payload.rightCaption || preset.defaultPolaroidCaptions?.[1] || ""
      );

      // Activate theme default camera filter
      setActiveFilterId(
        payload.filterId || preset.defaultFilterId || "original"
      );

      logPhotoboothActivity(
        payload.shareCode || encodePhotoboothCode(payload)
      );

      if (payload.autoStickers) {
        const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
        const vh = typeof window !== "undefined" ? window.innerHeight - 72 : 800;
        const now = Date.now();
        const isCozy = preset.layoutVariant === "cozy-polaroid";
        const isMobile = vw < 1024;
        const boardW = Math.min(Math.max(320, vw - 32), 980);
        const boardLeft = Math.max(16, Math.round((vw - boardW) / 2));

        const themedStickers: Sticker[] = [
          {
            id: `stk-qr-1-${now}`,
            type: "emoji",
            content: preset.stickers[0] ?? "🌸",
            x: isCozy && !isMobile ? boardLeft + 244 : Math.max(20, vw * 0.16),
            y: isCozy && !isMobile ? 168 : Math.max(24, vh * 0.14),
            width: 56,
            height: 56,
          },
          {
            id: `stk-qr-2-${now}`,
            type: "emoji",
            content: preset.stickers[1] ?? "✨",
            x:
              isCozy && !isMobile
                ? boardLeft + boardW - 42
                : Math.min(vw - 88, vw * 0.78),
            y: isCozy && !isMobile ? 168 : Math.max(24, vh * 0.14),
            width: 56,
            height: 56,
          },
          {
            id: `stk-qr-3-${now}`,
            type: "badge",
            content: preset.defaultBadge,
            x:
              isCozy && !isMobile
                ? boardLeft + 36
                : Math.max(20, Math.min(vw - 190, vw * 0.62)),
            y:
              isCozy && !isMobile
                ? Math.max(260, Math.min(vh - 148, 502))
                : Math.max(100, Math.min(vh - 210, vh * 0.66)),
            width: 172,
            height: 42,
          },
        ];
        setStickers(themedStickers);
      }

      toast.success(`Custom Photobooth activated: ${preset.name}!`);
    },
    [logPhotoboothActivity]
  );

  // Unified resolver: short Supabase lookup code OR direct link URL OR legacy Base64/JSON
  const resolvePhotoboothCode = useCallback(
    async (rawInput: string, silentOnMiss = false): Promise<boolean> => {
      if (isResolvingRef.current) return false;
      let candidate = rawInput.trim();
      if (!candidate) return false;

      // Support scanning a full URL containing ?code=FAZZYU-PB-XXXXXX
      if (/^https?:\/\//i.test(candidate)) {
        try {
          const parsedUrl = new URL(candidate);
          const codeParam =
            parsedUrl.searchParams.get("code") ||
            parsedUrl.searchParams.get("pb");
          if (codeParam) {
            candidate = codeParam.trim();
          }
        } catch {
          // Leave candidate as-is
        }
      }

      // 1. Short DB lookup code (e.g. FAZZYU-PB-7K4M9Q)
      if (isShortShareCode(candidate)) {
        isResolvingRef.current = true;
        setIsLookingUpCode(true);
        try {
          const row = await fetchPhotoboothRowByShareCode(candidate);
          if (!row) {
            if (!silentOnMiss) {
              toast.error(
                `Code "${candidate.toUpperCase()}" was not found. Please check and try again.`
              );
            }
            return false;
          }
          const hydrated = hydratePayloadFromDbRow(row);
          if (!hydrated) {
            if (!silentOnMiss) {
              toast.error("That photobooth record is incomplete.");
            }
            return false;
          }
          applyScannedTheme(hydrated);
          return true;
        } catch (err) {
          console.error("Supabase photobooth lookup failed:", err);
          if (!silentOnMiss) {
            toast.error("Could not load photobooth code. Please try again.");
          }
          return false;
        } finally {
          setIsLookingUpCode(false);
          isResolvingRef.current = false;
        }
      }

      // 2. Fallback: Legacy Base64 ("FAZZYU-...") or legacy JSON payload
      const decoded = decodePhotoboothQR(candidate);
      if (decoded) {
        applyScannedTheme(decoded);
        return true;
      }

      if (!silentOnMiss) {
        toast.error("Invalid photobooth code. Please check and try again.");
      }
      return false;
    },
    [applyScannedTheme]
  );

  // Auto-unlock if opened via QR URL link (e.g., /photobooth?code=FAZZYU-PB-XXXXXX)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get("code") || params.get("pb");
    if (urlCode) {
      resolvePhotoboothCode(urlCode, false);
    }
  }, [resolvePhotoboothCode]);

  async function handleApplyPastedCode() {
    if (!pastedCode.trim()) {
      toast.error("Please paste a photobooth code first.");
      return;
    }
    await resolvePhotoboothCode(pastedCode, false);
  }

  // Live Camera QR Scanning Loop when Scanner Modal is Open
  useEffect(() => {
    if (!isScannerOpen) return;

    let activeStream: MediaStream | null = stream;
    let ownsStream = false;
    let animFrameId = 0;
    let cancelled = false;
    const scanCanvas = document.createElement("canvas");
    const scanCtx = scanCanvas.getContext("2d", { willReadFrequently: true });

    async function setupScanner() {
      try {
        if (!activeStream) {
          activeStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
            audio: false,
          });
          ownsStream = true;
        }
        if (cancelled) {
          if (ownsStream && activeStream) {
            activeStream.getTracks().forEach((t) => t.stop());
          }
          return;
        }
        if (scannerVideoRef.current && activeStream) {
          scannerVideoRef.current.srcObject = activeStream;
          await scannerVideoRef.current.play().catch(() => {});
        }
        tickScan();
      } catch {
        // User can still paste code or upload QR image if camera is unavailable
      }
    }

    function tickScan() {
      if (cancelled) return;
      const vid = scannerVideoRef.current;
      if (
        vid &&
        vid.readyState === vid.HAVE_ENOUGH_DATA &&
        scanCtx &&
        !isResolvingRef.current
      ) {
        const targetWidth = Math.min(640, vid.videoWidth);
        const scaleRatio = targetWidth / vid.videoWidth;
        scanCanvas.width = targetWidth;
        scanCanvas.height = Math.floor(vid.videoHeight * scaleRatio);

        scanCtx.drawImage(vid, 0, 0, scanCanvas.width, scanCanvas.height);
        const imgData = scanCtx.getImageData(
          0,
          0,
          scanCanvas.width,
          scanCanvas.height
        );
        const code = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: "attemptBoth",
        });

        if (code && code.data) {
          resolvePhotoboothCode(code.data, true).then((matched) => {
            if (!matched && !cancelled) {
              animFrameId = requestAnimationFrame(tickScan);
            }
          });
          return;
        }
      }
      animFrameId = requestAnimationFrame(tickScan);
    }

    setupScanner();

    return () => {
      cancelled = true;
      cancelAnimationFrame(animFrameId);
      if (ownsStream && activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [isScannerOpen, stream, resolvePhotoboothCode]);

  // Decode QR from Uploaded PNG/JPG File
  function handleQrImageUpload(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: "attemptBoth",
        });

        if (!code || !code.data) {
          toast.error("No QR code detected in that image.");
          return;
        }

        await resolvePhotoboothCode(code.data, false);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    if (qrFileInputRef.current) qrFileInputRef.current.value = "";
  }

  function triggerShutterFlash() {
    const flash = document.createElement("div");
    flash.className =
      "fixed inset-0 bg-white z-[9999] opacity-0 pointer-events-none transition-opacity duration-75";
    document.body.appendChild(flash);
    setTimeout(() => (flash.style.opacity = "1"), 0);
    setTimeout(() => {
      flash.style.opacity = "0";
      setTimeout(() => {
        if (document.body.contains(flash)) document.body.removeChild(flash);
      }, 100);
    }, 75);
  }

  /**
   * Whole-Page Hybrid DOM Capture using html-to-image `toPng()`
   * - Inlines external images via CORS reload fetch -> data URL first so
   *   previously cached non-CORS images never taint the canvas.
   * - Excludes live `<video>` elements during `toPng()` while displaying the
   *   filtered/mirrored snapshot frame `<img>`.
   * - Checks computed `display: none` so Tailwind responsive classes like
   *   `hidden md:flex` and `hidden sm:inline` are kept when visible.
   */
  async function handleCapture() {
    if (!videoRef.current || !containerRef.current || isCapturing) return;

    const video = videoRef.current;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      toast.error(
        "Camera feed is not ready yet. Make sure Picture-in-Picture is closed and try again."
      );
      return;
    }

    setIsCapturing(true);
    let skippedImages = 0;

    try {
      let dataUrl = "";

      if (isFullscreen) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const frameUrl = captureVideoFrameDataUrl(
          video,
          w,
          h,
          isMirrored,
          activeFilter.cssFilter
        );
        if (!frameUrl) {
          throw new Error("Video frame not ready.");
        }

        const scale = Math.min(window.devicePixelRatio || 2, 2);
        const canvas = document.createElement("canvas");
        canvas.width = w * scale;
        canvas.height = h * scale;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable.");
        ctx.scale(scale, scale);

        const frameImg = await loadImageElement(frameUrl);
        ctx.drawImage(frameImg, 0, 0, w, h);

        if (customTheme) {
          ctx.save();
          ctx.strokeStyle = activePreset.accentHex;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.roundRect(12, 12, w - 24, h - 24, 24);
          ctx.stroke();
          ctx.restore();
        }

        if (customTheme && bannerRef.current) {
          const bRect = bannerRef.current.getBoundingClientRect();
          if (bRect.width > 0 && bRect.height > 0) {
            ctx.save();
            ctx.fillStyle = activePreset.windowBgHex;
            ctx.strokeStyle = activePreset.accentHex;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(bRect.left, bRect.top, bRect.width, bRect.height, 16);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = activePreset.accentLightHex;
            ctx.font = "bold 17px Georgia, serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            const titleY = customTheme.subtitle
              ? bRect.top + bRect.height * 0.38
              : bRect.top + bRect.height * 0.5;
            ctx.fillText(
              customTheme.title || activePreset.name,
              bRect.left + bRect.width / 2,
              titleY
            );
            if (customTheme.subtitle) {
              ctx.fillStyle = "rgba(255,255,255,0.82)";
              ctx.font = "11px sans-serif";
              ctx.fillText(
                customTheme.subtitle,
                bRect.left + bRect.width / 2,
                bRect.top + bRect.height * 0.72
              );
            }
            ctx.restore();
          }
        }

        stickers.forEach((stk) => {
          const el = document.getElementById(stk.id);
          if (!el) return;
          const sRect = el.getBoundingClientRect();
          ctx.save();
          if (stk.type === "badge") {
            ctx.fillStyle = activePreset.windowBgHex;
            ctx.strokeStyle = activePreset.accentHex;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(sRect.left, sRect.top, sRect.width, sRect.height, 10);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#ffffff";
            ctx.font = "600 12px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(
              stk.content,
              sRect.left + sRect.width / 2,
              sRect.top + sRect.height / 2
            );
          } else {
            ctx.font = `${Math.max(24, sRect.height * 0.72)}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(
              stk.content,
              sRect.left + sRect.width / 2,
              sRect.top + sRect.height / 2
            );
          }
          ctx.restore();
        });

        dataUrl = canvas.toDataURL("image/png");
      } else {
        const stageEl = containerRef.current;
        const videoBoxEl = videoContainerRef.current;
        const snapshotImg = captureFrameRef.current;

        if (!videoBoxEl || !snapshotImg) {
          throw new Error("Camera stage not ready.");
        }

        const boxRect = videoBoxEl.getBoundingClientRect();
        const frameUrl = captureVideoFrameDataUrl(
          video,
          boxRect.width,
          boxRect.height,
          isMirrored,
          activeFilter.cssFilter
        );
        if (!frameUrl) {
          throw new Error("Camera feed not ready yet.");
        }

        // Convert external images (Supabase Storage URLs, etc.) to data URLs
        const { restore: restoreExternalImgs, skippedCount } =
          await inlineExternalImagesForCapture(stageEl);
        skippedImages = skippedCount;

        // Inject crisp snapshot <img> and hide live <video>
        snapshotImg.src = frameUrl;
        snapshotImg.classList.remove("hidden");
        video.style.visibility = "hidden";

        try {
          await snapshotImg.decode().catch(() => {});
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r))
          );

          const stageRect = stageEl.getBoundingClientRect();
          const captureOptions = {
            width: Math.round(stageRect.width),
            height: Math.round(stageRect.height),
            pixelRatio: Math.min(window.devicePixelRatio || 1.5, 2),
            cacheBust: false,
            backgroundColor: activePreset.glowOuter,
            filter: (node: HTMLElement | Node) => {
              if (
                node instanceof HTMLVideoElement ||
                (node instanceof HTMLElement && node.tagName === "VIDEO")
              ) {
                return false;
              }
              if (
                node instanceof HTMLElement &&
                node.dataset?.captureIgnore === "true"
              ) {
                return false;
              }
              if (
                node instanceof HTMLElement &&
                window.getComputedStyle(node).display === "none"
              ) {
                return false;
              }
              return true;
            },
          };

          try {
            dataUrl = await toPng(stageEl, captureOptions);
          } catch (fontErr) {
            console.warn("Retrying capture with skipFonts:", fontErr);
            dataUrl = await toPng(stageEl, {
              ...captureOptions,
              skipFonts: true,
            });
          }
        } finally {
          video.style.visibility = "";
          snapshotImg.classList.add("hidden");
          snapshotImg.removeAttribute("src");
          restoreExternalImgs();
        }
      }

      triggerShutterFlash();
      setPhotos((prev) => [dataUrl, ...prev]);

      if (skippedImages > 0) {
        toast.warning(
          `Captured! (${skippedImages} external image${
            skippedImages > 1 ? "s were" : " was"
          } skipped due to CORS—upload locally to include.)`
        );
      } else {
        toast.success("Full photobooth composition captured!");
      }
    } catch (err: any) {
      console.error("Capture error:", err);
      toast.error(
        err?.message
          ? `Capture failed: ${err.message}`
          : "Failed to capture composition. If using an external image link, try uploading it locally."
      );
    } finally {
      setIsCapturing(false);
    }
  }

  /**
   * Builds a themed vertical photo strip collage from up to the latest 4 snapshots.
   */
  async function handleExportStrip() {
    if (photos.length === 0) {
      toast.info("Take at least 1 snapshot first to create a photo strip!");
      return;
    }
    if (isGeneratingStrip) return;

    setIsGeneratingStrip(true);
    const toastId = toast.loading("Building your photo strip...");
    try {
      const stripPhotos = photos.slice(0, 4).reverse();
      const loadedImages = await Promise.all(
        stripPhotos.map((src) => loadImageElement(src))
      );

      const firstRatio =
        loadedImages[0].naturalWidth /
        Math.max(1, loadedImages[0].naturalHeight);
      const frameW = 720;
      const frameH = Math.round(
        Math.min(540, Math.max(360, frameW / Math.max(1.2, firstRatio)))
      );

      const padX = 48;
      const headerH = 110;
      const footerH = 106;
      const gap = 26;
      const totalW = frameW + padX * 2;
      const totalH =
        headerH +
        loadedImages.length * frameH +
        Math.max(0, loadedImages.length - 1) * gap +
        footerH;

      const canvas = document.createElement("canvas");
      canvas.width = totalW;
      canvas.height = totalH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");

      const bgGrad = ctx.createLinearGradient(0, 0, 0, totalH);
      bgGrad.addColorStop(0, activePreset.titleBarHex);
      bgGrad.addColorStop(0.5, activePreset.windowBgHex);
      bgGrad.addColorStop(1, activePreset.glowOuter);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, totalW, totalH);

      ctx.strokeStyle = activePreset.accentHex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(14, 14, totalW - 28, totalH - 28, 28);
      ctx.stroke();

      ctx.fillStyle = activePreset.accentLightHex;
      ctx.font = "bold 30px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const stripTitle =
        customTheme?.title || activePreset.defaultBadge || "Yuri's Craft";
      ctx.fillText(stripTitle, totalW / 2, 54, totalW - 96);

      ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
      ctx.font = "500 16px sans-serif";
      ctx.fillText(
        customTheme?.subtitle || activePreset.name,
        totalW / 2,
        84,
        totalW - 96
      );

      let curY = headerH;
      for (let i = 0; i < loadedImages.length; i++) {
        const img = loadedImages[i];
        ctx.fillStyle = isCozyLayout ? "#faf3e8" : "rgba(255,255,255,0.92)";
        ctx.beginPath();
        ctx.roundRect(padX - 8, curY - 8, frameW + 16, frameH + 16, 18);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(padX, curY, frameW, frameH, 12);
        ctx.clip();
        drawImageCover(ctx, img, padX, curY, frameW, frameH);
        ctx.restore();

        curY += frameH + gap;
      }

      const dateStr = currentTime.toLocaleDateString("en-US", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "short",
        day: "numeric",
      });

      ctx.fillStyle = activePreset.accentLightHex;
      ctx.font = "italic 18px Georgia, serif";
      ctx.fillText(`${dateStr} • ${activeLocation}`, totalW / 2, totalH - 64);

      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.font = "600 13px sans-serif";
      ctx.fillText("FAZZYU CREATIONS • YURI'S CRAFT", totalW / 2, totalH - 36);

      const stripUrl = canvas.toDataURL("image/png");
      toast.dismiss(toastId);
      setLightbox({
        src: stripUrl,
        filename: "fazzyu-photobooth-strip.png",
        isStrip: true,
      });
      toast.success(`Photo strip ready (${loadedImages.length} frames)!`);
    } catch (err) {
      console.error("Strip export error:", err);
      toast.dismiss(toastId);
      toast.error("Could not generate photo strip.");
    } finally {
      setIsGeneratingStrip(false);
    }
  }

  function handleOpenSwapModal(target: Exclude<SwapSlotTarget, null>) {
    setSwapTarget(target);
    if (target === "leftPolaroid") setTempCaption(resolvedLeftCaption);
    else if (target === "rightPolaroid") setTempCaption(resolvedRightCaption);
    else setTempCaption("");
  }

  function handleApplySlotPhoto(url: string) {
    if (!swapTarget) return;
    if (swapTarget === "leftPolaroid") {
      setLeftPolaroidSrc(url);
      if (tempCaption.trim()) setLeftPolaroidCaption(tempCaption.trim());
    } else if (swapTarget === "rightPolaroid") {
      setRightPolaroidSrc(url);
      if (tempCaption.trim()) setRightPolaroidCaption(tempCaption.trim());
    } else {
      setScrapbookImgSrc(url);
    }
    toast.success("Photo updated!");
    setSwapTarget(null);
  }

  function handleLocalSlotUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handleApplySlotPhoto(reader.result);
      }
    };
    reader.readAsDataURL(files[0]);
    if (slotUploadRef.current) slotUploadRef.current.value = "";
  }

  function handleSaveCaptionOnly() {
    if (!swapTarget || swapTarget === "scrapbookCard") return;
    if (swapTarget === "leftPolaroid") {
      setLeftPolaroidCaption(tempCaption.trim());
    } else if (swapTarget === "rightPolaroid") {
      setRightPolaroidCaption(tempCaption.trim());
    }
    toast.success("Caption updated!");
    setSwapTarget(null);
  }

  function handleResetSlotPhoto() {
    if (!swapTarget) return;
    if (swapTarget === "leftPolaroid") {
      setLeftPolaroidSrc("");
      setLeftPolaroidCaption("");
    } else if (swapTarget === "rightPolaroid") {
      setRightPolaroidSrc("");
      setRightPolaroidCaption("");
    } else {
      setScrapbookImgSrc("");
    }
    toast.info("Reset to default photo.");
    setSwapTarget(null);
  }

  function handleAddSticker(content: string, type: "text" | "emoji" | "badge") {
    const w = type === "badge" ? 175 : 72;
    const h = type === "badge" ? 44 : 72;
    const maxX = Math.max(16, viewport.vw - w - 16);
    const maxY = Math.max(16, viewport.vh - h - 160);

    const newSticker: Sticker = {
      id: `stk-${Date.now()}`,
      type,
      content,
      x: Math.min(Math.max(16, viewport.vw / 2 - w / 2), maxX),
      y: Math.min(Math.max(16, viewport.vh / 2 - h / 2), maxY),
      width: w,
      height: h,
    };
    setStickers((prev) => [...prev, newSticker]);
  }

  function handleDeletePhoto(indexToDelete: number) {
    setPhotos((prev) => prev.filter((_, i) => i !== indexToDelete));
    toast.success("Photo removed from filmstrip.");
  }

  function handleResetTheme() {
    setCustomTheme(null);
    setLeftPolaroidSrc("");
    setRightPolaroidSrc("");
    setLeftPolaroidCaption("");
    setRightPolaroidCaption("");
    setScrapbookImgSrc("");
    setActiveFilterId("original");
    toast.info("Reset to default Fazzyu Photobooth theme.");
  }

  const timeString = currentTime.toLocaleTimeString("en-US", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  const dateString = currentTime.toLocaleDateString("en-US", {
    timeZone: "Asia/Manila",
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  // Unified pinboard geometry (sidebar stays visible down to 768px tablet/split-screen)
  const { vw, vh } = viewport;
  const isMobileView = vw < 1024;
  const isCompactView = vw < 768; // only collapse sidebar into clock pill below 768px
  const cozyBoardWidth = Math.min(Math.max(320, vw - 32), 980);
  const cozyBoardLeft = Math.max(16, Math.round((vw - cozyBoardWidth) / 2));
  const cozyLeftColW = isMobileView ? 190 : 244;
  const cozyColGap = isMobileView ? 16 : 20;
  const cozyWidgetTop = isMobileView ? 164 : 186;
  const cozyWidgetLeft = Math.min(
    cozyBoardLeft,
    Math.max(16, Math.round(Math.min(48, vw * 0.03)))
  );
  const cozyTrioWidth = Math.min(
    Math.max(280, vw - 24),
    isMobileView ? 540 : 660
  );
  const cozyTrioHalf = Math.round(cozyTrioWidth / 2);

  let initialWidth: number;
  let initialHeight: number;
  let initialX: number;
  let initialY: number;

  if (isCozyLayout) {
    if (isCompactView) {
      // Very narrow / phone width: camera sits below the garland + compact clock pill
      const topSafe = 172;
      const bottomSafe = 152;
      const availH = Math.max(240, vh - topSafe - bottomSafe);
      initialWidth = Math.min(vw * 0.94, vw - 32, 620);
      initialHeight = Math.min(availH, 420);
      initialX = Math.max(8, (vw - initialWidth) / 2);
      initialY = topSafe + Math.max(0, (availH - initialHeight) / 2);
    } else {
      const topReserve = cozyWidgetTop;
      const bottomReserve = isMobileView ? 156 : 104;
      const minLeft = cozyWidgetLeft + cozyLeftColW + cozyColGap;
      const maxAvailableW = Math.max(280, vw - minLeft - 64);
      const usableH = Math.max(240, vh - topReserve - bottomReserve);
      initialWidth = Math.min(maxAvailableW, 716);
      initialHeight = Math.min(usableH, isMobileView ? 420 : 455);
      // Center under the hanging Polaroids without colliding with left widgets
      initialX = Math.max(minLeft, Math.round((vw - initialWidth) / 2));
      initialY = topReserve;
    }
  } else {
    const topSafe = isCompactView
      ? customTheme
        ? 124
        : 52
      : customTheme
      ? isMobileView
        ? 88
        : 96
      : 16;
    const bottomSafe = isMobileView ? 156 : 112;
    const availH = Math.max(240, vh - topSafe - bottomSafe);
    const minLeft = isCompactView
      ? 8
      : cozyWidgetLeft + cozyLeftColW + cozyColGap;
    initialWidth = isCompactView
      ? Math.min(vw * 0.92, vw - 32, 720)
      : Math.min(Math.max(280, vw - minLeft - 64), 720);
    initialHeight = isMobileView
      ? Math.min(availH, 440)
      : Math.min(vh * 0.58, 510);
    initialX = isCompactView
      ? Math.max(8, (vw - initialWidth) / 2)
      : Math.max(minLeft, Math.round((vw - initialWidth) / 2));
    initialY = isMobileView
      ? topSafe + Math.max(0, (availH - initialHeight) / 2)
      : Math.max(topSafe, (vh - initialHeight) / 2 - 16);
  }

  // Keep camera window synced when browser resizes or layout variant changes
  const [camRect, setCamRect] = useState({
    x: initialX,
    y: initialY,
    width: initialWidth,
    height: initialHeight,
  });

  useEffect(() => {
    setCamRect({
      x: initialX,
      y: initialY,
      width: initialWidth,
      height: initialHeight,
    });
  }, [initialX, initialY, initialWidth, initialHeight]);

  return (
    <div
      ref={containerRef}
      className="bg-[#1E1518] min-h-[calc(100vh-72px)] min-h-[calc(100dvh-72px)] overflow-hidden relative font-sans text-white select-none flex flex-col"
    >
      {/* Magic Board Ambient Background */}
      <div
        className="absolute inset-0 pointer-events-none z-0 opacity-90 transition-all duration-500"
        style={{
          background: isCozyLayout
            ? "radial-gradient(circle at 50% 18%, rgba(132, 91, 68, 0.42) 0%, rgba(44, 29, 22, 0.96) 58%, rgba(25, 16, 12, 1) 100%)"
            : `radial-gradient(circle at 50% 50%, ${activePreset.glowInner} 0%, ${activePreset.glowOuter} 100%)`,
        }}
      />

      {/* Subtle warm dot texture in Cozy Polaroid mode */}
      {isCozyLayout && (
        <div
          className="absolute inset-0 pointer-events-none z-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(rgba(245, 227, 211, 0.35) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />
      )}

      {/* Custom QR/Code Theme Screen Frame Border */}
      {customTheme && (
        <div
          className="absolute inset-2 sm:inset-3 rounded-[20px] sm:rounded-[24px] pointer-events-none z-10 transition-all duration-500"
          style={{
            border: `2px solid ${activePreset.accentHex}`,
            boxShadow: `inset 0 0 40px ${activePreset.glowInner}`,
          }}
        />
      )}

      <div className="relative z-10 w-full flex-1 flex flex-col items-center justify-center p-3 sm:p-6 overflow-hidden">
        {!hasPermission ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#140e11] border border-white/25 rounded-[20px] p-6 sm:p-10 max-w-md w-full text-center shadow-[0_10px_40px_rgba(209,126,165,0.2)] mx-auto"
          >
            <div
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center mx-auto mb-5 sm:mb-6"
              style={{ backgroundColor: `${activePreset.accentHex}33` }}
            >
              <Camera
                className="w-7 h-7 sm:w-8 sm:h-8"
                style={{ color: activePreset.accentHex }}
              />
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl mb-2.5 sm:mb-3">
              Magic Photobooth
            </h1>
            <p className="text-white/70 text-xs sm:text-sm mb-6 leading-relaxed font-sans">
              We need access to your camera to start the photobooth. All photos stay securely on your device and are never uploaded to any server.
            </p>

            {customTheme && (
              <div
                className="mb-5 px-4 py-2.5 rounded-[12px] text-xs font-medium border break-words"
                style={{
                  backgroundColor: activePreset.windowBgHex,
                  borderColor: activePreset.accentHex,
                  color: activePreset.accentLightHex,
                }}
              >
                Custom Theme Ready:{" "}
                <strong>{customTheme.title || activePreset.name}</strong>
              </div>
            )}

            <div className="flex flex-col gap-3">
              <button
                onClick={handleStartPhotobooth}
                className="text-white font-medium px-6 sm:px-8 py-3 rounded-full transition-colors w-full cursor-pointer shadow-[0_4px_20px_rgba(209,126,165,0.4)] text-sm hover:opacity-90"
                style={{ backgroundColor: activePreset.accentHex }}
              >
                Allow Camera Access
              </button>
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="bg-white/10 hover:bg-white/20 border border-white/20 text-white font-medium px-5 sm:px-6 py-2.5 rounded-full transition-colors w-full cursor-pointer flex items-center justify-center gap-2 text-xs"
              >
                <QrCode
                  className="w-4 h-4 flex-shrink-0"
                  style={{ color: activePreset.accentLightHex }}
                />
                Scan QR / Enter Photobooth Code
              </button>
            </div>
          </motion.div>
        ) : (
          <div className="relative w-full h-full flex-1 flex flex-col">
            {/* ── COZY POLAROID TOP GARLAND (Unified centered trio + symmetrical fairy-light twine) ── */}
            {!isFullscreen && isCozyLayout && (
              <div className="absolute top-0 left-0 right-0 h-[126px] lg:h-[180px] pointer-events-none z-20 overflow-visible">
                {/* Symmetrical Curved Twine String + Glowing Fairy Bulbs */}
                <svg
                  viewBox="0 0 1200 70"
                  preserveAspectRatio="none"
                  className="absolute top-0 left-0 w-full h-[64px] lg:h-[70px]"
                >
                  <path
                    d="M -20 14 Q 600 58, 1220 14"
                    stroke="#b78e66"
                    strokeWidth="2.6"
                    fill="none"
                    strokeLinecap="round"
                  />
                  {[
                    [104, 22],
                    [228, 28],
                    [352, 32],
                    [476, 35],
                    [600, 36],
                    [724, 35],
                    [848, 32],
                    [972, 28],
                    [1096, 22],
                  ].map(([cx, cy], idx) => (
                    <g key={idx}>
                      <circle
                        cx={cx}
                        cy={cy + 7}
                        r="12"
                        fill="rgba(255, 224, 150, 0.25)"
                      />
                      <circle cx={cx} cy={cy + 7} r="4.8" fill="#ffe7a8" />
                      <line
                        x1={cx}
                        y1={cy}
                        x2={cx}
                        y2={cy + 3}
                        stroke="#7a5837"
                        strokeWidth="1.5"
                      />
                    </g>
                  ))}
                </svg>

                {/* Sage-Green Hanging Vine Sprigs framed closer to the pinboard */}
                <div className="absolute top-0 left-0 sm:left-4 lg:left-[calc(50%-485px)]">
                  <VineSprig />
                </div>
                <div className="absolute top-0 right-0 sm:right-4 lg:right-[calc(50%-485px)]">
                  <VineSprig flip />
                </div>

                {/* Unified Centered Hanging Trio (explicit pixel offset so html-to-image won't collapse mx-auto) */}
                <div
                  style={{
                    left: "50%",
                    width: `${cozyTrioWidth}px`,
                    marginLeft: `-${cozyTrioHalf}px`,
                  }}
                  className="absolute top-[12px] lg:top-[14px] px-3 sm:px-6 flex items-start justify-between pointer-events-none"
                >
                  {/* Left Swappable Hanging Polaroid */}
                  <div className="flex flex-col items-center pointer-events-auto">
                    <Clothespin />
                    <button
                      type="button"
                      onClick={() => handleOpenSwapModal("leftPolaroid")}
                      title="Click to swap photo or edit caption"
                      className="-mt-1.5 w-[74px] sm:w-[92px] lg:w-[116px] bg-[#fcf6ed] text-[#3e2b21] p-1 sm:p-1.5 pb-3.5 sm:pb-4 lg:pb-5 rounded-[4px] shadow-[0_12px_28px_rgba(0,0,0,0.55)] -rotate-[4deg] hover:rotate-0 hover:scale-105 transition-transform cursor-pointer group relative"
                    >
                      <div className="w-full aspect-square rounded-[2px] overflow-hidden bg-gradient-to-br from-[#8f6045] via-[#6b4430] to-[#3f261a] relative">
                        {resolvedLeftPolaroid ? (
                          <img
                            src={resolvedLeftPolaroid}
                            alt={resolvedLeftCaption}
                            crossOrigin={getCorsAttr(resolvedLeftPolaroid)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-[#f5e3d3]/75 gap-0.5">
                            <ImagePlus className="w-4 h-4 lg:w-5 lg:h-5" />
                            <span className="text-[8px] lg:text-[10px]">
                              Add photo
                            </span>
                          </div>
                        )}
                        <div
                          data-capture-ignore="true"
                          className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                        >
                          <Pencil className="w-4 h-4 text-white" />
                        </div>
                      </div>
                      <p className="mt-1 font-serif italic text-[8px] sm:text-[9px] lg:text-[10.5px] text-center truncate px-0.5 leading-tight">
                        {resolvedLeftCaption}
                      </p>
                    </button>
                  </div>

                  {/* Center Hanging Interactive Envelope + Title Banner */}
                  <div className="mt-[6px] lg:mt-[8px] flex flex-col items-center pointer-events-auto">
                    <Clothespin />
                    <button
                      type="button"
                      onClick={() => setIsLetterOpen(true)}
                      className="-mt-1.5 relative group cursor-pointer transition-transform hover:scale-105 active:scale-95"
                      title="Open dedication letter"
                    >
                      <div className="w-[74px] h-[50px] sm:w-[90px] sm:h-[60px] lg:w-[112px] lg:h-[72px] rounded-[6px] bg-[#f7ecdb] border border-[#c8a882] shadow-[0_12px_26px_rgba(0,0,0,0.45)] relative overflow-hidden flex items-center justify-center">
                        <svg
                          viewBox="0 0 120 80"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          <path
                            d="M0 0 L60 44 L120 0"
                            fill="#eddac0"
                            stroke="#c8a882"
                            strokeWidth="1.5"
                          />
                          <path
                            d="M0 80 L46 38 M120 80 L74 38"
                            stroke="#d6ba96"
                            strokeWidth="1.2"
                          />
                        </svg>
                        <span className="relative z-10 mt-2 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#b8505e] text-white text-[10px] sm:text-xs flex items-center justify-center shadow">
                          ♥
                        </span>
                      </div>
                      <span
                        data-capture-ignore="true"
                        className="block mt-1 px-2 py-0.5 rounded-full bg-[#2e1f19]/90 border border-[#c99267]/60 text-[#f5e3d3] text-[9px] sm:text-[10px] font-medium whitespace-nowrap shadow mx-auto w-fit"
                      >
                        Click me! 💌
                      </span>
                    </button>

                    {customTheme && !isMobileView && (
                      <div
                        ref={bannerRef}
                        className="mt-1 px-4 py-1 rounded-full border shadow-md max-w-[300px] text-center"
                        style={{
                          backgroundColor: activePreset.windowBgHex,
                          borderColor: activePreset.accentHex,
                        }}
                      >
                        <p
                          className="font-serif text-xs font-bold truncate"
                          style={{ color: activePreset.accentLightHex }}
                        >
                          {customTheme.title || activePreset.name}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Right Swappable Hanging Polaroid */}
                  <div className="flex flex-col items-center pointer-events-auto">
                    <Clothespin />
                    <button
                      type="button"
                      onClick={() => handleOpenSwapModal("rightPolaroid")}
                      title="Click to swap photo or edit caption"
                      className="-mt-1.5 w-[74px] sm:w-[92px] lg:w-[116px] bg-[#fcf6ed] text-[#3e2b21] p-1 sm:p-1.5 pb-3.5 sm:pb-4 lg:pb-5 rounded-[4px] shadow-[0_12px_28px_rgba(0,0,0,0.55)] rotate-[4deg] hover:rotate-0 hover:scale-105 transition-transform cursor-pointer group relative"
                    >
                      <div className="w-full aspect-square rounded-[2px] overflow-hidden bg-gradient-to-br from-[#647a5e] via-[#4a5c44] to-[#2d3828] relative">
                        {resolvedRightPolaroid ? (
                          <img
                            src={resolvedRightPolaroid}
                            alt={resolvedRightCaption}
                            crossOrigin={getCorsAttr(resolvedRightPolaroid)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-[#f5e3d3]/75 gap-0.5">
                            <ImagePlus className="w-4 h-4 lg:w-5 lg:h-5" />
                            <span className="text-[8px] lg:text-[10px]">
                              Add photo
                            </span>
                          </div>
                        )}
                        <div
                          data-capture-ignore="true"
                          className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                        >
                          <Pencil className="w-4 h-4 text-white" />
                        </div>
                      </div>
                      <p className="mt-1 font-serif italic text-[8px] sm:text-[9px] lg:text-[10.5px] text-center truncate px-0.5 leading-tight">
                        {resolvedRightCaption}
                      </p>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Classic Custom Theme Dedication Banner ── */}
            <AnimatePresence>
              {customTheme && (!isCozyLayout || isFullscreen) && (
                <motion.div
                  ref={bannerRef}
                  initial={{ opacity: 0, y: -16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -16 }}
                  className="self-center mt-0.5 sm:mt-1 mb-2 z-40 px-4 sm:px-6 py-2 sm:py-2.5 rounded-[16px] backdrop-blur-md text-center shadow-xl max-w-[92vw] sm:max-w-md pointer-events-none"
                  style={{
                    backgroundColor: activePreset.windowBgHex,
                    border: `1.5px solid ${activePreset.accentHex}`,
                  }}
                >
                  <p
                    className="font-serif text-sm sm:text-lg font-bold leading-tight break-words"
                    style={{ color: activePreset.accentLightHex }}
                  >
                    {customTheme.title || activePreset.name}
                  </p>
                  {customTheme.subtitle && (
                    <p className="font-sans text-[11px] text-white/80 mt-0.5 break-words">
                      {customTheme.subtitle}
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Compact Clock Pill (shown only below 768px so time never disappears) ── */}
            {!isFullscreen && (
              <div
                className={`absolute left-1/2 -translate-x-1/2 md:hidden z-20 max-w-[calc(100vw-24px)] px-3.5 py-1.5 rounded-full backdrop-blur-md border shadow-lg pointer-events-none flex items-center gap-2 ${
                  isCozyLayout
                    ? "top-[132px]"
                    : customTheme
                    ? "top-[82px]"
                    : "top-2"
                }`}
                style={{
                  backgroundColor: isCozyLayout
                    ? "rgba(46, 31, 25, 0.9)"
                    : "rgba(42, 30, 35, 0.88)",
                  borderColor:
                    customTheme || isCozyLayout
                      ? activePreset.accentHex
                      : "rgba(255,255,255,0.15)",
                }}
              >
                <span
                  className="font-serif text-sm font-bold leading-none whitespace-nowrap flex-shrink-0"
                  style={{ color: activePreset.accentLightHex }}
                >
                  {timeString}
                </span>
                <span className="text-[10px] text-white/75 font-medium truncate min-w-0">
                  {dateString} • {activeLocation}
                </span>
              </div>
            )}

            {/* ── Left Widgets (Clock + Scrapbook / Flower Card, visible from 768px up) ── */}
            {!isFullscreen && (
              <div
                style={
                  isCozyLayout
                    ? {
                        left: `${cozyWidgetLeft}px`,
                        top: `${cozyWidgetTop}px`,
                        width: `${cozyLeftColW}px`,
                      }
                    : undefined
                }
                className={`absolute hidden md:flex flex-col gap-3 z-20 select-none ${
                  isCozyLayout ? "" : "left-4 top-4 w-[190px] lg:w-[258px]"
                }`}
              >
                {/* Clock & Date Card */}
                <div
                  className="w-full backdrop-blur-md border rounded-[18px] p-3 lg:p-4 shadow-2xl flex flex-col justify-center transition-colors pointer-events-none"
                  style={{
                    backgroundColor: isCozyLayout
                      ? "rgba(46, 31, 25, 0.88)"
                      : "rgba(42, 30, 35, 0.85)",
                    borderColor:
                      customTheme || isCozyLayout
                        ? activePreset.accentHex
                        : "rgba(255,255,255,0.1)",
                  }}
                >
                  <div
                    className="font-serif text-[24px] lg:text-[32px] font-bold leading-none tracking-tight transition-colors"
                    style={{ color: activePreset.accentLightHex }}
                  >
                    {timeString}
                  </div>
                  <div className="font-sans text-[11px] lg:text-xs text-white/75 mt-1.5 lg:mt-2 font-medium leading-snug break-words">
                    {dateString} • {activeLocation}
                  </div>
                </div>

                {/* Scrapbook Card (Cozy Polaroid) vs Aesthetic Flower Card (Classic) */}
                {isCozyLayout ? (
                  <div
                    className="w-full rounded-[18px] overflow-hidden border shadow-2xl flex flex-col transition-colors"
                    style={{
                      backgroundColor: "rgba(247, 236, 219, 0.96)",
                      borderColor: activePreset.accentHex,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenSwapModal("scrapbookCard")}
                      className="w-full h-[96px] lg:h-[120px] overflow-hidden relative group cursor-pointer bg-[#3b261d]"
                      title="Click to swap scrapbook image"
                    >
                      <img
                        src={resolvedScrapbookImg}
                        alt={resolvedScrapbookTitle}
                        crossOrigin={getCorsAttr(resolvedScrapbookImg)}
                        className="w-full h-full object-cover"
                      />
                      <div
                        data-capture-ignore="true"
                        className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white text-xs font-medium"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Change Photo
                      </div>
                    </button>
                    <div className="p-2.5 lg:p-3 text-[#3a261c]">
                      <p className="font-serif text-xs lg:text-sm font-bold leading-tight truncate">
                        {resolvedScrapbookTitle}
                      </p>
                      <p className="font-sans text-[10px] lg:text-[11px] leading-relaxed text-[#5e4233] mt-1 line-clamp-3">
                        {resolvedScrapbookText}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div
                    className="w-full h-[140px] lg:h-[170px] rounded-[20px] overflow-hidden border shadow-2xl transition-colors pointer-events-none"
                    style={{
                      borderColor: customTheme
                        ? activePreset.accentHex
                        : "rgba(255,255,255,0.1)",
                    }}
                  >
                    <img
                      src={imgWidgetFlower}
                      alt="Custom aesthetic flower"
                      className="w-full h-full object-cover filter brightness-95"
                    />
                  </div>
                )}
              </div>
            )}

            {/* ── Magic Board & Scan QR / Code Toggle Buttons (Ignored in Capture) ── */}
            <div
              data-capture-ignore="true"
              className={`absolute left-3 right-3 sm:left-4 sm:right-auto z-40 flex flex-wrap items-center justify-center sm:justify-start gap-2 transition-all ${
                isFullscreen
                  ? "bottom-[88px] sm:bottom-24 lg:bottom-6"
                  : "bottom-[88px] sm:bottom-[104px] lg:bottom-6"
              }`}
            >
              <button
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className="flex items-center gap-2 px-3.5 sm:px-5 py-2.5 sm:py-3 bg-[#140e11]/90 hover:bg-[#1a1116] border rounded-full shadow-[0_4px_20px_rgba(0,0,0,0.45)] transition-all cursor-pointer"
                style={{ borderColor: `${activePreset.accentHex}88` }}
              >
                <Sparkles
                  className="w-4 h-4 animate-pulse flex-shrink-0"
                  style={{ color: activePreset.accentHex }}
                />
                <span className="font-sans text-xs sm:text-sm font-medium text-white">
                  Magic Board
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="flex items-center gap-2 px-3.5 sm:px-5 py-2.5 sm:py-3 bg-[#140e11]/90 hover:bg-[#1a1116] border border-white/25 rounded-full shadow-[0_4px_20px_rgba(0,0,0,0.4)] transition-all cursor-pointer"
              >
                <QrCode
                  className="w-4 h-4 flex-shrink-0"
                  style={{ color: activePreset.accentLightHex }}
                />
                <span className="font-sans text-xs sm:text-sm font-medium text-white">
                  Scan QR / Code
                </span>
              </button>
            </div>

            {/* ── Popup Magic Board Menu Drawer ── */}
            <AnimatePresence>
              {isMenuOpen && (
                <motion.div
                  data-capture-ignore="true"
                  initial={{ opacity: 0, y: 20, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 20, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className={`absolute left-3 right-3 sm:right-auto sm:left-4 w-auto sm:w-[264px] bg-[#140e11]/95 backdrop-blur-md border border-white/20 rounded-[16px] p-4 flex flex-col gap-3 z-50 shadow-2xl ${
                    isFullscreen
                      ? "bottom-[142px] sm:bottom-36 lg:bottom-20"
                      : "bottom-[142px] sm:bottom-[158px] lg:bottom-20"
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <h3 className="font-serif text-[15px] text-white flex items-center gap-2">
                      <Sparkles
                        className="w-4 h-4"
                        style={{ color: activePreset.accentHex }}
                      />{" "}
                      Stickers & Designs
                    </h3>
                    <button
                      onClick={() => setIsMenuOpen(false)}
                      className="text-white/60 hover:text-white cursor-pointer p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[10px] text-white/50">
                    Tip: Click the × button or double-click any sticker to remove it.
                  </p>

                  <div className="flex flex-col gap-1.5">
                    <span
                      className="text-[10px] uppercase tracking-wider font-bold"
                      style={{ color: activePreset.accentHex }}
                    >
                      Decorations
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {Array.from(
                        new Set([
                          ...activePreset.stickers,
                          "🌸",
                          "💖",
                          "🎀",
                          "✨",
                          "🧸",
                          "☕",
                          "🌿",
                          "💌",
                        ])
                      )
                        .slice(0, 8)
                        .map((emoji, i) => (
                          <button
                            key={i}
                            onClick={() => handleAddSticker(emoji, "emoji")}
                            className="h-9 bg-white/5 hover:bg-white/10 border border-white/10 rounded-[8px] text-base flex items-center justify-center transition-colors cursor-pointer"
                          >
                            {emoji}
                          </button>
                        ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span
                      className="text-[10px] uppercase tracking-wider font-bold"
                      style={{ color: activePreset.accentHex }}
                    >
                      Badges
                    </span>
                    <button
                      onClick={() =>
                        handleAddSticker(activePreset.defaultBadge, "badge")
                      }
                      className="px-3 py-2 bg-white/10 hover:bg-white/15 border border-white/20 rounded-[8px] text-xs text-white text-left transition-colors cursor-pointer"
                    >
                      + {activePreset.defaultBadge}
                    </button>
                    <button
                      onClick={() =>
                        handleAddSticker("Made with Love ✨", "badge")
                      }
                      className="px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-[8px] text-xs text-white/80 text-left transition-colors cursor-pointer"
                    >
                      + Made with Love ✨
                    </button>
                  </div>

                  {customTheme && (
                    <button
                      onClick={handleResetTheme}
                      className="text-xs text-[#E8A0BE] hover:text-white pt-2 border-t border-white/10 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset Custom Theme
                    </button>
                  )}

                  {stickers.length > 0 && (
                    <button
                      onClick={() => setStickers([])}
                      className="text-xs text-red-400 hover:text-red-300 pt-2 border-t border-white/10 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Clear All Stickers
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Spawned Resizable & Deletable Stickers (`cancel` stops drag from eating X click) ── */}
            {stickers.map((stk) => (
              <Rnd
                key={stk.id}
                default={{
                  x: stk.x,
                  y: stk.y,
                  width: stk.width,
                  height: stk.height,
                }}
                cancel=".sticker-delete-btn"
                bounds="parent"
                className="flex items-center justify-center z-50 cursor-grab active:cursor-grabbing group/stk"
              >
                <div
                  id={stk.id}
                  onDoubleClick={() =>
                    setStickers((prev) => prev.filter((s) => s.id !== stk.id))
                  }
                  title="Double-click or tap × to delete"
                  className={`relative w-full h-full flex items-center justify-center select-none ${
                    stk.type === "badge"
                      ? "border rounded-[12px] px-3 shadow-lg text-xs font-medium text-white whitespace-nowrap"
                      : "text-4xl sm:text-5xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
                  }`}
                  style={
                    stk.type === "badge"
                      ? {
                          backgroundColor: activePreset.windowBgHex,
                          borderColor: activePreset.accentHex,
                        }
                      : undefined
                  }
                >
                  {stk.content}
                  <button
                    data-capture-ignore="true"
                    type="button"
                    aria-label="Remove sticker"
                    onMouseDown={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setStickers((prev) =>
                        prev.filter((s) => s.id !== stk.id)
                      );
                    }}
                    className="sticker-delete-btn absolute -top-2.5 -right-2.5 z-20 w-6 h-6 rounded-full bg-[#140e11]/95 hover:bg-red-600 text-white border border-white/40 flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover/stk:opacity-100 sm:focus:opacity-100 transition-opacity cursor-pointer shadow-md"
                  >
                    <X className="w-3.5 h-3.5 pointer-events-none" />
                  </button>
                </div>
              </Rnd>
            ))}

            {/* ── Camera Window (Fullscreen OR Draggable macOS-style Window) ── */}
            {isFullscreen ? (
              <div
                className="fixed inset-0 w-screen h-[100dvh] bg-black z-30 flex flex-col"
                onDoubleClick={() => setIsFullscreen(false)}
              >
                <div className="relative flex-1 w-full h-full overflow-hidden">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    disablePictureInPicture
                    disableRemotePlayback
                    className={`absolute inset-0 w-full h-full object-cover transition-transform ${
                      isMirrored ? "scale-x-[-1]" : ""
                    }`}
                    style={{ filter: activeFilter.cssFilter }}
                  />
                </div>

                {/* Top Floating Fullscreen Controls */}
                <div
                  data-capture-ignore="true"
                  className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 z-40 px-3"
                >
                  <div className="bg-black/60 backdrop-blur-md px-3.5 py-1.5 rounded-full text-white/80 text-[11px] flex items-center gap-1.5 whitespace-nowrap border border-white/15">
                    <Minimize2 className="w-3 h-3" /> Double-click to exit
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsMirrored((m) => !m)}
                    className="bg-black/60 hover:bg-black/80 backdrop-blur-md px-3 py-1.5 rounded-full text-white text-[11px] flex items-center gap-1 border border-white/20 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3 h-3" />
                    {isMirrored ? "Mirrored" : "Normal"}
                  </button>
                </div>

                {/* Bottom-Center Filter Pills in Fullscreen */}
                <div
                  data-capture-ignore="true"
                  className="absolute bottom-[148px] lg:bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-white/15 z-40 max-w-[94vw] overflow-x-auto [scrollbar-width:none]"
                >
                  {PHOTOBOOTH_FILTERS.map((f) => {
                    const active = activeFilterId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setActiveFilterId(f.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer ${
                          active
                            ? "text-white shadow"
                            : "text-white/70 hover:text-white hover:bg-white/10"
                        }`}
                        style={
                          active
                            ? { backgroundColor: activePreset.accentHex }
                            : undefined
                        }
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="absolute inset-0 pointer-events-none z-20">
                <Rnd
                  key={activePreset.layoutVariant ?? "classic"}
                  size={{ width: camRect.width, height: camRect.height }}
                  position={{ x: camRect.x, y: camRect.y }}
                  onDragStop={(_e, d) =>
                    setCamRect((prev) => ({ ...prev, x: d.x, y: d.y }))
                  }
                  onResizeStop={(_e, _direction, ref, _delta, position) =>
                    setCamRect({
                      width: ref.offsetWidth,
                      height: ref.offsetHeight,
                      ...position,
                    })
                  }
                  minWidth={280}
                  minHeight={240}
                  bounds="parent"
                  dragHandleClassName="macos-window-header"
                  className="rounded-[16px] shadow-[0_25px_60px_rgba(0,0,0,0.8)] pointer-events-auto absolute transition-colors"
                  style={{
                    backgroundColor: activePreset.windowBgHex,
                    border: `1.5px solid ${
                      customTheme || isCozyLayout
                        ? activePreset.accentHex
                        : "rgba(255,255,255,0.2)"
                    }`,
                  }}
                >
                  <div className="flex flex-col w-full h-full rounded-[16px] overflow-hidden group">
                    {/* Window Title Bar with Mirror Toggle */}
                    <div
                      className="macos-window-header h-10 border-b border-white/10 flex items-center justify-between px-3 sm:px-4 cursor-move flex-shrink-0 touch-none transition-colors gap-2"
                      style={{ backgroundColor: activePreset.titleBarHex }}
                    >
                      <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
                        <div className="w-3 h-3 rounded-full bg-red-500/80" />
                        <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
                        <button
                          type="button"
                          className="w-3 h-3 rounded-full bg-green-500/80 hover:bg-green-400 cursor-pointer flex items-center justify-center transition-colors group/btn"
                          onClick={() => setIsFullscreen(true)}
                          title="Fullscreen"
                        >
                          <Maximize2 className="w-2 h-2 text-black/60 opacity-0 group-hover/btn:opacity-100" />
                        </button>
                      </div>

                      <span
                        className="text-[11px] sm:text-xs font-medium tracking-wider text-center flex-1 pointer-events-none truncate min-w-0"
                        style={{
                          color:
                            customTheme || isCozyLayout
                              ? activePreset.accentLightHex
                              : "rgba(255, 255, 255, 0.7)",
                        }}
                      >
                        {customTheme
                          ? `Photo Booth — ${activePreset.name}`
                          : "Photo Booth"}
                      </span>

                      <button
                        type="button"
                        onClick={() => setIsMirrored((m) => !m)}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        title="Toggle Mirror Camera"
                        className={`px-2 py-1 rounded-full text-[10px] font-medium flex items-center gap-1 border transition-colors cursor-pointer flex-shrink-0 ${
                          isMirrored
                            ? "bg-white/15 border-white/30 text-white"
                            : "bg-black/30 border-white/15 text-white/70 hover:text-white"
                        }`}
                      >
                        <FlipHorizontal2 className="w-3 h-3" />
                        <span className="hidden sm:inline">Mirror</span>
                      </button>
                    </div>

                    {/* Camera Video Viewport */}
                    <div
                      ref={videoContainerRef}
                      className="relative flex-1 w-full bg-black overflow-hidden flex items-center justify-center cursor-pointer"
                      onDoubleClick={() => setIsFullscreen(true)}
                    >
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        disablePictureInPicture
                        disableRemotePlayback
                        className={`absolute inset-0 w-full h-full object-cover ${
                          isMirrored ? "scale-x-[-1]" : ""
                        }`}
                        style={{ filter: activeFilter.cssFilter }}
                      />

                      {/* Hidden snapshot image shown momentarily during html-to-image capture */}
                      <img
                        ref={captureFrameRef}
                        alt=""
                        className="hidden absolute inset-0 w-full h-full object-cover pointer-events-none z-[5]"
                      />

                      <div
                        data-capture-ignore="true"
                        className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center pointer-events-none"
                      >
                        <div className="bg-black/50 backdrop-blur-sm p-3.5 rounded-full">
                          <Maximize2 className="w-6 h-6 text-white/75" />
                        </div>
                      </div>
                    </div>

                    {/* Dedicated Slim Filter Bar inside Camera Window */}
                    <div
                      data-capture-ignore="true"
                      className="h-10 border-t border-white/10 px-2.5 sm:px-3 flex items-center justify-center gap-1.5 overflow-x-auto flex-shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                      style={{ backgroundColor: activePreset.titleBarHex }}
                    >
                      {PHOTOBOOTH_FILTERS.map((f) => {
                        const isActive = activeFilterId === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setActiveFilterId(f.id)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer border ${
                              isActive
                                ? "text-white border-white/30 shadow-sm"
                                : "bg-black/25 border-white/10 text-white/70 hover:text-white hover:bg-white/10"
                            }`}
                            style={
                              isActive
                                ? { backgroundColor: activePreset.accentHex }
                                : undefined
                            }
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-white/40 flex-shrink-0"
                              style={{ backgroundColor: f.chipColor }}
                            />
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </Rnd>
              </div>
            )}

            {/* ── Floating Bottom Shutter, Filmstrip & Strip ↓ Control Deck (Ignored in Capture) ── */}
            <div
              data-capture-ignore="true"
              className="absolute left-1/2 -translate-x-1/2 lg:left-auto lg:translate-x-0 lg:right-6 bottom-3 sm:bottom-4 lg:bottom-6 bg-[#140e11]/92 backdrop-blur-md border border-white/20 rounded-[20px] px-3 sm:px-4 py-2 sm:py-2.5 shadow-[0_15px_40px_rgba(0,0,0,0.7)] flex items-center gap-2.5 sm:gap-4 z-40 max-w-[calc(100vw-20px)] transition-all duration-300"
            >
              <div className="flex items-center gap-2 overflow-x-auto max-w-[130px] sm:max-w-[260px] py-1 min-w-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {photos.length === 0 ? (
                  <span className="text-[11px] sm:text-xs text-white/45 italic font-sans px-1.5 whitespace-nowrap">
                    No snapshots
                  </span>
                ) : (
                  photos.map((src, i) => (
                    <div
                      key={i}
                      onClick={() =>
                        setLightbox({
                          src,
                          filename: "fazzyu-creations-photobooth.png",
                          isStrip: false,
                        })
                      }
                      className="relative group w-10 h-10 sm:w-11 sm:h-11 rounded-[8px] overflow-hidden border border-white/20 flex-shrink-0 shadow-md cursor-pointer hover:border-white transition-all"
                      title="Click to preview"
                    >
                      <img
                        src={src}
                        alt={`Snapshot ${i + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Eye className="w-4 h-4 text-white" />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="w-[1px] h-8 bg-white/20 flex-shrink-0" />

              {/* Photo Strip Export Button */}
              <button
                type="button"
                onClick={handleExportStrip}
                disabled={photos.length === 0 || isGeneratingStrip}
                title="Combine up to 4 latest snapshots into a photo strip"
                className="h-10 sm:h-11 px-3 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed border border-white/20 text-white text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors flex-shrink-0"
              >
                {isGeneratingStrip ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Images
                    className="w-3.5 h-3.5"
                    style={{ color: activePreset.accentLightHex }}
                  />
                )}
                <span>Strip ↓</span>
              </button>

              {/* Main Capture Shutter Button */}
              <button
                onClick={handleCapture}
                disabled={isCapturing}
                aria-label="Take picture"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full hover:opacity-90 disabled:opacity-60 transition-all transform hover:scale-105 active:scale-95 flex items-center justify-center shadow-[0_0_25px_rgba(209,126,165,0.5)] cursor-pointer flex-shrink-0"
                style={{ backgroundColor: activePreset.accentHex }}
              >
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-white/80 flex items-center justify-center pointer-events-none">
                  {isCapturing ? (
                    <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 text-white animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  )}
                </div>
              </button>
            </div>

            {/* ── Lightbox Preview Modal (Single Snapshot & Strip) ── */}
            <AnimatePresence>
              {lightbox && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
                  onClick={() => setLightbox(null)}
                >
                  <motion.div
                    initial={{ scale: 0.9, y: 20 }}
                    animate={{ scale: 1, y: 0 }}
                    exit={{ scale: 0.9, y: 20 }}
                    onClick={(e) => e.stopPropagation()}
                    className="bg-[#140e11] border border-white/20 rounded-[24px] p-4 sm:p-6 max-w-3xl w-full shadow-2xl flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <h3 className="font-serif text-base sm:text-lg text-white font-bold flex items-center gap-2">
                        <Sparkles
                          className="w-5 h-5"
                          style={{ color: activePreset.accentHex }}
                        />
                        {lightbox.isStrip
                          ? "Photo Strip Preview"
                          : "Snapshot Preview"}
                      </h3>
                      <button
                        onClick={() => setLightbox(null)}
                        className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex-1 overflow-auto rounded-[16px] border border-white/10 bg-black flex items-center justify-center p-2">
                      <img
                        src={lightbox.src}
                        alt={
                          lightbox.isStrip
                            ? "Photo Strip"
                            : "Preview Composition"
                        }
                        className="max-h-[58vh] w-auto object-contain rounded-[12px]"
                      />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 pt-2">
                      {!lightbox.isStrip ? (
                        <button
                          onClick={() => {
                            const idx = photos.indexOf(lightbox.src);
                            if (idx !== -1) handleDeletePhoto(idx);
                            setLightbox(null);
                          }}
                          className="px-4 py-2.5 bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 rounded-full text-xs text-red-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" /> Delete Photo
                        </button>
                      ) : (
                        <span className="text-[11px] text-white/55 text-center sm:text-left">
                          Includes up to your 4 latest snapshots
                        </span>
                      )}

                      <div className="flex items-center gap-2.5 sm:gap-3">
                        <button
                          onClick={() => setLightbox(null)}
                          className="px-4 sm:px-5 py-2.5 bg-white/10 hover:bg-white/20 rounded-full text-xs text-white font-medium transition-colors cursor-pointer"
                        >
                          Close
                        </button>

                        <a
                          href={lightbox.src}
                          download={lightbox.filename}
                          className="flex-1 sm:flex-initial px-5 sm:px-6 py-2.5 hover:opacity-90 rounded-full text-xs text-white font-medium flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
                          style={{ backgroundColor: activePreset.accentHex }}
                        >
                          <Download className="w-4 h-4" />
                          {lightbox.isStrip
                            ? "Download Strip"
                            : "Download Photo"}
                        </a>
                      </div>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* ── Hanging Envelope Secret Letter Modal ── */}
      <AnimatePresence>
        {isLetterOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setIsLetterOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20, rotate: -1 }}
              animate={{ scale: 1, y: 0, rotate: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#fbf3e6] text-[#3a261c] border-2 border-[#c9a072] rounded-[20px] p-6 sm:p-8 max-w-md w-full shadow-[0_25px_65px_rgba(0,0,0,0.65)] relative max-h-[85dvh] overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => setIsLetterOpen(false)}
                className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-[#3a261c]/10 hover:bg-[#3a261c]/20 flex items-center justify-center text-[#3a261c] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 text-[#8e5e3b] mb-3">
                <Mail className="w-5 h-5" />
                <span className="text-[11px] font-semibold uppercase tracking-widest">
                  A Note For You
                </span>
              </div>

              <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#3a261c] mb-1">
                {customTheme?.title || activePreset.name}
              </h3>
              {customTheme?.subtitle && (
                <p className="text-xs text-[#7c5a44] italic mb-4">
                  {customTheme.subtitle}
                </p>
              )}

              <div className="h-[1px] bg-[#d6ba96] my-3" />

              <p className="font-serif text-sm sm:text-base leading-relaxed whitespace-pre-wrap text-[#4a3226]">
                {resolvedEnvelopeLetter}
              </p>

              <div className="mt-6 text-right text-xs font-medium text-[#8e5e3b]">
                — {activeLocation} • Yuri's Craft ♡
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Swap Polaroid / Scrapbook Photo Modal ── */}
      <AnimatePresence>
        {swapTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setSwapTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.92, y: 18 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#1b120e] border border-[#c99267]/60 rounded-[22px] p-5 max-w-md w-full shadow-2xl flex flex-col gap-4 max-h-[88dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="font-serif text-base sm:text-lg text-[#f5e3d3] font-bold">
                  {swapTarget === "leftPolaroid"
                    ? "Edit Left Polaroid"
                    : swapTarget === "rightPolaroid"
                    ? "Edit Right Polaroid"
                    : "Change Scrapbook Photo"}
                </h3>
                <button
                  type="button"
                  onClick={() => setSwapTarget(null)}
                  className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {swapTarget !== "scrapbookCard" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#f5e3d3]/85">
                    Polaroid Caption
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={28}
                      value={tempCaption}
                      onChange={(e) => setTempCaption(e.target.value)}
                      placeholder="e.g. us forever ♡"
                      className="flex-1 h-10 bg-black/45 border border-white/20 rounded-[10px] px-3 text-xs text-white outline-none focus:border-[#c99267]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCaptionOnly}
                      className="px-3.5 h-10 rounded-[10px] bg-[#c99267] hover:bg-[#b88258] text-white text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={slotUploadRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleLocalSlotUpload(e.target.files)}
              />
              <button
                type="button"
                onClick={() => slotUploadRef.current?.click()}
                className="w-full py-3 rounded-[12px] bg-[#c99267]/20 hover:bg-[#c99267]/30 border border-[#c99267]/60 text-[#f5e3d3] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4" /> Upload Photo from Device (Local Only)
              </button>

              <div className="space-y-2">
                <span className="text-xs font-medium text-white/75">
                  Or pick from your captured snapshots:
                </span>
                {photos.length === 0 ? (
                  <p className="text-[11px] text-white/45 italic py-2">
                    No snapshots taken yet. Take a picture first or upload a photo above!
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2 max-h-[160px] overflow-y-auto">
                    {photos.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleApplySlotPhoto(src)}
                        className="aspect-square rounded-[8px] overflow-hidden border border-white/20 hover:border-[#c99267] cursor-pointer transition-all"
                      >
                        <img
                          src={src}
                          alt={`Snapshot ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleResetSlotPhoto}
                className="text-xs text-white/60 hover:text-white pt-2 border-t border-white/10 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset to Default
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Scan QR / Paste Code Modal ── */}
      <AnimatePresence>
        {isScannerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setIsScannerOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.92, y: 18 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#140e11] border border-[#ca498c]/50 rounded-[24px] p-4 sm:p-6 max-w-md w-full shadow-[0_20px_60px_rgba(202,73,140,0.3)] flex flex-col gap-4 max-h-[92dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="font-serif text-base sm:text-lg text-white font-bold flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-[#ca498c]" /> Load Custom Photobooth
                </h3>
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-black/40 border border-[#ca498c]/35 rounded-[16px] p-3.5 space-y-2.5 min-w-0">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#E8A0BE]">
                  <KeyRound className="w-3.5 h-3.5 text-[#ca498c] flex-shrink-0" />
                  Paste Photobooth Code
                </label>
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="text"
                    value={pastedCode}
                    onChange={(e) => setPastedCode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleApplyPastedCode();
                      }
                    }}
                    placeholder="e.g. FAZZYU-PB-7K4M9Q"
                    className="flex-1 min-w-0 h-10 bg-black/60 border border-white/20 rounded-[10px] px-3 text-xs font-mono text-white outline-none focus:border-[#ca498c]"
                  />
                  <button
                    type="button"
                    disabled={isLookingUpCode}
                    onClick={handleApplyPastedCode}
                    className="px-4 h-10 rounded-[10px] bg-[#ca498c] hover:bg-[#b83d7a] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer transition-colors flex-shrink-0 flex items-center gap-1.5"
                  >
                    {isLookingUpCode && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    Apply
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest text-white/40">
                <div className="h-[1px] flex-1 bg-white/10" />
                <span>or scan / upload QR</span>
                <div className="h-[1px] flex-1 bg-white/10" />
              </div>

              <div className="relative rounded-[16px] overflow-hidden border border-white/20 bg-black aspect-square max-h-[200px] sm:max-h-[220px] mx-auto w-full flex items-center justify-center">
                <video
                  ref={scannerVideoRef}
                  playsInline
                  muted
                  disablePictureInPicture
                  disableRemotePlayback
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className="absolute inset-6 border-2 border-[#ca498c] rounded-[16px] pointer-events-none shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                <span className="absolute bottom-2.5 px-3 py-1 rounded-full bg-black/70 text-[11px] text-[#E8A0BE]">
                  {isLookingUpCode
                    ? "Loading theme..."
                    : "Scanning for QR code..."}
                </span>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 pt-1">
                <input
                  ref={qrFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleQrImageUpload(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => qrFileInputRef.current?.click()}
                  className="flex-1 min-w-0 py-2.5 px-4 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Upload className="w-4 h-4 text-[#ca498c] flex-shrink-0" />{" "}
                  Upload QR Image
                </button>
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(false)}
                  className="py-2.5 px-4 rounded-full bg-white/5 hover:bg-white/15 text-white/80 text-xs font-medium cursor-pointer transition-colors flex-shrink-0"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}