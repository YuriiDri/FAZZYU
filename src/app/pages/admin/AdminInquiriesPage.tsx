import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router";
import {
  Search,
  Sparkles,
  FileText,
  CheckCircle2,
  XCircle,
  X,
  Loader2,
  ExternalLink,
  Package,
  Trash2,
  QrCode,
  Copy,
  Check,
  Download,
  RefreshCw,
  Mail,
  ChevronDown,
  ChevronUp,
  Plus,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import {
  useAppData,
  supabase,
  type PhotoboothQrRecord,
} from "@/app/context/AppDataContext";
import { AdminDropdown } from "@/app/components/admin/AdminDropdown";
import {
  PHOTOBOOTH_PRESETS,
  PHOTOBOOTH_FILTERS,
  getPresetById,
  hydratePayloadFromDbRow,
  generateShortShareCode,
  isShortShareCode,
  encodePhotoboothSubtitleMeta,
  parsePhotoboothAddonFromText,
  type PhotoboothFilterId,
  type PhotoboothAddonRequest,
} from "@/app/utils/photoboothThemes";

type InquiryRecord = {
  inquiryId: number;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  submissionMethod: "Form" | "AI Chat";
  arrangement: string;
  additionalInstructions: string;
  estimatedPrice: number;
  finalPrice: number;
  status: string;
  linkedOrderId: string | null;
  linkedOrderNotes: string;
  images: string[];
  aiPrompts: string[];
  materials: {
    materialId: number;
    name: string;
    quantity: number;
    unit: string;
    unitPrice: number;
  }[];
};

type ParsedInquiryPhotobooth = {
  hasAddon: boolean;
  isStructured: boolean;
  addonPrice?: number;
  shareCode?: string;
  presetId?: string;
  isCustomTheme?: boolean;
  themeRaw?: string;
  title?: string;
  subtitle?: string;
  envelopeLetter?: string;
  autoStickers?: boolean;
  leftPolaroidUrl?: string;
  rightPolaroidUrl?: string;
  scrapbookImageUrl?: string;
};

type QrSnapshotInput = {
  shareCode: string;
  presetId: string;
  title: string;
  subtitle: string;
  filterId: PhotoboothFilterId;
  location: string;
  autoStickers: boolean;
  leftPolaroidUrl: string;
  rightPolaroidUrl: string;
  leftCaption: string;
  rightCaption: string;
  scrapbookImgUrl: string;
  scrapbookTitle: string;
  scrapbookText: string;
  envelopeLetter: string;
};

const DEFAULT_PUBLIC_SITE_URL = "https://fazzyu.vercel.app";

function getDirectPhotoboothUrl(shareCode: string): string {
  const envBase = (
    import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined
  )?.trim();
  const browserOrigin =
    typeof window !== "undefined" ? window.location.origin : "";
  const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(
    browserOrigin
  );
  const fallbackOrigin =
    !browserOrigin || isLocalOrigin ? DEFAULT_PUBLIC_SITE_URL : browserOrigin;
  const origin = (envBase || fallbackOrigin).replace(/\/+$/, "");
  return `${origin}/photobooth?code=${encodeURIComponent(
    shareCode.trim().toUpperCase()
  )}`;
}

function getQrPngUrl(shareCode: string): string {
  const target = getDirectPhotoboothUrl(shareCode);
  return `https://api.qrserver.com/v1/create-qr-code/?size=512x512&margin=16&ecc=M&data=${encodeURIComponent(
    target
  )}`;
}

function buildQrSnapshot(input: QrSnapshotInput): string {
  return JSON.stringify({
    shareCode: input.shareCode.trim().toUpperCase(),
    presetId: input.presetId,
    title: input.title.trim(),
    subtitle: input.subtitle.trim(),
    filterId: input.filterId,
    location: input.location.trim(),
    autoStickers: input.autoStickers,
    leftPolaroidUrl: input.leftPolaroidUrl.trim(),
    rightPolaroidUrl: input.rightPolaroidUrl.trim(),
    leftCaption: input.leftCaption.trim(),
    rightCaption: input.rightCaption.trim(),
    scrapbookImgUrl: input.scrapbookImgUrl.trim(),
    scrapbookTitle: input.scrapbookTitle.trim(),
    scrapbookText: input.scrapbookText.trim(),
    envelopeLetter: input.envelopeLetter.trim(),
  });
}

function parseInquiryPhotobooth(inq: InquiryRecord): ParsedInquiryPhotobooth {
  const structured: PhotoboothAddonRequest | null =
    parsePhotoboothAddonFromText(inq.additionalInstructions) ??
    parsePhotoboothAddonFromText(inq.linkedOrderNotes);

  const combined = [
    inq.arrangement,
    inq.additionalInstructions,
    inq.linkedOrderNotes,
  ]
    .filter(Boolean)
    .join("\n");

  const codeMatch = combined.match(/\b(FAZZYU-PB-[A-Z0-9]{4,12})\b/i);
  const extractedCode =
    codeMatch?.[1] && isShortShareCode(codeMatch[1])
      ? codeMatch[1].toUpperCase()
      : undefined;

  if (structured) {
    return {
      hasAddon: true,
      isStructured: true,
      addonPrice: structured.addonPrice,
      shareCode: extractedCode,
      presetId:
        structured.presetId !== "custom" ? structured.presetId : undefined,
      isCustomTheme: structured.presetId === "custom",
      themeRaw: structured.themeRaw || undefined,
      title: structured.bannerTitle || undefined,
      subtitle: structured.subtitle || undefined,
      envelopeLetter: structured.envelopeLetter || undefined,
      autoStickers: structured.autoStickers,
      leftPolaroidUrl: structured.leftPolaroidUrl || undefined,
      rightPolaroidUrl: structured.rightPolaroidUrl || undefined,
      scrapbookImageUrl: structured.scrapbookCardUrl || undefined,
    };
  }

  const hasKeyword =
    /photobooth|qr\s*(?:add-?on|gift|bouquet|booth|theme|code)|cozy\s*polaroid|warm\s*cocoa|magic\s*photobooth/i.test(
      combined
    );

  if (!hasKeyword && !extractedCode) {
    return { hasAddon: false, isStructured: false };
  }

  return {
    hasAddon: true,
    isStructured: false,
    shareCode: extractedCode,
  };
}

function formatZoneOption(zone: {
  zoneName: string;
  city: string;
  isFreeDelivery: boolean;
}): string {
  const cityPart = zone.city?.trim() ? ` (${zone.city.trim()})` : "";
  const freePart = zone.isFreeDelivery ? " - Free Delivery" : "";
  return `${zone.zoneName}${cityPart}${freePart}`;
}

export default function AdminInquiriesPage() {
  const { deliveryZones, savePhotoboothQrCode, getPhotoboothQrCodes } =
    useAppData();
  const navigate = useNavigate();

  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [qrRecords, setQrRecords] = useState<PhotoboothQrRecord[]>([]);
  const [qrLoadError, setQrLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "all" | "unconverted" | "ai" | "form" | "photobooth" | "cancelled"
  >("unconverted");

  // Detail & Quote Modal State
  const [selected, setSelected] = useState<InquiryRecord | null>(null);
  const [quotePrice, setQuotePrice] = useState("0");
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [street, setStreet] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"GCash" | "COD">("GCash");
  const [isProcessing, setIsProcessing] = useState(false);

  // QR Photobooth Panel State (inside Inquiry Modal)
  const [isQrPanelOpen, setIsQrPanelOpen] = useState(false);
  const [qrMode, setQrMode] = useState<"create" | "reuse">("create");
  const [qrShareCode, setQrShareCode] = useState("");
  const [qrPresetId, setQrPresetId] = useState(PHOTOBOOTH_PRESETS[0].id);
  const [qrTitle, setQrTitle] = useState("");
  const [qrSubtitle, setQrSubtitle] = useState("");
  const [qrFilterId, setQrFilterId] = useState<PhotoboothFilterId>("original");
  const [qrLocation, setQrLocation] = useState("Parañaque City");
  const [qrAutoStickers, setQrAutoStickers] = useState(true);
  const [qrLeftPolaroidUrl, setQrLeftPolaroidUrl] = useState("");
  const [qrRightPolaroidUrl, setQrRightPolaroidUrl] = useState("");
  const [qrLeftCaption, setQrLeftCaption] = useState("");
  const [qrRightCaption, setQrRightCaption] = useState("");
  const [qrScrapbookImgUrl, setQrScrapbookImgUrl] = useState("");
  const [qrScrapbookTitle, setQrScrapbookTitle] = useState("");
  const [qrScrapbookText, setQrScrapbookText] = useState("");
  const [qrEnvelopeLetter, setQrEnvelopeLetter] = useState("");
  const [qrLinkedCode, setQrLinkedCode] = useState<string | null>(null);
  const [qrSavedSnapshot, setQrSavedSnapshot] = useState<string>("");
  const [qrTouched, setQrTouched] = useState(false);
  const [isSavingQr, setIsSavingQr] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"code" | "link" | null>(null);

  // Delete Confirmation Modal State
  const [inquiryToDelete, setInquiryToDelete] = useState<InquiryRecord | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);

  const loadQrRecords = useCallback(async () => {
    try {
      const rows = await getPhotoboothQrCodes();
      setQrRecords(rows);
      setQrLoadError(null);
      return rows;
    } catch (err: any) {
      const msg =
        err?.message || "Could not load existing Photobooth QR codes.";
      console.error("Failed to fetch photobooth QR codes:", err);
      setQrLoadError(msg);
      toast.error(`QR table read failed: ${msg}`);
      return [];
    }
  }, [getPhotoboothQrCodes]);

  async function loadInquiries() {
    setLoading(true);
    try {
      const [{ data, error }] = await Promise.all([
        supabase
          .from("customization_inquiry")
          .select(
            `
            inquiry_id,
            customer_id,
            submission_method,
            arrangement,
            additional_instructions,
            estimated_price,
            final_price,
            status,
            customer(customer_id, first_name, last_name, email, phone),
            reference_image(image_url),
            ai_design(prompt_text, generated_image_url),
            inquiry_material(
              quantity,
              material(material_id, item_name, unit, unit_price)
            ),
            orders(order_id, status, notes)
          `
          )
          .order("inquiry_id", { ascending: false }),
        loadQrRecords(),
      ]);

      if (error) throw error;

      const mapped: InquiryRecord[] = (data || []).map((row: any) => {
        const cust = row.customer;
        const fullName = cust
          ? `${cust.first_name || ""} ${cust.last_name || ""}`.trim()
          : "Guest Customer";

        const refImgs = (row.reference_image || [])
          .map((r: any) => r.image_url)
          .filter(Boolean);
        const aiDesigns = row.ai_design || [];
        const aiImgs = aiDesigns
          .map((a: any) => a.generated_image_url)
          .filter(Boolean);
        const prompts = aiDesigns
          .map((a: any) => a.prompt_text)
          .filter(Boolean);

        const mats = (row.inquiry_material || [])
          .filter((im: any) => im.material)
          .map((im: any) => ({
            materialId: im.material.material_id,
            name: im.material.item_name,
            quantity: Number(im.quantity || 1),
            unit: im.material.unit || "pcs",
            unitPrice: Number(im.material.unit_price || 0),
          }));

        const linkedOrders = Array.isArray(row.orders)
          ? row.orders
          : row.orders
          ? [row.orders]
          : [];

        return {
          inquiryId: row.inquiry_id,
          customerId: row.customer_id ?? cust?.customer_id ?? null,
          customerName: fullName || "Guest Customer",
          customerPhone: cust?.phone || "",
          customerEmail: cust?.email || "",
          submissionMethod:
            row.submission_method === "AI Chat" ? "AI Chat" : "Form",
          arrangement: row.arrangement || "Custom Arrangement",
          additionalInstructions: row.additional_instructions || "",
          estimatedPrice: Number(row.estimated_price ?? 0),
          finalPrice: Number(row.final_price ?? row.estimated_price ?? 0),
          status: row.status || "Pending",
          linkedOrderId: linkedOrders[0]?.order_id ?? null,
          linkedOrderNotes: linkedOrders[0]?.notes || "",
          images: Array.from(new Set([...refImgs, ...aiImgs])),
          aiPrompts: prompts,
          materials: mats,
        };
      });

      setInquiries(mapped);
    } catch (err: any) {
      console.error("Failed to fetch customization inquiries:", err);
      toast.error(err?.message || "Failed to load customization inquiries.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInquiries();
  }, []);

  function generateUniqueShareCode(existingList: PhotoboothQrRecord[]): string {
    const used = new Set(existingList.map((r) => r.shareCode.toUpperCase()));
    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate = generateShortShareCode(6);
      if (!used.has(candidate)) return candidate;
    }
    return generateShortShareCode(6);
  }

  function hydrateFormFromQrRecord(rec: PhotoboothQrRecord) {
    const preset = getPresetById(rec.presetId);
    const hydrated = hydratePayloadFromDbRow({
      share_code: rec.shareCode,
      preset_id: rec.presetId,
      banner_title: rec.bannerTitle,
      banner_subtitle: rec.bannerSubtitle ?? null,
      auto_stickers: rec.autoStickers,
    });

    const normalizedCode = rec.shareCode.trim().toUpperCase();
    const nextTitle = hydrated?.title || rec.bannerTitle || preset.name;
    const nextSubtitle = hydrated?.subtitle || "";
    const nextFilterId: PhotoboothFilterId =
      hydrated?.filterId || preset.defaultFilterId || "original";
    const nextLocation =
      hydrated?.locationLabel || preset.defaultLocation || "Parañaque City";
    const nextAutoStickers = hydrated?.autoStickers ?? rec.autoStickers;
    const nextLeftPolaroidUrl = hydrated?.leftPolaroidUrl || "";
    const nextRightPolaroidUrl = hydrated?.rightPolaroidUrl || "";
    const nextLeftCaption =
      hydrated?.leftCaption || preset.defaultPolaroidCaptions?.[0] || "";
    const nextRightCaption =
      hydrated?.rightCaption || preset.defaultPolaroidCaptions?.[1] || "";
    const nextScrapbookImgUrl = hydrated?.scrapbookImageUrl || "";
    const nextScrapbookTitle =
      hydrated?.scrapbookTitle || preset.defaultScrapbookTitle || "";
    const nextScrapbookText =
      hydrated?.scrapbookText || preset.defaultScrapbookText || "";
    const nextEnvelopeLetter =
      hydrated?.envelopeLetter || preset.defaultEnvelopeLetter || "";

    setQrShareCode(normalizedCode);
    setQrPresetId(preset.id);
    setQrTitle(nextTitle);
    setQrSubtitle(nextSubtitle);
    setQrFilterId(nextFilterId);
    setQrLocation(nextLocation);
    setQrAutoStickers(nextAutoStickers);
    setQrLeftPolaroidUrl(nextLeftPolaroidUrl);
    setQrRightPolaroidUrl(nextRightPolaroidUrl);
    setQrLeftCaption(nextLeftCaption);
    setQrRightCaption(nextRightCaption);
    setQrScrapbookImgUrl(nextScrapbookImgUrl);
    setQrScrapbookTitle(nextScrapbookTitle);
    setQrScrapbookText(nextScrapbookText);
    setQrEnvelopeLetter(nextEnvelopeLetter);
    setQrLinkedCode(normalizedCode);
    setQrTouched(false);
    setQrSavedSnapshot(
      buildQrSnapshot({
        shareCode: normalizedCode,
        presetId: preset.id,
        title: nextTitle,
        subtitle: nextSubtitle,
        filterId: nextFilterId,
        location: nextLocation,
        autoStickers: nextAutoStickers,
        leftPolaroidUrl: nextLeftPolaroidUrl,
        rightPolaroidUrl: nextRightPolaroidUrl,
        leftCaption: nextLeftCaption,
        rightCaption: nextRightCaption,
        scrapbookImgUrl: nextScrapbookImgUrl,
        scrapbookTitle: nextScrapbookTitle,
        scrapbookText: nextScrapbookText,
        envelopeLetter: nextEnvelopeLetter,
      })
    );
  }

  function findLinkedQrForInquiry(
    inq: InquiryRecord,
    parsed: ParsedInquiryPhotobooth,
    records: PhotoboothQrRecord[]
  ): PhotoboothQrRecord | null {
    if (inq.linkedOrderId) {
      const byOrder = records.find((r) => r.orderId === inq.linkedOrderId);
      if (byOrder) return byOrder;
    }
    if (parsed.shareCode) {
      const byCode = records.find(
        (r) => r.shareCode.toUpperCase() === parsed.shareCode!.toUpperCase()
      );
      if (byCode) return byCode;
    }
    return null;
  }

  function openInquiryModal(inq: InquiryRecord) {
    setSelected(inq);
    setQuotePrice(String(inq.finalPrice || inq.estimatedPrice || 0));
    setZoneId(null);
    setStreet("");
    setPaymentMethod("GCash");
    setCopiedKey(null);
    setQrTouched(false);

    const parsed = parseInquiryPhotobooth(inq);
    const matchedQr = findLinkedQrForInquiry(inq, parsed, qrRecords);

    if (matchedQr) {
      setQrMode("reuse");
      setIsQrPanelOpen(true);
      hydrateFormFromQrRecord(matchedQr);
    } else {
      const wantsCozyFallback =
        !parsed.presetId &&
        Boolean(
          parsed.envelopeLetter ||
            parsed.leftPolaroidUrl ||
            parsed.rightPolaroidUrl ||
            parsed.scrapbookImageUrl
        );
      const defaultPreset = getPresetById(
        parsed.presetId ||
          (wantsCozyFallback ? "cozy-polaroid" : PHOTOBOOTH_PRESETS[0].id)
      );

      setQrMode("create");
      setIsQrPanelOpen(parsed.hasAddon);
      setQrLinkedCode(null);
      setQrSavedSnapshot("");
      setQrShareCode(parsed.shareCode || generateUniqueShareCode(qrRecords));
      setQrPresetId(defaultPreset.id);
      setQrTitle(parsed.title || `For ${inq.customerName}`);
      setQrSubtitle(parsed.subtitle || "");
      setQrFilterId(defaultPreset.defaultFilterId || "original");
      setQrLocation(defaultPreset.defaultLocation || "Parañaque City");
      setQrAutoStickers(parsed.autoStickers ?? true);
      setQrLeftPolaroidUrl(parsed.leftPolaroidUrl || inq.images[0] || "");
      setQrRightPolaroidUrl(parsed.rightPolaroidUrl || inq.images[1] || "");
      setQrLeftCaption(
        defaultPreset.defaultPolaroidCaptions?.[0] || "us forever ♡"
      );
      setQrRightCaption(
        defaultPreset.defaultPolaroidCaptions?.[1] || "my favorite day ✿"
      );
      setQrScrapbookImgUrl(parsed.scrapbookImageUrl || inq.images[2] || "");
      setQrScrapbookTitle(
        defaultPreset.defaultScrapbookTitle || "Our Little Note"
      );
      setQrScrapbookText(defaultPreset.defaultScrapbookText || "");
      setQrEnvelopeLetter(
        parsed.envelopeLetter || defaultPreset.defaultEnvelopeLetter || ""
      );
    }
  }

  function handleSwitchQrMode(mode: "create" | "reuse") {
    setQrMode(mode);
    if (mode === "create") {
      setQrLinkedCode(null);
      setQrSavedSnapshot("");
      setQrTouched(true);
      if (
        !qrShareCode ||
        qrRecords.some(
          (r) => r.shareCode.toUpperCase() === qrShareCode.trim().toUpperCase()
        )
      ) {
        setQrShareCode(generateUniqueShareCode(qrRecords));
      }
    } else if (qrRecords.length > 0) {
      const target =
        qrRecords.find((r) => r.shareCode === qrLinkedCode) || qrRecords[0];
      hydrateFormFromQrRecord(target);
    }
  }

  function handlePresetChangeByName(presetName: string) {
    const found = PHOTOBOOTH_PRESETS.find((p) => p.name === presetName);
    if (!found) return;
    setQrPresetId(found.id);
    setQrTouched(true);
    if (found.defaultLocation && !qrLocation.trim()) {
      setQrLocation(found.defaultLocation);
    }
    if (found.layoutVariant === "cozy-polaroid") {
      if (!qrLeftCaption.trim()) {
        setQrLeftCaption(found.defaultPolaroidCaptions?.[0] || "us forever ♡");
      }
      if (!qrRightCaption.trim()) {
        setQrRightCaption(
          found.defaultPolaroidCaptions?.[1] || "my favorite day ✿"
        );
      }
      if (!qrScrapbookTitle.trim()) {
        setQrScrapbookTitle(found.defaultScrapbookTitle || "Our Little Note");
      }
      if (!qrScrapbookText.trim()) {
        setQrScrapbookText(found.defaultScrapbookText || "");
      }
      if (!qrEnvelopeLetter.trim()) {
        setQrEnvelopeLetter(found.defaultEnvelopeLetter || "");
      }
    }
  }

  const normalizedQrShareCode = qrShareCode.trim().toUpperCase();
  const isCodeFormatValid = isShortShareCode(normalizedQrShareCode);
  const currentQrSnapshot = buildQrSnapshot({
    shareCode: normalizedQrShareCode,
    presetId: qrPresetId,
    title: qrTitle,
    subtitle: qrSubtitle,
    filterId: qrFilterId,
    location: qrLocation,
    autoStickers: qrAutoStickers,
    leftPolaroidUrl: qrLeftPolaroidUrl,
    rightPolaroidUrl: qrRightPolaroidUrl,
    leftCaption: qrLeftCaption,
    rightCaption: qrRightCaption,
    scrapbookImgUrl: qrScrapbookImgUrl,
    scrapbookTitle: qrScrapbookTitle,
    scrapbookText: qrScrapbookText,
    envelopeLetter: qrEnvelopeLetter,
  });

  const isCurrentCodeSaved = Boolean(
    qrLinkedCode && qrLinkedCode.toUpperCase() === normalizedQrShareCode
  );
  const hasUnsavedQrChanges =
    isCurrentCodeSaved && qrSavedSnapshot !== currentQrSnapshot;

  const hasBase64ImageInMeta = [
    qrLeftPolaroidUrl,
    qrRightPolaroidUrl,
    qrScrapbookImgUrl,
  ].some((u) => /^data:image\//i.test(u.trim()));

  function validateQrFieldsBeforeSave(): {
    ok: boolean;
    error?: string;
    cleanCode?: string;
  } {
    const cleanCode = qrShareCode.trim().toUpperCase();
    if (!cleanCode) {
      return { ok: false, error: "Please generate or enter a share code." };
    }
    if (!isShortShareCode(cleanCode)) {
      return {
        ok: false,
        error:
          'Share code must match "FAZZYU-PB-XXXX" (4 to 12 letters/numbers). Click Refresh to generate one.',
      };
    }
    if (!qrTitle.trim()) {
      return {
        ok: false,
        error: "Please enter a banner title for this QR photobooth.",
      };
    }

    const existsInDb = qrRecords.some(
      (r) => r.shareCode.toUpperCase() === cleanCode
    );
    if (qrMode === "create" && !isCurrentCodeSaved && existsInDb) {
      return {
        ok: false,
        error: `Code "${cleanCode}" already exists in Supabase. Switch to "Reuse Existing QR" to edit it, or click Refresh for a new code.`,
      };
    }

    return { ok: true, cleanCode };
  }

  async function persistQrRecord(
    orderIdOverride?: string | null
  ): Promise<{ ok: boolean; code?: string; error?: string }> {
    if (!selected) return { ok: false, error: "No inquiry selected." };

    const validation = validateQrFieldsBeforeSave();
    if (!validation.ok || !validation.cleanCode) {
      return { ok: false, error: validation.error };
    }

    const cleanCode = validation.cleanCode;
    const activePreset = getPresetById(qrPresetId);
    const isCozy = activePreset.layoutVariant === "cozy-polaroid";
    const encodedSubtitle = encodePhotoboothSubtitleMeta(qrSubtitle, {
      filterId: qrFilterId,
      locationLabel: qrLocation,
      ...(isCozy
        ? {
            leftPolaroidUrl: qrLeftPolaroidUrl,
            rightPolaroidUrl: qrRightPolaroidUrl,
            leftCaption: qrLeftCaption,
            rightCaption: qrRightCaption,
            scrapbookImageUrl: qrScrapbookImgUrl,
            scrapbookTitle: qrScrapbookTitle,
            scrapbookText: qrScrapbookText,
            envelopeLetter: qrEnvelopeLetter,
          }
        : qrEnvelopeLetter.trim()
        ? { envelopeLetter: qrEnvelopeLetter }
        : {}),
    });

    const targetOrderId =
      orderIdOverride !== undefined ? orderIdOverride : selected.linkedOrderId;

    await savePhotoboothQrCode({
      shareCode: cleanCode,
      presetId: activePreset.id,
      bannerTitle: qrTitle.trim().slice(0, 80),
      bannerSubtitle: encodedSubtitle || undefined,
      autoStickers: qrAutoStickers,
      customerId: selected.customerId,
      orderId: targetOrderId,
    });

    setQrShareCode(cleanCode);
    setQrLinkedCode(cleanCode);
    setQrSavedSnapshot(currentQrSnapshot);
    setQrTouched(false);
    await loadQrRecords();

    return { ok: true, code: cleanCode };
  }

  async function handleSaveQrCode() {
    if (!selected) return;
    setIsSavingQr(true);
    try {
      const result = await persistQrRecord(selected.linkedOrderId);
      if (!result.ok || !result.code) {
        toast.error(result.error || "Could not save QR code.");
        return;
      }
      toast.success(`Photobooth QR saved to Supabase: ${result.code}`);
    } catch (err: any) {
      console.error("Failed to save QR photobooth:", err);
      toast.error(
        err?.message ||
          "Could not save QR code. Check RLS policies and verify photobooth_qr_code.banner_subtitle is type text."
      );
    } finally {
      setIsSavingQr(false);
    }
  }

  async function handleCopy(text: string, key: "code" | "link") {
    if (!isCurrentCodeSaved) {
      toast.error('Click "Save QR to DB" first so this code works live.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(
        key === "code" ? "Unlock code copied!" : "Direct link copied!"
      );
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast.error("Clipboard unavailable. Please copy manually.");
    }
  }

  async function handleDownloadQrPng() {
    if (!isCurrentCodeSaved || !qrLinkedCode) {
      toast.error('Click "Save QR to DB" first before downloading the QR code.');
      return;
    }
    try {
      const response = await fetch(getQrPngUrl(qrLinkedCode));
      if (!response.ok) throw new Error("Failed to fetch QR image");
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `fazzyu-qr-${qrLinkedCode.toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
      toast.success("QR code PNG downloaded!");
    } catch {
      toast.error(
        "Could not download QR image. Check your internet connection or copy the link instead."
      );
    }
  }

  const zoneOptions = [
    "Unassigned / Other Area",
    ...deliveryZones.map((z) => formatZoneOption(z)),
  ];

  const selectedZone = deliveryZones.find((z) => z.id === zoneId) ?? null;
  const selectedZoneLabel = selectedZone
    ? formatZoneOption(selectedZone)
    : "Unassigned / Other Area";

  function handleZoneSelect(label: string) {
    if (label === "Unassigned / Other Area") {
      setZoneId(null);
      return;
    }
    const found = deliveryZones.find((z) => formatZoneOption(z) === label);
    setZoneId(found ? found.id : null);
  }

  async function handleApproveAndConvert() {
    if (!selected) return;
    const finalAmount = Math.max(0, Number(quotePrice) || 0);
    if (finalAmount <= 0) {
      toast.error("Please enter a valid final quoted price greater than ₱0.");
      return;
    }

    const parsed =
      parsedByInquiryId.get(selected.inquiryId) ||
      parseInquiryPhotobooth(selected);
    const shouldSaveQr =
      isQrPanelOpen &&
      (Boolean(parsed.hasAddon) || isCurrentCodeSaved || qrTouched) &&
      (!isCurrentCodeSaved || hasUnsavedQrChanges);

    if (shouldSaveQr) {
      const qrCheck = validateQrFieldsBeforeSave();
      if (!qrCheck.ok) {
        toast.error(qrCheck.error || "Please fix the QR Photobooth fields.");
        return;
      }
    }

    setIsProcessing(true);
    try {
      // 1. Update customization_inquiry with final_price & Completed status
      const { error: inqErr } = await supabase
        .from("customization_inquiry")
        .update({
          final_price: finalAmount,
          status: "Completed",
        })
        .eq("inquiry_id", selected.inquiryId);

      if (inqErr) throw inqErr;

      // 2. If not already linked to an order, create `#YC-CUST-XXXX`
      let targetOrderId = selected.linkedOrderId;
      if (!targetOrderId) {
        targetOrderId = `#YC-CUST-${Math.floor(1000 + Math.random() * 9000)}`;
        const { error: orderErr } = await supabase.from("orders").insert({
          order_id: targetOrderId,
          customer_id: selected.customerId,
          inquiry_id: selected.inquiryId,
          zone_id: zoneId,
          payment_method: paymentMethod,
          status: "Pending",
          street: street.trim() ? street.trim().slice(0, 100) : null,
          notes: `Converted from Inquiry #${selected.inquiryId} (${selected.submissionMethod})`,
        });

        if (orderErr) throw orderErr;
      }

      // 3. Save unsaved/edited QR record directly with the order_id, or link already-saved code
      if (shouldSaveQr) {
        try {
          const qrSaveRes = await persistQrRecord(targetOrderId);
          if (!qrSaveRes.ok) {
            setSelected((prev) =>
              prev ? { ...prev, linkedOrderId: targetOrderId } : prev
            );
            toast.warning(
              `Order ${targetOrderId} saved, but QR failed to save: ${qrSaveRes.error}`
            );
            await loadInquiries();
            return;
          }
        } catch (qrErr: any) {
          setSelected((prev) =>
            prev ? { ...prev, linkedOrderId: targetOrderId } : prev
          );
          toast.warning(
            `Order ${targetOrderId} saved, but QR failed to save: ${
              qrErr?.message || "Unknown Supabase error"
            }`
          );
          await loadInquiries();
          return;
        }
      } else if (isCurrentCodeSaved && qrLinkedCode && targetOrderId) {
        const { data: linkedRows, error: qrLinkErr } = await supabase
          .from("photobooth_qr_code")
          .update({
            order_id: targetOrderId,
            customer_id: selected.customerId,
          })
          .eq("share_code", qrLinkedCode)
          .select("qr_code_id");

        if (qrLinkErr || !linkedRows || linkedRows.length === 0) {
          console.error("Failed to link QR code to order:", qrLinkErr);
          setSelected((prev) =>
            prev ? { ...prev, linkedOrderId: targetOrderId } : prev
          );
          toast.warning(
            `Order ${targetOrderId} saved, but linking QR ${qrLinkedCode} failed (${
              qrLinkErr?.message || "0 rows updated — check RLS UPDATE policy"
            }).`
          );
          await loadInquiries();
          return;
        }
      }

      toast.success(
        `Inquiry #${selected.inquiryId} approved at ₱${finalAmount.toLocaleString()} → Order ${targetOrderId}!`
      );
      setSelected(null);
      await loadInquiries();
    } catch (err: any) {
      console.error("Failed to approve inquiry:", err);
      toast.error(err?.message || "Failed to convert inquiry to order.");
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleDeclineInquiry() {
    if (!selected) return;
    setIsProcessing(true);
    try {
      const { error } = await supabase
        .from("customization_inquiry")
        .update({ status: "Cancelled" })
        .eq("inquiry_id", selected.inquiryId);

      if (error) throw error;
      toast.success(`Inquiry #${selected.inquiryId} marked as Cancelled.`);
      setSelected(null);
      await loadInquiries();
    } catch (err: any) {
      console.error("Failed to decline inquiry:", err);
      toast.error(err?.message || "Failed to cancel inquiry.");
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleConfirmDeleteInquiry() {
    if (!inquiryToDelete) return;
    const targetId = inquiryToDelete.inquiryId;

    setIsDeleting(true);
    try {
      // 1. Detach foreign keys on linked orders & ai_design rows so delete cannot fail on FK checks
      await supabase
        .from("orders")
        .update({ inquiry_id: null })
        .eq("inquiry_id", targetId);

      await supabase
        .from("ai_design")
        .update({ inquiry_id: null })
        .eq("inquiry_id", targetId);

      // 2. Delete dependent child records
      await supabase
        .from("inquiry_material")
        .delete()
        .eq("inquiry_id", targetId);

      await supabase
        .from("reference_image")
        .delete()
        .eq("inquiry_id", targetId);

      // 3. Delete the inquiry record itself
      const { error } = await supabase
        .from("customization_inquiry")
        .delete()
        .eq("inquiry_id", targetId);

      if (error) throw error;

      setInquiries((prev) => prev.filter((i) => i.inquiryId !== targetId));
      if (selected?.inquiryId === targetId) setSelected(null);
      setInquiryToDelete(null);
      toast.success(`Inquiry #INQ-${targetId} permanently deleted.`);
    } catch (err: any) {
      console.error("Failed to delete inquiry:", err);
      toast.error(err?.message || "Failed to delete inquiry.");
    } finally {
      setIsDeleting(false);
    }
  }

  const parsedByInquiryId = new Map<number, ParsedInquiryPhotobooth>();
  for (const inq of inquiries) {
    parsedByInquiryId.set(inq.inquiryId, parseInquiryPhotobooth(inq));
  }

  const filtered = inquiries.filter((inq) => {
    const q = search.toLowerCase();
    const parsed = parsedByInquiryId.get(inq.inquiryId);
    const linkedQr = parsed
      ? findLinkedQrForInquiry(inq, parsed, qrRecords)
      : null;

    const matchesSearch =
      !q ||
      String(inq.inquiryId).includes(q) ||
      inq.customerName.toLowerCase().includes(q) ||
      inq.arrangement.toLowerCase().includes(q) ||
      inq.additionalInstructions.toLowerCase().includes(q) ||
      (inq.linkedOrderId && inq.linkedOrderId.toLowerCase().includes(q)) ||
      (linkedQr && linkedQr.shareCode.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (filter === "unconverted") {
      return !inq.linkedOrderId && inq.status !== "Cancelled";
    }
    if (filter === "ai") return inq.submissionMethod === "AI Chat";
    if (filter === "form") return inq.submissionMethod === "Form";
    if (filter === "photobooth") {
      return Boolean(parsed?.hasAddon || linkedQr);
    }
    if (filter === "cancelled") return inq.status === "Cancelled";
    return true;
  });

  const unconvertedCount = inquiries.filter(
    (i) => !i.linkedOrderId && i.status !== "Cancelled"
  ).length;
  const photoboothCount = inquiries.filter((i) => {
    const p = parsedByInquiryId.get(i.inquiryId);
    return Boolean(p?.hasAddon || findLinkedQrForInquiry(i, p!, qrRecords));
  }).length;

  const activeSelectedParsed = selected
    ? parsedByInquiryId.get(selected.inquiryId) ||
      parseInquiryPhotobooth(selected)
    : null;
  const activeQrPreset = getPresetById(qrPresetId);
  const isCozySelected = activeQrPreset.layoutVariant === "cozy-polaroid";
  const activeQrFilter =
    PHOTOBOOTH_FILTERS.find((f) => f.id === qrFilterId) ||
    PHOTOBOOTH_FILTERS[0];

  const qrReuseOptionLabels = qrRecords.map((r) => {
    const orderTag = r.orderId ? ` • ${r.orderId}` : "";
    return `${r.shareCode} — ${r.bannerTitle || r.presetId}${orderTag} (${
      r.scanCount ?? 0
    } scans)`;
  });
  const currentReuseLabel =
    qrReuseOptionLabels.find((lbl) =>
      lbl.startsWith(`${(qrLinkedCode || normalizedQrShareCode)} — `)
    ) ||
    qrReuseOptionLabels[0] ||
    "No existing QR codes";

  const unlinkedCustomerQrCount = selected?.customerId
    ? qrRecords.filter(
        (r) => !r.orderId && r.customerId === selected.customerId
      ).length
    : 0;

  return (
    <div className="text-white">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Customization Inquiries
          </h1>
          <p className="font-['Roboto',sans-serif] text-[18px] text-white/75">
            Review AI Chat and Custom Form requests, manage QR Photobooth add-ons, finalize quoted prices, and convert inquiries into active orders.
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        {[
          {
            key: "unconverted",
            label: `Needs Quote / Action (${unconvertedCount})`,
          },
          { key: "all", label: `All Inquiries (${inquiries.length})` },
          { key: "photobooth", label: `QR Photobooth (${photoboothCount})` },
          { key: "ai", label: "AI Chat Requests" },
          { key: "form", label: "Form Requests" },
          { key: "cancelled", label: "Cancelled" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key as any)}
            className={`h-[44px] px-4 rounded-[12px] border text-sm transition-colors cursor-pointer ${
              filter === t.key
                ? "bg-[#ca498c]/20 border-[#ca498c]/60 text-white"
                : "bg-[#140e11] border-white/20 text-white/60 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}

        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Inquiry ID, Customer, Arrangement, QR Code..."
            className="w-full h-[44px] pl-10 pr-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#140e11] border border-white/15 rounded-[16px] overflow-x-auto shadow-xl">
        <div className="min-w-[920px]">
          <div className="grid grid-cols-8 px-6 py-4 border-b border-white/10 text-xs font-medium text-white/50 uppercase tracking-wider">
            <span>Inquiry ID</span>
            <span>Source</span>
            <span>Customer</span>
            <span>Arrangement</span>
            <span>Est. / Final Price</span>
            <span>Linked Order</span>
            <span className="text-right">Status</span>
            <span className="text-right">Actions</span>
          </div>

          {loading ? (
            <div className="py-20 flex items-center justify-center gap-2 text-white/50">
              <Loader2 className="w-5 h-5 animate-spin" />
              Loading inquiries...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center text-white/40 text-base">
              No customization inquiries match this filter.
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {filtered.map((inq) => {
                const parsed = parsedByInquiryId.get(inq.inquiryId);
                const linkedQr = parsed
                  ? findLinkedQrForInquiry(inq, parsed, qrRecords)
                  : null;

                return (
                  <div
                    key={inq.inquiryId}
                    onClick={() => openInquiryModal(inq)}
                    className="grid grid-cols-8 px-6 py-4 items-center text-sm text-white/90 hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <span className="font-semibold text-[#ca498c]">
                      #INQ-{inq.inquiryId}
                    </span>
                    <span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                          inq.submissionMethod === "AI Chat"
                            ? "bg-purple-500/20 text-purple-300"
                            : "bg-blue-500/20 text-blue-300"
                        }`}
                      >
                        {inq.submissionMethod === "AI Chat" ? (
                          <Sparkles className="w-3 h-3" />
                        ) : (
                          <FileText className="w-3 h-3" />
                        )}
                        {inq.submissionMethod}
                      </span>
                    </span>
                    <div className="pr-2">
                      <p className="truncate">{inq.customerName}</p>
                      {inq.customerPhone && (
                        <p className="text-[11px] text-white/45">
                          {inq.customerPhone}
                        </p>
                      )}
                    </div>
                    <div className="pr-2 min-w-0">
                      <p className="truncate">{inq.arrangement}</p>
                      {(parsed?.hasAddon || linkedQr) && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#c99267]/20 text-[#f5e3d3] border border-[#c99267]/40">
                            <QrCode className="w-2.5 h-2.5" />
                            {linkedQr
                              ? linkedQr.shareCode
                              : parsed?.addonPrice
                              ? `QR Add-On (+₱${parsed.addonPrice})`
                              : "QR Photobooth Add-On"}
                          </span>
                        </div>
                      )}
                    </div>
                    <span className="font-medium">
                      ₱{(inq.finalPrice || inq.estimatedPrice).toLocaleString()}
                    </span>
                    <span>
                      {inq.linkedOrderId ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(
                              `/admin/order-list/${encodeURIComponent(
                                inq.linkedOrderId!
                              )}`
                            );
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:underline cursor-pointer"
                        >
                          {inq.linkedOrderId}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="text-xs text-white/40">
                          Not converted
                        </span>
                      )}
                    </span>
                    <div className="flex justify-end">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                          inq.status === "Completed"
                            ? "bg-emerald-500/20 text-emerald-400"
                            : inq.status === "Cancelled"
                            ? "bg-red-500/20 text-red-400"
                            : "bg-amber-500/20 text-amber-400"
                        }`}
                      >
                        {inq.status}
                      </span>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        title="Delete Inquiry"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInquiryToDelete(inq);
                        }}
                        className="p-2 rounded-[8px] text-white/45 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Inquiry Review & Quote Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-[#140e11] border border-white/25 rounded-[18px] p-6 sm:p-7 w-full max-w-[760px] flex flex-col gap-5 my-8 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-['Crimson_Text',serif] text-[32px] sm:text-[34px] text-white leading-none">
                    Inquiry #INQ-{selected.inquiryId}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs bg-white/10 text-white/80">
                    {selected.submissionMethod}
                  </span>
                  {activeSelectedParsed?.hasAddon && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#c99267]/25 text-[#f5e3d3] border border-[#c99267]/50">
                      <QrCode className="w-3 h-3" /> QR Photobooth Add-On
                      {activeSelectedParsed.addonPrice
                        ? ` (+₱${activeSelectedParsed.addonPrice})`
                        : ""}
                    </span>
                  )}
                </div>
                <p className="text-sm text-white/60 mt-1">
                  {selected.customerName}
                  {selected.customerPhone ? ` • ${selected.customerPhone}` : ""}
                  {selected.customerEmail ? ` • ${selected.customerEmail}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="shrink-0 bg-black/30 border border-white/10 rounded-[12px] p-4 flex flex-col gap-3">
              <div>
                <p className="text-xs text-white/50 uppercase">Arrangement</p>
                <p className="text-base font-semibold text-white">
                  {selected.arrangement}
                </p>
              </div>

              {selected.additionalInstructions && (
                <div>
                  <p className="text-xs text-white/50 uppercase">
                    Customer Instructions
                  </p>
                  <p className="text-sm text-white/85 whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {selected.additionalInstructions}
                  </p>
                </div>
              )}

              {activeSelectedParsed?.hasAddon &&
                (activeSelectedParsed.isStructured ||
                  activeSelectedParsed.shareCode) && (
                  <div className="bg-[#c99267]/10 border border-[#c99267]/35 rounded-[10px] p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[#f5e3d3] uppercase font-semibold tracking-wider flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-[#c99267]" />
                        Parsed QR Photobooth Request
                      </p>
                      {activeSelectedParsed.isCustomTheme && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                          Custom Theme Requested — pick closest preset below
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-white/80 pt-1">
                      {activeSelectedParsed.themeRaw && (
                        <p>
                          <span className="text-white/50">Theme:</span>{" "}
                          {activeSelectedParsed.themeRaw}
                        </p>
                      )}
                      {activeSelectedParsed.title && (
                        <p>
                          <span className="text-white/50">Banner Title:</span>{" "}
                          {activeSelectedParsed.title}
                        </p>
                      )}
                      {activeSelectedParsed.subtitle && (
                        <p>
                          <span className="text-white/50">Subtitle:</span>{" "}
                          {activeSelectedParsed.subtitle}
                        </p>
                      )}
                      {activeSelectedParsed.isStructured && (
                        <p>
                          <span className="text-white/50">Auto-Stickers:</span>{" "}
                          {activeSelectedParsed.autoStickers ? "Yes" : "No"}
                        </p>
                      )}
                      {activeSelectedParsed.shareCode && (
                        <p>
                          <span className="text-white/50">Code:</span>{" "}
                          <span className="font-mono text-[#f5e3d3]">
                            {activeSelectedParsed.shareCode}
                          </span>
                        </p>
                      )}
                    </div>
                    {activeSelectedParsed.envelopeLetter && (
                      <div className="text-white/85 pt-1 flex items-start gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-[#c99267] mt-0.5 flex-shrink-0" />
                        <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                          {activeSelectedParsed.envelopeLetter}
                        </span>
                      </div>
                    )}
                    {activeSelectedParsed.envelopeLetter && !isCozySelected && (
                      <p className="text-[11px] text-amber-300/90 pt-1">
                        Tip: Select &quot;Warm Cocoa Polaroid&quot; below to display the hanging envelope &amp; scrapbook card layout.
                      </p>
                    )}
                  </div>
                )}

              {selected.aiPrompts.length > 0 && (
                <div className="bg-[#ca498c]/10 border border-[#ca498c]/30 rounded-[10px] p-3">
                  <p className="text-xs text-[#ca498c] uppercase font-semibold mb-1">
                    AI Design Prompt
                  </p>
                  <p className="text-sm text-white/90">
                    {selected.aiPrompts.join(" | ")}
                  </p>
                </div>
              )}

              {selected.materials.length > 0 && (
                <div>
                  <p className="text-xs text-white/50 uppercase mb-1 flex items-center gap-1">
                    <Package className="w-3.5 h-3.5 text-[#ca498c]" />
                    Selected Materials
                  </p>
                  <div className="space-y-1">
                    {selected.materials.map((m) => (
                      <div
                        key={m.materialId}
                        className="flex justify-between text-xs text-white/80"
                      >
                        <span>
                          {m.name} ({m.quantity} {m.unit})
                        </span>
                        <span>
                          ₱{(m.quantity * m.unitPrice).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selected.images.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] text-white/50 uppercase">
                    Attached Photos{" "}
                    {isQrPanelOpen && isCozySelected
                      ? "(Quick-assign to Cozy Polaroid slots)"
                      : ""}
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {selected.images.map((url, idx) => (
                      <div key={idx} className="flex flex-col gap-1">
                        <img
                          src={url}
                          alt={`Attachment ${idx + 1}`}
                          className="w-24 h-24 object-cover rounded-[8px] border border-white/20"
                        />
                        {isQrPanelOpen && isCozySelected && (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setQrLeftPolaroidUrl(url);
                                setQrTouched(true);
                                toast.success("Set as Left Polaroid.");
                              }}
                              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-[#c99267]/40 text-[9px] text-white cursor-pointer"
                            >
                              L
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setQrRightPolaroidUrl(url);
                                setQrTouched(true);
                                toast.success("Set as Right Polaroid.");
                              }}
                              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-[#c99267]/40 text-[9px] text-white cursor-pointer"
                            >
                              R
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setQrScrapbookImgUrl(url);
                                setQrTouched(true);
                                toast.success("Set as Scrapbook Photo.");
                              }}
                              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-[#c99267]/40 text-[9px] text-white cursor-pointer"
                            >
                              Card
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ── QR Photobooth Fulfillment Panel (Create New or Reuse Existing) ── */}
            <div className="shrink-0 border border-[#c99267]/40 bg-[#1c1310]/70 rounded-[14px]">
              <button
                type="button"
                onClick={() => setIsQrPanelOpen((o) => !o)}
                className={`w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors cursor-pointer ${
                  isQrPanelOpen ? "rounded-t-[14px]" : "rounded-[14px]"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 text-left">
                  <QrCode className="w-4 h-4 text-[#c99267] flex-shrink-0" />
                  <span className="text-sm font-semibold text-[#f5e3d3]">
                    QR Photobooth Setup
                  </span>
                  {isCurrentCodeSaved && !hasUnsavedQrChanges ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono">
                      Saved: {qrLinkedCode}
                    </span>
                  ) : hasUnsavedQrChanges ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-medium">
                      Unsaved changes
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-medium">
                      Not saved to DB yet
                    </span>
                  )}
                </div>
                {isQrPanelOpen ? (
                  <ChevronUp className="w-4 h-4 text-white/60" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-white/60" />
                )}
              </button>

              {isQrPanelOpen && (
                <div className="p-4 pt-2 border-t border-white/10 space-y-4">
                  {qrLoadError && (
                    <div className="flex items-start gap-2 rounded-[10px] border border-red-500/40 bg-red-500/10 p-2.5 text-[11px] text-red-200">
                      <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                      <span>
                        Could not read `photobooth_qr_code`: {qrLoadError}
                      </span>
                    </div>
                  )}

                  {!isCurrentCodeSaved &&
                    unlinkedCustomerQrCount > 0 &&
                    qrMode === "create" && (
                      <div className="flex items-start gap-2 rounded-[10px] border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
                        <span>
                          This customer already has {unlinkedCustomerQrCount}{" "}
                          unlinked QR record(s). Switch to{" "}
                          <strong>Reuse Existing QR</strong> if you meant to
                          attach one instead of creating a new code.
                        </span>
                      </div>
                    )}

                  {hasBase64ImageInMeta && (
                    <div className="flex items-start gap-2 rounded-[10px] border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
                      <span>
                        One or more Cozy Polaroid image fields contain a raw{" "}
                        <code>data:image/</code> string instead of an HTTPS URL.
                        Large base64 strings may fail to save or slow down QR
                        loading.
                      </span>
                    </div>
                  )}

                  {/* Create vs Reuse Toggle */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSwitchQrMode("create")}
                      className={`px-3 py-1.5 rounded-[10px] text-xs font-medium border flex items-center gap-1.5 cursor-pointer transition-colors ${
                        qrMode === "create"
                          ? "bg-[#c99267]/25 border-[#c99267] text-white"
                          : "bg-black/30 border-white/15 text-white/65 hover:text-white"
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" /> Create New Code
                    </button>
                    <button
                      type="button"
                      disabled={qrRecords.length === 0}
                      onClick={() => handleSwitchQrMode("reuse")}
                      className={`px-3 py-1.5 rounded-[10px] text-xs font-medium border flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                        qrMode === "reuse"
                          ? "bg-[#c99267]/25 border-[#c99267] text-white"
                          : "bg-black/30 border-white/15 text-white/65 hover:text-white"
                      }`}
                    >
                      <QrCode className="w-3.5 h-3.5" /> Reuse Existing QR (
                      {qrRecords.length})
                    </button>
                  </div>

                  {qrMode === "reuse" && qrRecords.length > 0 && (
                    <div>
                      <label className="block text-xs text-white/70 mb-1">
                        Select Existing Photobooth QR Record
                      </label>
                      <AdminDropdown
                        options={qrReuseOptionLabels}
                        value={currentReuseLabel}
                        onChange={(label) => {
                          const code = label.split(" — ")[0];
                          const found = qrRecords.find(
                            (r) => r.shareCode === code
                          );
                          if (found) hydrateFormFromQrRecord(found);
                        }}
                      />
                    </div>
                  )}

                  {/* Code & Theme Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-white/70 mb-1">
                        Unlock Share Code
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          value={qrShareCode}
                          onChange={(e) => {
                            const nextVal = e.target.value
                              .toUpperCase()
                              .replace(/\s+/g, "");
                            setQrShareCode(nextVal);
                            setQrTouched(true);
                            if (
                              qrLinkedCode &&
                              nextVal !== qrLinkedCode.toUpperCase()
                            ) {
                              setQrLinkedCode(null);
                              setQrSavedSnapshot("");
                            }
                          }}
                          readOnly={qrMode === "reuse"}
                          placeholder="FAZZYU-PB-XXXXXX"
                          className={`flex-1 min-w-0 h-[42px] px-3 bg-black/45 border rounded-[10px] text-xs font-mono text-[#f5e3d3] outline-none ${
                            qrShareCode && !isCodeFormatValid
                              ? "border-red-500/70 focus:border-red-400"
                              : "border-white/20 focus:border-[#c99267]"
                          }`}
                        />
                        {qrMode === "create" && (
                          <button
                            type="button"
                            title="Generate new code"
                            onClick={() => {
                              setQrShareCode(
                                generateUniqueShareCode(qrRecords)
                              );
                              setQrLinkedCode(null);
                              setQrSavedSnapshot("");
                              setQrTouched(true);
                            }}
                            className="h-[42px] px-3 rounded-[10px] bg-white/10 hover:bg-white/20 border border-white/15 text-white cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {qrShareCode && !isCodeFormatValid && (
                        <p className="text-[10px] text-red-400 mt-1">
                          Format must be FAZZYU-PB-XXXX (4–12 letters/numbers).
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs text-white/70 mb-1">
                        Photobooth Theme Preset
                      </label>
                      <AdminDropdown
                        options={PHOTOBOOTH_PRESETS.map((p) => p.name)}
                        value={activeQrPreset.name}
                        onChange={handlePresetChangeByName}
                      />
                    </div>
                  </div>

                  {/* Title & Subtitle */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-white/70 mb-1">
                        Banner Title (max 80 chars)
                      </label>
                      <input
                        maxLength={80}
                        value={qrTitle}
                        onChange={(e) => {
                          setQrTitle(e.target.value);
                          setQrTouched(true);
                        }}
                        placeholder="e.g. Happy Anniversary!"
                        className="w-full h-[42px] px-3 bg-black/45 border border-white/20 rounded-[10px] text-xs text-white outline-none focus:border-[#c99267]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-white/70 mb-1">
                        Banner Subtitle
                      </label>
                      <input
                        value={qrSubtitle}
                        onChange={(e) => {
                          setQrSubtitle(e.target.value);
                          setQrTouched(true);
                        }}
                        placeholder="e.g. Made with love by Yuri's Craft"
                        className="w-full h-[42px] px-3 bg-black/45 border border-white/20 rounded-[10px] text-xs text-white outline-none focus:border-[#c99267]"
                      />
                    </div>
                  </div>

                  {/* Filter, Location & Auto Stickers */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-xs text-white/70 mb-1">
                        Default Camera Filter
                      </label>
                      <AdminDropdown
                        options={PHOTOBOOTH_FILTERS.map((f) => f.label)}
                        value={activeQrFilter.label}
                        onChange={(label) => {
                          const found = PHOTOBOOTH_FILTERS.find(
                            (f) => f.label === label
                          );
                          if (found) {
                            setQrFilterId(found.id);
                            setQrTouched(true);
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-white/70 mb-1">
                        Location Stamp
                      </label>
                      <input
                        value={qrLocation}
                        onChange={(e) => {
                          setQrLocation(e.target.value);
                          setQrTouched(true);
                        }}
                        placeholder="Parañaque City"
                        className="w-full h-[42px] px-3 bg-black/45 border border-white/20 rounded-[10px] text-xs text-white outline-none focus:border-[#c99267]"
                      />
                    </div>
                    <label className="h-[42px] px-3 rounded-[10px] bg-black/35 border border-white/15 flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={qrAutoStickers}
                        onChange={(e) => {
                          setQrAutoStickers(e.target.checked);
                          setQrTouched(true);
                        }}
                        className="accent-[#c99267]"
                      />
                      Auto-add theme stickers
                    </label>
                  </div>

                  {/* Cozy Polaroid Layout Extra Fields */}
                  {isCozySelected && (
                    <div className="space-y-3 pt-2 border-t border-white/10">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c99267]">
                        Cozy Polaroid &amp; Envelope Details
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-white/65">
                            Left Polaroid Image URL &amp; Caption
                          </label>
                          <input
                            value={qrLeftPolaroidUrl}
                            onChange={(e) => {
                              setQrLeftPolaroidUrl(e.target.value);
                              setQrTouched(true);
                            }}
                            placeholder="https://... (or click L above)"
                            className="w-full h-9 px-3 bg-black/45 border border-white/15 rounded-[8px] text-[11px] text-white outline-none focus:border-[#c99267]"
                          />
                          <input
                            maxLength={28}
                            value={qrLeftCaption}
                            onChange={(e) => {
                              setQrLeftCaption(e.target.value);
                              setQrTouched(true);
                            }}
                            placeholder="us forever ♡"
                            className="w-full h-9 px-3 bg-black/45 border border-white/15 rounded-[8px] text-[11px] text-white outline-none focus:border-[#c99267]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-white/65">
                            Right Polaroid Image URL &amp; Caption
                          </label>
                          <input
                            value={qrRightPolaroidUrl}
                            onChange={(e) => {
                              setQrRightPolaroidUrl(e.target.value);
                              setQrTouched(true);
                            }}
                            placeholder="https://... (or click R above)"
                            className="w-full h-9 px-3 bg-black/45 border border-white/15 rounded-[8px] text-[11px] text-white outline-none focus:border-[#c99267]"
                          />
                          <input
                            maxLength={28}
                            value={qrRightCaption}
                            onChange={(e) => {
                              setQrRightCaption(e.target.value);
                              setQrTouched(true);
                            }}
                            placeholder="my favorite day ✿"
                            className="w-full h-9 px-3 bg-black/45 border border-white/15 rounded-[8px] text-[11px] text-white outline-none focus:border-[#c99267]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-white/65">
                            Scrapbook Card Photo URL &amp; Title
                          </label>
                          <input
                            value={qrScrapbookImgUrl}
                            onChange={(e) => {
                              setQrScrapbookImgUrl(e.target.value);
                              setQrTouched(true);
                            }}
                            placeholder="https://... (or click Card above)"
                            className="w-full h-9 px-3 bg-black/45 border border-white/15 rounded-[8px] text-[11px] text-white outline-none focus:border-[#c99267]"
                          />
                          <input
                            value={qrScrapbookTitle}
                            onChange={(e) => {
                              setQrScrapbookTitle(e.target.value);
                              setQrTouched(true);
                            }}
                            placeholder="Our Little Note"
                            className="w-full h-9 px-3 bg-black/45 border border-white/15 rounded-[8px] text-[11px] text-white outline-none focus:border-[#c99267]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-white/65">
                            Scrapbook Short Message
                          </label>
                          <textarea
                            rows={3}
                            value={qrScrapbookText}
                            onChange={(e) => {
                              setQrScrapbookText(e.target.value);
                              setQrTouched(true);
                            }}
                            placeholder="Warm message displayed under the scrapbook card photo..."
                            className="w-full p-2.5 bg-black/45 border border-white/15 rounded-[8px] text-[11px] text-white outline-none focus:border-[#c99267] resize-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] text-white/65">
                          Secret Hanging Envelope Letter
                        </label>
                        <textarea
                          rows={3}
                          value={qrEnvelopeLetter}
                          onChange={(e) => {
                            setQrEnvelopeLetter(e.target.value);
                            setQrTouched(true);
                          }}
                          placeholder="Full dedication letter opened when the recipient clicks the envelope..."
                          className="w-full p-2.5 bg-black/45 border border-white/15 rounded-[8px] text-xs text-white outline-none focus:border-[#c99267] resize-y"
                        />
                      </div>
                    </div>
                  )}

                  {/* Save + Preview + Copy + Download Bar */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 pt-2 border-t border-white/10">
                    {isCurrentCodeSaved && qrLinkedCode ? (
                      <div className="w-[104px] h-[104px] rounded-[10px] bg-white p-1.5 flex-shrink-0 mx-auto sm:mx-0">
                        <img
                          src={getQrPngUrl(qrLinkedCode)}
                          alt={`QR for ${qrLinkedCode}`}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-[104px] h-[104px] rounded-[10px] border border-dashed border-amber-500/45 bg-black/35 p-2 flex flex-col items-center justify-center text-center gap-1 flex-shrink-0 mx-auto sm:mx-0">
                        <QrCode className="w-6 h-6 text-amber-300/80" />
                        <span className="text-[10px] leading-tight text-amber-200/85">
                          Save to DB to unlock QR
                        </span>
                      </div>
                    )}

                    <div className="flex-1 space-y-2.5">
                      <p className="text-[11px] text-white/60 break-all">
                        Direct link:{" "}
                        <span className="font-mono text-white/85">
                          {isCurrentCodeSaved && qrLinkedCode
                            ? getDirectPhotoboothUrl(qrLinkedCode)
                            : normalizedQrShareCode
                            ? `${getDirectPhotoboothUrl(
                                normalizedQrShareCode
                              )} (not active until saved)`
                            : "—"}
                        </span>
                      </p>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isSavingQr || !isCodeFormatValid}
                          onClick={handleSaveQrCode}
                          className="h-9 px-4 rounded-[10px] bg-[#c99267] hover:bg-[#b57f55] disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          {isSavingQr ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          {isCurrentCodeSaved
                            ? hasUnsavedQrChanges
                              ? "Save Changes to DB"
                              : "Update QR in DB"
                            : "Save QR to DB"}
                        </button>

                        <button
                          type="button"
                          disabled={!isCurrentCodeSaved || !qrLinkedCode}
                          onClick={() =>
                            qrLinkedCode && handleCopy(qrLinkedCode, "code")
                          }
                          className="h-9 px-3 rounded-[10px] bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed text-xs text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedKey === "code" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Copy Code
                        </button>

                        <button
                          type="button"
                          disabled={!isCurrentCodeSaved || !qrLinkedCode}
                          onClick={() =>
                            qrLinkedCode &&
                            handleCopy(
                              getDirectPhotoboothUrl(qrLinkedCode),
                              "link"
                            )
                          }
                          className="h-9 px-3 rounded-[10px] bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed text-xs text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedKey === "link" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Copy Link
                        </button>

                        <button
                          type="button"
                          disabled={!isCurrentCodeSaved || !qrLinkedCode}
                          onClick={handleDownloadQrPng}
                          className="h-9 px-3 rounded-[10px] bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed text-xs text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download QR
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quote & Conversion Inputs */}
            <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-white/75 mb-1.5">
                  Final Quoted Price (₱)
                </label>
                <input
                  type="number"
                  min="0"
                  value={quotePrice}
                  onChange={(e) => setQuotePrice(e.target.value)}
                  className="w-full h-[46px] px-4 bg-black/40 border border-white/25 rounded-[10px] text-sm font-semibold text-[#ca498c] outline-none focus:border-[#ca498c]"
                />
              </div>

              <div>
                <label className="block text-sm text-white/75 mb-1.5">
                  Payment Method
                </label>
                <AdminDropdown
                  options={["GCash", "COD"]}
                  value={paymentMethod}
                  onChange={(v) => setPaymentMethod(v as "GCash" | "COD")}
                />
              </div>
            </div>

            {!selected.linkedOrderId && (
              <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-white/75 mb-1.5">
                    Delivery Zone
                  </label>
                  <AdminDropdown
                    options={zoneOptions}
                    value={selectedZoneLabel}
                    onChange={handleZoneSelect}
                  />
                </div>
                <div>
                  <label className="block text-sm text-white/75 mb-1.5">
                    Street / Barangay Address
                  </label>
                  <input
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="House No., Street, Barangay"
                    className="w-full h-[46px] px-4 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white outline-none focus:border-[#ca498c]"
                  />
                </div>
              </div>
            )}

            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => setInquiryToDelete(selected)}
                  className="h-[46px] px-4 rounded-[10px] border border-red-500/40 text-sm text-red-400 hover:bg-red-500/15 cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete Inquiry
                </button>

                <button
                  type="button"
                  disabled={isProcessing || selected.status === "Cancelled"}
                  onClick={handleDeclineInquiry}
                  className="h-[46px] px-4 rounded-[10px] border border-white/20 text-sm text-white/75 hover:border-red-400/50 hover:text-red-300 cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  <XCircle className="w-4 h-4" />
                  Decline
                </button>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  disabled={isProcessing}
                  className="h-[46px] px-5 rounded-[10px] border border-white/25 text-sm text-white/75 hover:border-white/50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleApproveAndConvert}
                  className="h-[46px] px-6 rounded-[10px] bg-[#ca498c] text-sm font-semibold text-white hover:bg-[#b83d7a] cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {isProcessing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {selected.linkedOrderId
                    ? "Update Final Quote"
                    : "Approve & Convert to Order"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {inquiryToDelete && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          onClick={() => !isDeleting && setInquiryToDelete(null)}
        >
          <div
            className="bg-[#140e11] border border-red-500/40 rounded-[16px] p-6 w-full max-w-[440px] flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-['Crimson_Text',serif] text-[28px] text-white leading-tight">
                Delete Inquiry #INQ-{inquiryToDelete.inquiryId}?
              </h3>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setInquiryToDelete(null)}
                className="text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-white/75 leading-relaxed">
              This will permanently remove{" "}
              <span className="font-semibold text-white">
                {inquiryToDelete.customerName}
              </span>
              &apos;s inquiry (
              <span className="text-white/90">
                {inquiryToDelete.arrangement}
              </span>
              ) along with its attached materials and reference images from
              Supabase. This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setInquiryToDelete(null)}
                className="h-[42px] px-4 rounded-[10px] border border-white/25 text-sm text-white/80 hover:border-white/50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDeleteInquiry}
                className="h-[42px] px-5 rounded-[10px] bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                {isDeleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}