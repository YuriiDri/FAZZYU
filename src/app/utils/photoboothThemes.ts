export type PhotoboothLayoutVariant = "classic" | "cozy-polaroid";

export type PhotoboothFilterId =
  | "original"
  | "warm-latte"
  | "sepia-film"
  | "soft-cocoa";

export type PhotoboothFilterPreset = {
  id: PhotoboothFilterId;
  label: string;
  cssFilter: string;
  chipColor: string;
};

export type PhotoboothPreset = {
  id: string;
  name: string;
  description: string;
  previewGradient: string;
  glowInner: string;
  glowOuter: string;
  accentHex: string;
  accentLightHex: string;
  windowBgHex: string;
  titleBarHex: string;
  stickers: string[];
  defaultBadge: string;
  // Extended optional fields for newer scrapbook / polaroid layouts
  layoutVariant?: PhotoboothLayoutVariant;
  defaultFilterId?: PhotoboothFilterId;
  defaultLocation?: string;
  defaultScrapbookTitle?: string;
  defaultScrapbookText?: string;
  defaultEnvelopeLetter?: string;
  defaultPolaroidCaptions?: [string, string];
  defaultLeftPolaroidUrl?: string;
  defaultRightPolaroidUrl?: string;
  defaultScrapbookImageUrl?: string;
};

export type PhotoboothExtraMeta = {
  envelopeLetter?: string;
  locationLabel?: string;
  scrapbookTitle?: string;
  scrapbookText?: string;
  leftPolaroidUrl?: string;
  rightPolaroidUrl?: string;
  scrapbookImageUrl?: string;
  leftCaption?: string;
  rightCaption?: string;
  filterId?: PhotoboothFilterId;
};

export type PhotoboothQRPayload = {
  v: 1;
  app: "fazzyu-pb";
  presetId: string;
  title: string;
  subtitle?: string;
  autoStickers: boolean;
  // Optional metadata loaded via Supabase ShareCode lookup
  shareCode?: string;
} & PhotoboothExtraMeta;

export type PhotoboothAddonRequest = {
  addonPrice: number;
  themeRaw: string;
  presetId: string; // preset id or "custom"
  bannerTitle: string;
  subtitle: string;
  envelopeLetter: string;
  autoStickers: boolean;
  leftPolaroidUrl: string;
  rightPolaroidUrl: string;
  scrapbookCardUrl: string;
};

export const PHOTOBOOTH_FILTERS: PhotoboothFilterPreset[] = [
  {
    id: "original",
    label: "Original",
    cssFilter: "none",
    chipColor: "#ffffff",
  },
  {
    id: "warm-latte",
    label: "Warm Latte",
    cssFilter: "contrast(0.95) brightness(1.05) sepia(0.28) saturate(1.12)",
    chipColor: "#d9b08c",
  },
  {
    id: "sepia-film",
    label: "Sepia Film",
    cssFilter: "sepia(0.58) contrast(1.04) brightness(0.98) saturate(0.92)",
    chipColor: "#b88b61",
  },
  {
    id: "soft-cocoa",
    label: "Soft Cocoa",
    cssFilter: "contrast(0.92) brightness(0.97) sepia(0.38) hue-rotate(-8deg) saturate(0.85)",
    chipColor: "#8b634b",
  },
];

export function getFilterById(id?: string | null): PhotoboothFilterPreset {
  return (
    PHOTOBOOTH_FILTERS.find((f) => f.id === id) ?? PHOTOBOOTH_FILTERS[0]
  );
}

export const PHOTOBOOTH_PRESETS: PhotoboothPreset[] = [
  {
    id: "fazzyu-signature",
    name: "Yuri's Signature Rose",
    description: "Deep rose-plum glow with pink sparkles and floral badges",
    previewGradient: "radial-gradient(circle at 50% 50%, #ca498c 0%, #1E1518 100%)",
    glowInner: "rgba(212, 106, 147, 0.30)",
    glowOuter: "rgba(30, 21, 24, 1)",
    accentHex: "#ca498c",
    accentLightHex: "#E8A0BE",
    windowBgHex: "#140e11",
    titleBarHex: "#1e1418",
    stickers: ["🌸", "🎀", "✨", "💖"],
    defaultBadge: "Yuri's Craft 🌸",
    layoutVariant: "classic",
    defaultFilterId: "original",
    defaultLocation: "Parañaque City",
  },
  {
    id: "cozy-polaroid",
    name: "Warm Cocoa Polaroid",
    description: "Hanging polaroids, fairy lights, secret envelope letter & scrapbook card",
    previewGradient:
      "radial-gradient(circle at 50% 25%, #6e4835 0%, #321f17 55%, #1b110d 100%)",
    glowInner: "rgba(217, 167, 126, 0.28)",
    glowOuter: "rgba(27, 17, 13, 1)",
    accentHex: "#c99267",
    accentLightHex: "#f5e3d3",
    windowBgHex: "#201511",
    titleBarHex: "#2e1f19",
    stickers: ["☕", "💌", "🌿", "✨"],
    defaultBadge: "Cozy Memories ☕",
    layoutVariant: "cozy-polaroid",
    defaultFilterId: "warm-latte",
    defaultLocation: "Parañaque City",
    defaultScrapbookTitle: "Our Little Note",
    defaultScrapbookText:
      "A warm keepsake of favorite days and fuzzy-wire memories. Tap any hanging polaroid to swap in your own photo or capture!",
    defaultEnvelopeLetter:
      "Thank you for being part of my favorite memories. I hope this little QR gift photobooth brings a smile to your face every time you open it! ♡",
    defaultPolaroidCaptions: ["us forever ♡", "my favorite day ✿"],
  },
  {
    id: "rapunzel-dream",
    name: "Rapunzel Lantern Glow",
    description: "Royal lavender & golden lantern aura inspired by Tangled",
    previewGradient: "radial-gradient(circle at 50% 50%, #9333ea 0%, #1b1126 100%)",
    glowInner: "rgba(168, 85, 247, 0.32)",
    glowOuter: "rgba(24, 15, 36, 1)",
    accentHex: "#a855f7",
    accentLightHex: "#f3e8ff",
    windowBgHex: "#150e20",
    titleBarHex: "#211533",
    stickers: ["👑", "✨", "💜", "🌸"],
    defaultBadge: "Floating Lanterns ✨",
    layoutVariant: "classic",
    defaultFilterId: "original",
    defaultLocation: "Parañaque City",
  },
  {
    id: "sunflower-sunshine",
    name: "Golden Sunflower",
    description: "Warm amber & honey-gold frame with cheerful butterflies",
    previewGradient: "radial-gradient(circle at 50% 50%, #d97706 0%, #1f1710 100%)",
    glowInner: "rgba(245, 158, 11, 0.30)",
    glowOuter: "rgba(28, 20, 13, 1)",
    accentHex: "#f59e0b",
    accentLightHex: "#fde68a",
    windowBgHex: "#18120c",
    titleBarHex: "#261c12",
    stickers: ["🌻", "💛", "🦋", "✨"],
    defaultBadge: "Golden Bloom 🌻",
    layoutVariant: "classic",
    defaultFilterId: "original",
    defaultLocation: "Parañaque City",
  },
  {
    id: "pastel-tulip",
    name: "Pastel Tulip Garden",
    description: "Soft blush sakura pink with plushie & ribbon accents",
    previewGradient: "radial-gradient(circle at 50% 50%, #f472b6 0%, #24141d 100%)",
    glowInner: "rgba(244, 114, 182, 0.32)",
    glowOuter: "rgba(33, 18, 26, 1)",
    accentHex: "#f472b6",
    accentLightHex: "#fbcfe8",
    windowBgHex: "#1b1016",
    titleBarHex: "#291721",
    stickers: ["🌷", "🧸", "🎀", "💖"],
    defaultBadge: "Spring Tulips 🌷",
    layoutVariant: "classic",
    defaultFilterId: "original",
    defaultLocation: "Parañaque City",
  },
  {
    id: "midnight-velvet",
    name: "Starlight Sapphire",
    description: "Deep midnight blue velvet with silver stars & butterflies",
    previewGradient: "radial-gradient(circle at 50% 50%, #2563eb 0%, #0f1629 100%)",
    glowInner: "rgba(59, 130, 246, 0.30)",
    glowOuter: "rgba(15, 22, 41, 1)",
    accentHex: "#3b82f6",
    accentLightHex: "#bfdbfe",
    windowBgHex: "#0d1324",
    titleBarHex: "#151f38",
    stickers: ["💙", "⭐", "🦋", "✨"],
    defaultBadge: "Starlight Edition ⭐",
    layoutVariant: "classic",
    defaultFilterId: "original",
    defaultLocation: "Parañaque City",
  },
];

export function getPresetById(id: string): PhotoboothPreset {
  return PHOTOBOOTH_PRESETS.find((p) => p.id === id) ?? PHOTOBOOTH_PRESETS[0];
}

// ---------------------------------------------------------------------------
// Short Share Code Helpers (Supabase PHOTOBOOTH_QR_CODE.ShareCode lookup)
// ---------------------------------------------------------------------------

const SHARE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // avoids 0/O/1/I

/**
 * Generates a short, human-typable share code stored in PHOTOBOOTH_QR_CODE.ShareCode
 * Example: "FAZZYU-PB-7K4M9Q"
 */
export function generateShortShareCode(length = 6): string {
  const randomValues = new Uint8Array(length);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(randomValues);
  } else {
    for (let i = 0; i < length; i++) {
      randomValues[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = "";
  for (let i = 0; i < length; i++) {
    suffix += SHARE_CODE_ALPHABET[randomValues[i] % SHARE_CODE_ALPHABET.length];
  }
  return `FAZZYU-PB-${suffix}`;
}

/**
 * Returns true if the input looks like a short database lookup code
 * (e.g. "FAZZYU-PB-7K4M9Q") rather than a long embedded Base64 token.
 */
export function isShortShareCode(rawText: string): boolean {
  const normalized = rawText.trim().toUpperCase();
  return /^FAZZYU-PB-[A-Z0-9]{4,12}$/.test(normalized);
}

// ---------------------------------------------------------------------------
// Zero-Schema Metadata Packing for Existing PHOTOBOOTH_QR_CODE.BannerSubtitle
// ---------------------------------------------------------------------------

const SUBTITLE_META_MARKER = "\n__FAZZYU_META__:";

type CompactMeta = {
  l?: string;   // envelopeLetter
  loc?: string; // locationLabel
  st?: string;  // scrapbookTitle
  sx?: string;  // scrapbookText
  lp?: string;  // leftPolaroidUrl
  rp?: string;  // rightPolaroidUrl
  sc?: string;  // scrapbookImageUrl
  lc?: string;  // leftCaption
  rc?: string;  // rightCaption
  f?: PhotoboothFilterId; // filterId
};

/**
 * Packs optional rich theme fields into the existing BannerSubtitle string.
 * If no extra metadata is present, returns the plain subtitle unchanged.
 */
export function encodePhotoboothSubtitleMeta(
  plainSubtitle: string,
  meta?: PhotoboothExtraMeta
): string {
  const cleanSubtitle = (plainSubtitle || "").trim();
  if (!meta) return cleanSubtitle;

  const compact: CompactMeta = {};
  if (meta.envelopeLetter?.trim()) compact.l = meta.envelopeLetter.trim();
  if (meta.locationLabel?.trim()) compact.loc = meta.locationLabel.trim();
  if (meta.scrapbookTitle?.trim()) compact.st = meta.scrapbookTitle.trim();
  if (meta.scrapbookText?.trim()) compact.sx = meta.scrapbookText.trim();
  if (meta.leftPolaroidUrl?.trim()) compact.lp = meta.leftPolaroidUrl.trim();
  if (meta.rightPolaroidUrl?.trim()) compact.rp = meta.rightPolaroidUrl.trim();
  if (meta.scrapbookImageUrl?.trim()) compact.sc = meta.scrapbookImageUrl.trim();
  if (meta.leftCaption?.trim()) compact.lc = meta.leftCaption.trim();
  if (meta.rightCaption?.trim()) compact.rc = meta.rightCaption.trim();
  if (meta.filterId && meta.filterId !== "original") compact.f = meta.filterId;

  if (Object.keys(compact).length === 0) {
    return cleanSubtitle;
  }

  return `${cleanSubtitle}${SUBTITLE_META_MARKER}${JSON.stringify(compact)}`;
}

/**
 * Extracts plain subtitle + optional rich metadata from BannerSubtitle.
 * Fully backward-compatible with plain-text database rows.
 */
export function decodePhotoboothSubtitleMeta(rawSubtitle?: string | null): {
  subtitle: string;
  meta: PhotoboothExtraMeta;
} {
  if (!rawSubtitle) {
    return { subtitle: "", meta: {} };
  }

  const markerIndex = rawSubtitle.indexOf(SUBTITLE_META_MARKER);
  if (markerIndex === -1) {
    return { subtitle: rawSubtitle.trim(), meta: {} };
  }

  const subtitle = rawSubtitle.slice(0, markerIndex).trim();
  const jsonPart = rawSubtitle.slice(markerIndex + SUBTITLE_META_MARKER.length).trim();

  try {
    const parsed = JSON.parse(jsonPart) as CompactMeta;
    const validFilterIds: PhotoboothFilterId[] = [
      "original",
      "warm-latte",
      "sepia-film",
      "soft-cocoa",
    ];
    const filterId =
      parsed.f && validFilterIds.includes(parsed.f) ? parsed.f : undefined;

    return {
      subtitle,
      meta: {
        envelopeLetter: typeof parsed.l === "string" ? parsed.l : undefined,
        locationLabel: typeof parsed.loc === "string" ? parsed.loc : undefined,
        scrapbookTitle: typeof parsed.st === "string" ? parsed.st : undefined,
        scrapbookText: typeof parsed.sx === "string" ? parsed.sx : undefined,
        leftPolaroidUrl: typeof parsed.lp === "string" ? parsed.lp : undefined,
        rightPolaroidUrl: typeof parsed.rp === "string" ? parsed.rp : undefined,
        scrapbookImageUrl: typeof parsed.sc === "string" ? parsed.sc : undefined,
        leftCaption: typeof parsed.lc === "string" ? parsed.lc : undefined,
        rightCaption: typeof parsed.rc === "string" ? parsed.rc : undefined,
        filterId,
      },
    };
  } catch {
    return { subtitle, meta: {} };
  }
}

/**
 * Converts a Supabase PHOTOBOOTH_QR_CODE row (handles PascalCase, snake_case,
 * or lowercase column keys returned by PostgreSQL) into a PhotoboothQRPayload.
 */
export function hydratePayloadFromDbRow(
  row: Record<string, unknown> | null | undefined
): PhotoboothQRPayload | null {
  if (!row) return null;

  const presetId = String(
    row.PresetID ?? row.preset_id ?? row.presetid ?? ""
  ).trim();
  if (!presetId) return null;

  const shareCode = String(
    row.ShareCode ?? row.share_code ?? row.sharecode ?? ""
  ).trim();

  const title = String(
    row.BannerTitle ?? row.banner_title ?? row.bannertitle ?? ""
  ).trim();

  const rawSubtitle = String(
    row.BannerSubtitle ?? row.banner_subtitle ?? row.bannersubtitle ?? ""
  );

  const rawAuto =
    row.AutoStickers ?? row.auto_stickers ?? row.autostickers ?? row.AutoStickars ?? true;
  const autoStickers =
    typeof rawAuto === "boolean"
      ? rawAuto
      : String(rawAuto).toLowerCase() !== "false" && rawAuto !== 0;

  const { subtitle, meta } = decodePhotoboothSubtitleMeta(rawSubtitle);

  return {
    v: 1,
    app: "fazzyu-pb",
    presetId,
    title,
    subtitle,
    autoStickers,
    shareCode: shareCode || undefined,
    ...meta,
  };
}

// ---------------------------------------------------------------------------
// Inquiry Text Parser (Reads CustomOrderPage Step 4 Add-On Block)
// ---------------------------------------------------------------------------

const ADDON_FIELD_PREFIXES = [
  "Theme:",
  "Banner Title:",
  "Subtitle / Note:",
  "Envelope Letter:",
  "Auto-Stickers:",
  "Left Polaroid URL:",
  "Right Polaroid URL:",
  "Scrapbook Card URL:",
];

/**
 * Extracts structured QR Photobooth Add-On preferences from
 * CUSTOMIZATION_INQUIRY.AdditionalInstructions or ORDERS.Notes.
 */
export function parsePhotoboothAddonFromText(
  rawText?: string | null
): PhotoboothAddonRequest | null {
  if (!rawText) return null;

  const headerRegex =
    /---\s*QR PHOTOBOOTH ADD-ON\s*\(\+?₱?(\d+(?:\.\d+)?)\)\s*---/i;
  const headerMatch = rawText.match(headerRegex);
  if (!headerMatch || headerMatch.index === undefined) return null;

  const addonPrice = Number(headerMatch[1]) || 0;
  const sectionText = rawText
    .slice(headerMatch.index + headerMatch[0].length)
    .trim();

  const lines = sectionText.split(/\r?\n/);

  let themeRaw = "";
  let bannerTitle = "";
  let subtitle = "";
  let envelopeLetter = "";
  let autoStickers = true;
  let leftPolaroidUrl = "";
  let rightPolaroidUrl = "";
  let scrapbookCardUrl = "";

  let activeField: "letter" | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (activeField === "letter") envelopeLetter += "\n";
      continue;
    }

    // Stop if another delimiter block starts
    if (line.startsWith("--- ") && !line.includes("QR PHOTOBOOTH")) {
      break;
    }

    const matchedPrefix = ADDON_FIELD_PREFIXES.find((p) =>
      line.startsWith(p)
    );

    if (matchedPrefix) {
      activeField = null;
      const value = line.slice(matchedPrefix.length).trim();

      switch (matchedPrefix) {
        case "Theme:":
          themeRaw = value;
          break;
        case "Banner Title:":
          bannerTitle = value;
          break;
        case "Subtitle / Note:":
          subtitle = value;
          break;
        case "Envelope Letter:":
          envelopeLetter = value;
          activeField = "letter";
          break;
        case "Auto-Stickers:":
          autoStickers = !/^no|false|0$/i.test(value);
          break;
        case "Left Polaroid URL:":
          leftPolaroidUrl = value;
          break;
        case "Right Polaroid URL:":
          rightPolaroidUrl = value;
          break;
        case "Scrapbook Card URL:":
          scrapbookCardUrl = value;
          break;
      }
    } else if (activeField === "letter") {
      envelopeLetter = envelopeLetter ? `${envelopeLetter}\n${line}` : line;
    }
  }

  let presetId = "custom";
  if (themeRaw && !/^custom\b/i.test(themeRaw)) {
    const idMatch = themeRaw.match(/\(([^()]+)\)\s*$/);
    if (idMatch && idMatch[1]) {
      const candidate = idMatch[1].trim();
      presetId = PHOTOBOOTH_PRESETS.some((p) => p.id === candidate)
        ? candidate
        : "custom";
    }
  }

  return {
    addonPrice,
    themeRaw,
    presetId,
    bannerTitle,
    subtitle,
    envelopeLetter: envelopeLetter.trim(),
    autoStickers,
    leftPolaroidUrl,
    rightPolaroidUrl,
    scrapbookCardUrl,
  };
}

// ---------------------------------------------------------------------------
// Legacy Base64 / JSON Encode & Decode (Kept for Backward Compatibility)
// ---------------------------------------------------------------------------

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64url: string): string {
  let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) {
    b64 += "=";
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Generates a compact, copy-pasteable legacy share code (e.g. FAZZYU-eyJ...)
 * For DB-backed QR codes with photos/letters, use generateShortShareCode() instead.
 */
export function encodePhotoboothCode(payload: PhotoboothQRPayload): string {
  const compact = [
    payload.presetId,
    payload.title,
    payload.subtitle ?? "",
    payload.autoStickers ? 1 : 0,
  ];
  return `FAZZYU-${toBase64Url(JSON.stringify(compact))}`;
}

export function encodePhotoboothQR(payload: PhotoboothQRPayload): string {
  return payload.shareCode && isShortShareCode(payload.shareCode)
    ? payload.shareCode.toUpperCase()
    : encodePhotoboothCode(payload);
}

/**
 * Decodes either a legacy copy-pasted "FAZZYU-..." Base64 code or a legacy JSON QR payload.
 * Returns null for short Supabase lookup codes ("FAZZYU-PB-XXXXXX")—resolve those via
 * Supabase PHOTOBOOTH_QR_CODE using isShortShareCode() first.
 */
export function decodePhotoboothQR(rawText: string): PhotoboothQRPayload | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // Short DB lookup codes must be resolved via Supabase, not Base64 decoding
  if (isShortShareCode(trimmed)) {
    return null;
  }

  // 1. Decode compact FAZZYU-... pasteable code
  if (trimmed.toUpperCase().startsWith("FAZZYU-")) {
    try {
      const token = trimmed.slice(7).replace(/\s+/g, "");
      const decodedJson = fromBase64Url(token);
      const arr = JSON.parse(decodedJson);

      if (Array.isArray(arr) && arr.length >= 2 && typeof arr[0] === "string") {
        const { subtitle, meta } = decodePhotoboothSubtitleMeta(
          typeof arr[2] === "string" ? arr[2] : ""
        );
        return {
          v: 1,
          app: "fazzyu-pb",
          presetId: arr[0],
          title: typeof arr[1] === "string" ? arr[1] : "",
          subtitle,
          autoStickers: Boolean(arr[3]),
          ...meta,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  // 2. Fallback: decode legacy JSON payload
  try {
    const parsed = JSON.parse(trimmed);
    if (
      parsed &&
      parsed.app === "fazzyu-pb" &&
      typeof parsed.presetId === "string"
    ) {
      const { subtitle, meta } = decodePhotoboothSubtitleMeta(
        typeof parsed.subtitle === "string" ? parsed.subtitle : ""
      );
      return {
        v: 1,
        app: "fazzyu-pb",
        presetId: parsed.presetId,
        title: typeof parsed.title === "string" ? parsed.title : "",
        subtitle,
        autoStickers: Boolean(parsed.autoStickers),
        ...meta,
      };
    }
    return null;
  } catch {
    return null;
  }
}