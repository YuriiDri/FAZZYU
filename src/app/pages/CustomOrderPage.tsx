import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft, Upload, X, Sparkles, Send, AlertCircle,
  Plus, Minus, Loader2, Bot, User, ImageIcon, RefreshCw, Check,
  Camera, QrCode, RotateCcw, Mail
} from "lucide-react";
import { toast } from "sonner";
import { useAppData, supabase } from "@/app/context/AppDataContext";
import {
  PHOTOBOOTH_PRESETS,
  getPresetById,
} from "@/app/utils/photoboothThemes";

const CATEGORIES = ["Bouquets", "Themed", "Dolls", "Crafts"];
const SIZE_OPTIONS = ["Mini", "Small", "Medium", "Large", "Extra Large / Custom"];
const DAILY_IMAGE_GENERATION_LIMIT = 10;

// Change this value to your final QR Gift Photobooth add-on price (in PHP)
const PHOTOBOOTH_ADDON_PRICE = 50;

const STUDIO_WELCOME_TEXT =
  "Hi there! I'm your AI Co-Designer. Describe your dream fuzzy wire bouquet, custom fuzzy wire doll, or themed gift, and I'll generate a concept image for you! (Up to 10 concept generations per day per account.)";

const NON_GENERATION_PATTERN =
  /^(hi+|hello+|hey+|yo+|good\s*(morning|afternoon|evening)|thanks?(\s*you)?(\s*so\s*much)?|ty|tysm|thank\s*u|salamat(\s*po)?|ok(ay)?|k|noted|got\s*it|nice|cool|awesome|great|perfect|love\s*it|looks\s*good|ang\s*ganda|ganda|that'?s\s*all|i'?m\s*(good|done)|no\s*more\s*changes|bye|goodbye|see\s*you)[!.?\s]*$/i;

const CHATBOT_PROMPT_ENGINEER_SYSTEM = `
You are the AI Co-Designer for "Fazzyu" (Yuri's Craft). Your job is to chat with customers, remember their previous messages in the conversation, and help them design custom fuzzy wire (pipe cleaner) creations across four categories: Bouquets, Dolls, Themed arrangements, and Crafts.

STEP 1 — CLASSIFY "intent_type" FIRST:
- Set "intent_type" to "chat_or_question", "should_generate_image" to false, and "cloudflare_prompt" to null whenever the user sends:
  1. Greetings ("Hi", "Hello", "Hey")
  2. Gratitude, compliments, or sign-offs — even in full sentences ("Thank you!", "Thanks, I'll fill out the form now", "Love it, that's all", "Salamat po")
  3. Questions about pricing, delivery zones, crafting time (2–5 days), downpayment (30%), available materials, or how to order/checkout ("How much is this?", "How do I order?", "I want to order this now", "Can you deliver to Parañaque?")
  In ALL of these cases, reply politely in "chat_response" (and if they want to order, remind them to click "Add to Inspiration" on their favorite concept image and complete the order form below). NEVER generate or reuse an image prompt from earlier turns.

- Set "intent_type" to "new_design" or "edit_design", "should_generate_image" to true, and write a detailed "cloudflare_prompt" ONLY when the user:
  1. Describes a new fuzzy wire bouquet, doll, themed arrangement, or craft to visualize, OR
  2. Explicitly asks to generate, modify, change colors/flowers/outfits, or regenerate an image concept.

STEP 2 — CLOUDFLARE PROMPT RULES (ONLY WHEN should_generate_image IS true):
- Base Material (ALWAYS INCLUDE): "A densely constructed DIY craft built entirely from hundreds of twisted, coiled, and folded fluffy pipe cleaner chenille stems. The surface is visibly bristly, hairy, and deeply fuzzy with visible coiled wire structure, zero smooth plastic, zero porcelain, zero real flowers, zero silk."
- If designing a BOUQUET: Specify each flower type, stem count/fullness, colors, and wrapper style (e.g., Korean paper, cellophane, ribbon) crafted out of twisted chenille stems.
- If designing a FUZZY WIRE DOLL (or doll inside a bouquet): Explicitly describe "a cute handmade miniature chibi doll sculpted entirely out of twisted fuzzy pipe cleaner chenille stems, featuring coiled fuzzy wire hair, handcrafted pipe cleaner dress/outfit, tiny black bead eyes, and soft bristly chenille-stem arms and legs" along with the exact character, hairstyle, outfit colors, and accessories requested (and specify if it is a standalone doll, keychain, or nestled inside a wrapped fuzzy wire bouquet).
- Lighting & Style: "Cozy indoor studio lighting, macro product photograph on a clean aesthetic background highlighting the dense tangle of bristly pipe cleaner fibers."

Output your response STRICTLY in JSON matching the schema.
`;

type StudioMessage = {
  id: string;
  sender: "Customer" | "AI";
  text: string;
  imageUrl?: string;
  prompt?: string;
};

type AiConceptModalState = {
  isOpen: boolean;
  imageUrl: string | null;
  prompt: string;
  isAdded: boolean;
};

type PhotoboothSlotKey = "leftPolaroid" | "rightPolaroid" | "scrapbookCard";

const PHOTOBOOTH_SLOT_META: {
  key: PhotoboothSlotKey;
  label: string;
  hint: string;
}[] = [
  { key: "leftPolaroid", label: "Left Polaroid", hint: "Hanging photo #1" },
  { key: "rightPolaroid", label: "Right Polaroid", hint: "Hanging photo #2" },
  { key: "scrapbookCard", label: "Scrapbook Card", hint: "Side widget photo" },
];

function getTodayDateKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getQuotaStorageKey(accountId: string): string {
  return `fazzyu_custom_img_quota_${accountId}_${getTodayDateKey()}`;
}

function readDailyUsageCount(accountId: string): number {
  try {
    const raw = localStorage.getItem(getQuotaStorageKey(accountId));
    const parsed = Number(raw || "0");
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

async function fetchGeminiWithRetry(
  apiKey: string,
  payload: Record<string, unknown>,
  maxRetries = 3
): Promise<Response> {
  let delay = 1000;
  let lastResponse: Response | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    lastResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );

    if (lastResponse.status !== 503 && lastResponse.status !== 429) {
      return lastResponse;
    }

    if (attempt < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }

  return lastResponse!;
}

export default function CustomOrderPage() {
  const {
    customizedMaterials,
    deliveryZones,
    submitNormalizedCustomOrder,
    activeChatSessionId,
    ensureChatSession,
    logChatMessage,
  } = useAppData();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  // Per-account daily AI image generation quota state (10/day/account)
  const [accountId, setAccountId] = useState<string>("guest");
  const [dailyGenerationsUsed, setDailyGenerationsUsed] = useState<number>(() =>
    readDailyUsageCount("guest")
  );

  const remainingGenerations = Math.max(
    0,
    DAILY_IMAGE_GENERATION_LIMIT - dailyGenerationsUsed
  );

  // Resolve current Supabase account & listen for login/logout switches
  useEffect(() => {
    let isMounted = true;

    async function syncAccountQuota() {
      try {
        const { data } = await supabase.auth.getUser();
        const resolvedId =
          data?.user?.id ||
          data?.user?.email ||
          localStorage.getItem("fazzyu_user_id") ||
          "guest";

        if (!isMounted) return;
        setAccountId(resolvedId);
        setDailyGenerationsUsed(readDailyUsageCount(resolvedId));
      } catch {
        if (!isMounted) return;
        const fallbackId = localStorage.getItem("fazzyu_user_id") || "guest";
        setAccountId(fallbackId);
        setDailyGenerationsUsed(readDailyUsageCount(fallbackId));
      }
    }

    syncAccountQuota();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const nextId =
          session?.user?.id ||
          session?.user?.email ||
          localStorage.getItem("fazzyu_user_id") ||
          "guest";
        setAccountId(nextId);
        setDailyGenerationsUsed(readDailyUsageCount(nextId));
      }
    );

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const updateDailyUsage = useCallback(
    (nextCount: number) => {
      const clamped = Math.max(0, nextCount);
      try {
        localStorage.setItem(getQuotaStorageKey(accountId), String(clamped));
      } catch {
        // Ignore storage quota errors
      }
      setDailyGenerationsUsed(clamped);
    },
    [accountId]
  );

  // Form State
  const [category, setCategory] = useState("Bouquets");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [themeInput, setThemeInput] = useState("");
  const [colorPalette, setColorPalette] = useState("");
  const [size, setSize] = useState("Medium");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [aiConceptsLog, setAiConceptsLog] = useState<{ prompt: string; imageUrl: string }[]>([]);
  const [usedAiChat, setUsedAiChat] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerContact, setCustomerContact] = useState("");
  const [customerFbLink, setCustomerFbLink] = useState("");
  const [selectedZoneName, setSelectedZoneName] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [notes, setNotes] = useState("");

  // Independent AI Co-Designer Studio Chat State (Separate from Homepage Chatbot)
  const [studioMessages, setStudioMessages] = useState<StudioMessage[]>([
    { id: "w-1", sender: "AI", text: STUDIO_WELCOME_TEXT },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [isImageGenerating, setIsImageGenerating] = useState(false);

  // Generated Concept Pop-up Modal
  const [aiModal, setAiModal] = useState<AiConceptModalState>({
    isOpen: false,
    imageUrl: null,
    prompt: "",
    isAdded: false,
  });

  // Paid Add-On Inquiry State: Personalized QR Gift Photobooth
  const [includePhotoboothAddon, setIncludePhotoboothAddon] = useState(false);
  const [pbPresetId, setPbPresetId] = useState<string>(
    PHOTOBOOTH_PRESETS[0]?.id ?? "custom"
  );
  const [pbBannerTitle, setPbBannerTitle] = useState("Happy Special Day! 🌸");
  const [pbBannerSubtitle, setPbBannerSubtitle] = useState(
    "Handcrafted with love by Yuri's Craft"
  );
  const [pbEnvelopeLetter, setPbEnvelopeLetter] = useState("");
  const [pbAutoStickers, setPbAutoStickers] = useState(true);
  const [pbSlotPhotos, setPbSlotPhotos] = useState<Record<PhotoboothSlotKey, string>>({
    leftPolaroid: "",
    rightPolaroid: "",
    scrapbookCard: "",
  });
  const [uploadingSlot, setUploadingSlot] = useState<PhotoboothSlotKey | null>(null);
  const pbSlotInputRefs = useRef<Record<PhotoboothSlotKey, HTMLInputElement | null>>({
    leftPolaroid: null,
    rightPolaroid: null,
    scrapbookCard: null,
  });

  const flowers = customizedMaterials.filter((m) => m.category === "flower");
  const wrappers = customizedMaterials.filter((m) => m.category === "wrapper");
  const isCustomPbTheme = pbPresetId === "custom";
  const selectedPbPreset = isCustomPbTheme ? null : getPresetById(pbPresetId);

  function appendStudioMessage(msg: StudioMessage) {
    setStudioMessages((prev) => [...prev, msg]);
  }

  function handleResetStudioChat() {
    setStudioMessages([{ id: "w-1", sender: "AI", text: STUDIO_WELCOME_TEXT }]);
  }

  // Scroll ONLY inside the chat box so the main page never jumps down
  useEffect(() => {
    const container = chatContainerRef.current;
    if (container) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [studioMessages.length, isAiThinking, isImageGenerating]);

  function handleQuantityChange(id: string, delta: number) {
    setQuantities((prev) => {
      const current = prev[id] || 0;
      return { ...prev, [id]: Math.max(0, current + delta) };
    });
  }

  const materialsPrice = customizedMaterials.reduce(
    (sum, mat) => sum + mat.price * (quantities[mat.id] || 0),
    0
  );
  const photoboothAddonPrice = includePhotoboothAddon ? PHOTOBOOTH_ADDON_PRICE : 0;
  const totalPrice = materialsPrice + photoboothAddonPrice;

  function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  // --- AI INTEGRATION LOGIC (ISOLATED STUDIO CHAT + 10/DAY/ACCOUNT LIMIT + 503 RETRY) --- //
  async function triggerAiGeneration(
    userPrompt: string,
    options?: { displayUserText?: string; forceGenerate?: boolean }
  ) {
    if (!userPrompt.trim() || isAiThinking || isImageGenerating) return;

    if (options?.forceGenerate) {
      const latestCount = readDailyUsageCount(accountId);
      setDailyGenerationsUsed(latestCount);
      if (latestCount >= DAILY_IMAGE_GENERATION_LIMIT) {
        toast.error(
          `Daily limit reached (${DAILY_IMAGE_GENERATION_LIMIT}/${DAILY_IMAGE_GENERATION_LIMIT} generations used today).`
        );
        appendStudioMessage({
          id: `limit-${Date.now()}`,
          sender: "AI",
          text: `You've reached your daily limit of ${DAILY_IMAGE_GENERATION_LIMIT} AI image generations for this account today. You can still upload your own inspiration photos or complete the custom order form below, and your 10 daily generations will reset tomorrow! 🌸`,
        });
        return;
      }
    }

    const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      toast.error("AI API Key missing in environment variables.");
      return;
    }

    setAiModal((prev) => ({ ...prev, isOpen: false }));
    setUsedAiChat(true);

    const sessionId = await ensureChatSession();
    const visibleText = (options?.displayUserText || userPrompt).trim();
    const isConversationalOnly =
      !options?.forceGenerate && NON_GENERATION_PATTERN.test(visibleText);

    const priorTurns = studioMessages.filter((m) => m.id !== "w-1");

    appendStudioMessage({
      id: `u-${Date.now()}`,
      sender: "Customer",
      text: visibleText,
    });
    logChatMessage(sessionId, "Customer", visibleText);
    setChatInput("");
    setIsAiThinking(true);

    let reservedQuotaSlot = false;

    try {
      const contentsHistory = [
        ...priorTurns.slice(-20).map((m) => ({
          role: m.sender === "Customer" ? "user" : "model",
          parts: [{ text: m.text }],
        })),
        {
          role: "user",
          parts: [{ text: userPrompt }],
        },
      ];

      const geminiRes = await fetchGeminiWithRetry(apiKey, {
        contents: contentsHistory,
        systemInstruction: { parts: [{ text: CHATBOT_PROMPT_ENGINEER_SYSTEM }] },
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              intent_type: {
                type: "STRING",
                enum: ["chat_or_question", "new_design", "edit_design"],
              },
              chat_response: { type: "STRING" },
              should_generate_image: { type: "BOOLEAN" },
              suggested_category: { type: "STRING", nullable: true },
              cloudflare_prompt: { type: "STRING", nullable: true },
            },
            required: ["intent_type", "chat_response", "should_generate_image"],
          },
        },
      });

      let parsedAi: {
        intent_type: "chat_or_question" | "new_design" | "edit_design";
        chat_response: string;
        should_generate_image: boolean;
        suggested_category?: string | null;
        cloudflare_prompt?: string | null;
      };

      if (!geminiRes.ok) {
        if (
          (geminiRes.status === 503 || geminiRes.status === 429) &&
          options?.forceGenerate
        ) {
          parsedAi = {
            intent_type: "new_design",
            chat_response: "Generating your fuzzy wire concept preview now! ✨",
            should_generate_image: true,
            suggested_category: category,
            cloudflare_prompt: `A densely constructed DIY craft built entirely from hundreds of twisted, coiled, and folded fluffy pipe cleaner chenille stems. The surface is visibly bristly, hairy, and deeply fuzzy with visible coiled wire structure, zero smooth plastic, zero porcelain, zero real flowers, zero silk. Design request: ${userPrompt}. Cozy indoor studio lighting, macro product photograph on a clean aesthetic background highlighting the dense tangle of bristly pipe cleaner fibers.`,
          };
        } else {
          const errText = await geminiRes.text();
          throw new Error(`Gemini API Error (${geminiRes.status}): ${errText}`);
        }
      } else {
        const geminiData = await geminiRes.json();
        let rawText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!rawText) throw new Error("Empty response from Gemini AI.");

        rawText = rawText.replace(/^```json\s*/i, "").replace(/\s*```$/, "").trim();
        parsedAi = JSON.parse(rawText);
      }

      const isDesignIntent =
        parsedAi.intent_type === "new_design" ||
        parsedAi.intent_type === "edit_design";

      let activeCategory = category;
      if (
        !isConversationalOnly &&
        isDesignIntent &&
        parsedAi.suggested_category &&
        CATEGORIES.includes(parsedAi.suggested_category)
      ) {
        activeCategory = parsedAi.suggested_category;
        setCategory(parsedAi.suggested_category);
      }

      appendStudioMessage({
        id: `b-${Date.now()}`,
        sender: "AI",
        text: parsedAi.chat_response,
      });
      logChatMessage(sessionId ?? activeChatSessionId, "AI", parsedAi.chat_response);
      setIsAiThinking(false);

      const hasValidPrompt =
        typeof parsedAi.cloudflare_prompt === "string" &&
        parsedAi.cloudflare_prompt.trim() !== "" &&
        parsedAi.cloudflare_prompt.trim().toLowerCase() !== "null";

      const shouldGenerateImage =
        !isConversationalOnly &&
        (options?.forceGenerate === true ||
          (isDesignIntent && parsedAi.should_generate_image === true)) &&
        hasValidPrompt;

      if (shouldGenerateImage) {
        const latestCount = readDailyUsageCount(accountId);
        if (latestCount >= DAILY_IMAGE_GENERATION_LIMIT) {
          setDailyGenerationsUsed(latestCount);
          toast.error(
            `Daily limit reached (${DAILY_IMAGE_GENERATION_LIMIT}/${DAILY_IMAGE_GENERATION_LIMIT} generations used today).`
          );
          appendStudioMessage({
            id: `limit-${Date.now()}`,
            sender: "AI",
            text: `You have reached your daily quota of ${DAILY_IMAGE_GENERATION_LIMIT} AI concept image generations for this account today. You can continue chatting about design ideas or submit your order below, and your 10 generations will reset tomorrow! 🌸`,
          });
          return;
        }

        const nextUsageCount = latestCount + 1;
        updateDailyUsage(nextUsageCount);
        reservedQuotaSlot = true;

        setIsImageGenerating(true);
        const cfRes = await fetch("https://withered-boat-9829.gata-andrie.workers.dev", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: parsedAi.cloudflare_prompt,
            category: activeCategory,
          }),
        });

        if (!cfRes.ok) {
          const cfErr = await cfRes.text();
          throw new Error(`Cloudflare Generation Failed: ${cfErr}`);
        }

        const contentType = cfRes.headers.get("content-type") || "";
        let finalImageUrl = "";

        if (contentType.includes("application/json")) {
          const json = await cfRes.json();
          const b64 = json.image || json.result || json.response;
          finalImageUrl = b64.startsWith("data:") ? b64 : `data:image/jpeg;base64,${b64}`;
        } else {
          const blob = await cfRes.blob();
          finalImageUrl = await blobToBase64(blob);
        }

        const leftAfter = Math.max(0, DAILY_IMAGE_GENERATION_LIMIT - nextUsageCount);

        appendStudioMessage({
          id: `img-${Date.now()}`,
          sender: "AI",
          text: `Here is your generated fuzzy wire concept! ✨ (${leftAfter} of ${DAILY_IMAGE_GENERATION_LIMIT} daily generations remaining)`,
          imageUrl: finalImageUrl,
          prompt: parsedAi.cloudflare_prompt!,
        });
        logChatMessage(
          sessionId ?? activeChatSessionId,
          "AI",
          "Generated AI fuzzy wire concept image."
        );

        setAiModal({
          isOpen: true,
          imageUrl: finalImageUrl,
          prompt: parsedAi.cloudflare_prompt!,
          isAdded: false,
        });

        toast.success(
          `AI Concept generated! (${leftAfter}/${DAILY_IMAGE_GENERATION_LIMIT} left today)`
        );
      }
    } catch (error) {
      if (reservedQuotaSlot) {
        updateDailyUsage(readDailyUsageCount(accountId) - 1);
      }
      console.error("AI Pipeline Error:", error);
      const isOverloaded =
        error instanceof Error &&
        (error.message.includes("(503)") || error.message.includes("(429)"));

      toast.error(
        isOverloaded
          ? "AI server is temporarily busy. Please try again in a few seconds."
          : "AI Generation encountered an error."
      );
      appendStudioMessage({
        id: `err-${Date.now()}`,
        sender: "AI",
        text: isOverloaded
          ? "Our AI design server is experiencing high demand right now. Please wait a few seconds and send your message again! 🌸"
          : "I'm sorry, my design engine encountered an error. Please try again.",
      });
    } finally {
      setIsAiThinking(false);
      setIsImageGenerating(false);
    }
  }

  function handleFormToAi() {
    if (remainingGenerations <= 0) {
      toast.error(
        `Daily limit reached (${DAILY_IMAGE_GENERATION_LIMIT}/${DAILY_IMAGE_GENERATION_LIMIT} generations used today).`
      );
      return;
    }

    const selectedMaterialsSummary = customizedMaterials
      .filter((m) => (quantities[m.id] || 0) > 0)
      .map((m) => `${quantities[m.id]}x ${m.name}`)
      .join(", ");

    let prompt = `I am designing a custom ${size} ${category}. `;
    if (selectedMaterialsSummary) prompt += `I want it to include these materials: ${selectedMaterialsSummary}. `;
    if (colorPalette) prompt += `Color palette: ${colorPalette}. `;
    if (themeInput) prompt += `The theme should be: ${themeInput}. `;
    if (description) prompt += `Additional details: ${description}. `;

    prompt += `Please generate an image concept for this exact design.`;

    if (!selectedMaterialsSummary && !description && !themeInput && !colorPalette) {
      toast.info("Please select some flowers, colors, or add a description first!");
      return;
    }

    triggerAiGeneration(prompt, { forceGenerate: true });
  }

  function handleAddConceptToInspo() {
    if (!aiModal.imageUrl) return;
    if (!images.includes(aiModal.imageUrl)) {
      setImages((prev) => [...prev, aiModal.imageUrl!]);
      setAiConceptsLog((prev) => [...prev, { prompt: aiModal.prompt, imageUrl: aiModal.imageUrl! }]);
      setAiModal((prev) => ({ ...prev, isAdded: true }));
      toast.success("Added concept to your Inspiration Board!");
    } else {
      toast.info("This concept is already in your inspiration board.");
    }
  }

  // --- UPLOADER HELPERS (REUSES EXISTING "images" BUCKET & "inspo/" PREFIX) --- //
  async function uploadFileToSupabase(file: File, prefix = "inspo"): Promise<string> {
    const fileExt = file.name.split(".").pop() || "jpg";
    const fileName = `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;
    const filePath = `inspo/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("images")
      .upload(filePath, file);
    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from("images").getPublicUrl(filePath);
    return data.publicUrl;
  }

  async function uploadLocalImageToSupabase(url: string): Promise<string> {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      return url;
    }
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const fileExt = blob.type.split("/")[1] || "jpeg";
      const fileName = `inspo-ai-${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;
      const filePath = `inspo/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from("images")
        .upload(filePath, blob, {
          contentType: blob.type || "image/jpeg",
        });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("images").getPublicUrl(filePath);
      return data.publicUrl;
    } catch (err) {
      console.error("Error uploading image to Supabase:", err);
      return url;
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setIsUploading(true);
    try {
      const newUrls: string[] = [];
      for (const file of Array.from(files)) {
        const publicUrl = await uploadFileToSupabase(file, "inspo");
        newUrls.push(publicUrl);
      }
      setImages((prev) => [...prev, ...newUrls]);
    } catch (error) {
      console.error("Upload error:", error);
      toast.error("Failed to upload inspiration pictures.");
    } finally {
      setIsUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleSlotPhotoUpload(
    slotKey: PhotoboothSlotKey,
    files: FileList | null
  ) {
    if (!files || files.length === 0) return;
    setUploadingSlot(slotKey);
    try {
      const publicUrl = await uploadFileToSupabase(files[0], `pb-${slotKey}`);
      setPbSlotPhotos((prev) => ({ ...prev, [slotKey]: publicUrl }));
      toast.success("Photobooth photo uploaded!");
    } catch (error) {
      console.error("Photobooth slot upload error:", error);
      toast.error("Failed to upload photobooth photo.");
    } finally {
      setUploadingSlot(null);
      const inputEl = pbSlotInputRefs.current[slotKey];
      if (inputEl) inputEl.value = "";
    }
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();

    // 1. Validate category-specific specifications
    const selectedFlowerCount = flowers.reduce(
      (sum, f) => sum + (quantities[f.id] || 0),
      0
    );

    if (category === "Bouquets" && selectedFlowerCount === 0) {
      toast.error("Please select at least 1 flower for your custom bouquet.");
      return;
    }

    if (category === "Themed" && !themeInput.trim()) {
      toast.error("Please enter your desired theme in Step 2.");
      return;
    }

    if ((category === "Dolls" || category === "Crafts") && !description.trim()) {
      toast.error(`Please describe your custom ${category.toLowerCase()} concept in Step 3.`);
      return;
    }

    // 2. Validate QR Photobooth add-on fields if selected
    if (includePhotoboothAddon && !pbBannerTitle.trim()) {
      toast.error("Please enter a banner headline for your QR Gift Photobooth add-on.");
      return;
    }

    // 3. Validate customer contact & delivery fields
    if (!customerName.trim()) {
      toast.error("Please enter your full name.");
      return;
    }

    const trimmedContact = customerContact.trim();
    const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedContact);
    const digitCount = trimmedContact.replace(/\D/g, "").length;
    if (!isValidEmail && digitCount < 7) {
      toast.error("Please enter a valid mobile number (e.g. 09XXXXXXXXX) or email address.");
      return;
    }

    if (!customerAddress.trim()) {
      toast.error("Please enter your delivery address or meetup location.");
      return;
    }

    setIsUploading(true);
    const toastId = toast.loading("Uploading pictures & preparing your order inquiry...");

    try {
      const publicImageUrls = await Promise.all(
        images.map((img) => uploadLocalImageToSupabase(img))
      );

      const pbSlotUrls = includePhotoboothAddon
        ? Object.values(pbSlotPhotos).filter(Boolean)
        : [];

      const allOrderImages = Array.from(
        new Set([...publicImageUrls, ...pbSlotUrls])
      );

      const uploadedAiConcepts = await Promise.all(
        aiConceptsLog.map(async (c) => ({
          prompt: c.prompt,
          imageUrl: await uploadLocalImageToSupabase(c.imageUrl),
        }))
      );

      const orderId = `#YC-CUST-${Math.floor(1000 + Math.random() * 9000)}`;
      const selectedMaterialsList = customizedMaterials
        .filter((m) => (quantities[m.id] || 0) > 0)
        .map((m) => ({
          materialId: m.id,
          name: m.name,
          quantity: quantities[m.id],
        }));

      const selectedMaterialsSummary = selectedMaterialsList
        .map((m) => `${m.quantity}x ${m.name}`)
        .join(", ");

      const compiledTitle = `Custom ${category}`;
      let compiledDefinition = `Size: ${size}`;
      if (colorPalette.trim()) {
        compiledDefinition += ` | Color: ${colorPalette.trim()}`;
      }
      if (category === "Bouquets") {
        compiledDefinition += ` | Materials: ${selectedMaterialsSummary}`;
      } else if (category === "Themed") {
        compiledDefinition += ` | Theme: ${themeInput.trim()}`;
      }

      const pbThemeLabel = isCustomPbTheme
        ? "Custom / New Design (Admin to create)"
        : `${selectedPbPreset?.name ?? pbPresetId} (${pbPresetId})`;

      const photoboothDetailsBlock = includePhotoboothAddon
        ? [
            `--- QR PHOTOBOOTH ADD-ON (+₱${PHOTOBOOTH_ADDON_PRICE}) ---`,
            `Theme: ${pbThemeLabel}`,
            `Banner Title: ${pbBannerTitle.trim()}`,
            pbBannerSubtitle.trim()
              ? `Subtitle / Note: ${pbBannerSubtitle.trim()}`
              : "",
            pbEnvelopeLetter.trim()
              ? `Envelope Letter: ${pbEnvelopeLetter.trim()}`
              : "",
            `Auto-Stickers: ${pbAutoStickers ? "Yes" : "No"}`,
            pbSlotPhotos.leftPolaroid
              ? `Left Polaroid URL: ${pbSlotPhotos.leftPolaroid}`
              : "",
            pbSlotPhotos.rightPolaroid
              ? `Right Polaroid URL: ${pbSlotPhotos.rightPolaroid}`
              : "",
            pbSlotPhotos.scrapbookCard
              ? `Scrapbook Card URL: ${pbSlotPhotos.scrapbookCard}`
              : "",
          ]
            .filter(Boolean)
            .join("\n")
        : "";

      if (includePhotoboothAddon) {
        compiledDefinition += ` | Add-On: QR Gift Photobooth (+₱${PHOTOBOOTH_ADDON_PRICE})`;
      }

      const fullAddress = selectedZoneName
        ? `${customerAddress.trim()} (${selectedZoneName})`
        : customerAddress.trim();

      const baseDescription =
        description.trim() ||
        `Custom ${category} request (${compiledDefinition})`;
      const compiledDescription = photoboothDetailsBlock
        ? `${baseDescription}\n\n${photoboothDetailsBlock}`
        : baseDescription;

      const compiledNotes = [
        customerFbLink.trim() ? `FB / Messenger: ${customerFbLink.trim()}` : "",
        notes.trim(),
        photoboothDetailsBlock,
      ]
        .filter(Boolean)
        .join("\n\n");

      await submitNormalizedCustomOrder({
        orderId,
        title: compiledTitle,
        price: totalPrice,
        category,
        size,
        color: colorPalette.trim(),
        themeInput: themeInput.trim(),
        description: compiledDescription,
        definition: compiledDefinition,
        customerName: customerName.trim(),
        customerContact: trimmedContact,
        customerAddress: fullAddress,
        notes: compiledNotes,
        selectedMaterials: selectedMaterialsList.map((m) => ({
          materialId: m.materialId,
          quantity: m.quantity,
        })),
        images: allOrderImages,
        aiConcepts: uploadedAiConcepts,
        submissionMethod: usedAiChat ? "AI Chat" : "Form",
      });

      let inspoText = "";
      if (allOrderImages.length > 0) {
        inspoText =
          `\n\nInspiration / Photobooth Images:\n` +
          allOrderImages.map((url, i) => `${i + 1}. ${url}`).join("\n");
      }

      const pbMessengerText = includePhotoboothAddon
        ? `\n\n${photoboothDetailsBlock}`
        : "";

      const priceBreakdownText = includePhotoboothAddon
        ? `₱${totalPrice} (Item: ₱${materialsPrice} + QR Photobooth Add-On: ₱${PHOTOBOOTH_ADDON_PRICE})`
        : `₱${totalPrice}`;

      const summaryText = encodeURIComponent(
        `Hello! I just submitted a Custom Order on your website!\n\nOrder ID: ${orderId}\nCategory: ${category}\nDetails: ${compiledDefinition}\nDelivery: ${fullAddress}\nEstimated Price: ${priceBreakdownText}\nName: ${customerName.trim()}\nContact: ${trimmedContact}${pbMessengerText}${inspoText}`
      );

      toast.dismiss(toastId);
      toast.success("Custom order submitted successfully!");
      window.open(`https://m.me/fazzyuu?text=${summaryText}`, "_blank");
      navigate("/shop");
    } catch (err) {
      console.error("Order submit error:", err);
      toast.dismiss(toastId);
      toast.error("Failed to submit custom order. Please try again.");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="bg-[#1E1518] min-h-screen text-white font-sans selection:bg-[#ca498c] selection:text-white pb-20">
      <div className="max-w-4xl mx-auto px-4 py-8 sm:py-10 lg:py-14">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-white/60 hover:text-white transition-colors cursor-pointer text-sm"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Shop
          </button>
        </div>

        <div className="mb-8">
          <h1 className="font-serif text-2xl sm:text-4xl text-white flex items-center gap-2.5 sm:gap-3">
            <Sparkles className="w-7 h-7 sm:w-8 sm:h-8 text-[#ca498c] flex-shrink-0" /> Customize Your Creation
          </h1>
          <p className="text-white/70 text-xs sm:text-sm mt-2">
            Design your personalized masterpiece manually, or let our AI generate a concept for you! Fields marked with <span className="text-[#ca498c] font-semibold">*</span> are required.
          </p>
        </div>

        {/* ── AI Co-Designer Studio (Isolated outside order form) ── */}
        <div className="mb-6 sm:mb-8 bg-[#1a1316] border border-[#ca498c]/40 rounded-[20px] overflow-hidden shadow-[0_10px_40px_rgba(209,126,165,0.15)] flex flex-col">
          <div className="bg-[#ca498c]/10 border-b border-[#ca498c]/30 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-[#ca498c]" />
              <h2 className="font-serif text-base sm:text-lg text-white">AI Co-Designer Studio</h2>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`text-[11px] px-2.5 py-1 rounded-full font-medium border ${
                  remainingGenerations === 0
                    ? "bg-red-500/20 border-red-400/50 text-red-200"
                    : remainingGenerations <= 3
                    ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                    : "bg-white/10 border-white/15 text-white/85"
                }`}
              >
                {remainingGenerations}/{DAILY_IMAGE_GENERATION_LIMIT} generations left today
              </span>

              {studioMessages.length > 1 && (
                <button
                  type="button"
                  onClick={handleResetStudioChat}
                  title="Start New Studio Chat"
                  className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <span className="text-[10px] bg-[#ca498c] px-2 py-1 rounded-full uppercase tracking-widest font-bold">Beta</span>
            </div>
          </div>

          <div
            ref={chatContainerRef}
            className="p-3.5 sm:p-4 h-[260px] sm:h-[280px] overflow-y-auto space-y-4 font-sans text-sm bg-black/20"
          >
            <AnimatePresence initial={false}>
              {studioMessages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex items-start gap-2.5 sm:gap-3 ${m.sender === "Customer" ? "flex-row-reverse" : "flex-row"}`}
                >
                  <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs ${m.sender === "Customer" ? "bg-[#ca498c] text-white" : "bg-white/10 text-[#ca498c]"}`}>
                    {m.sender === "Customer" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>
                  <div className="flex flex-col gap-2 max-w-[82%] sm:max-w-[80%]">
                    {m.text && (
                      <div className={`p-3 rounded-[16px] text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${m.sender === "Customer" ? "bg-[#ca498c] text-white rounded-tr-none" : "bg-[#140e11] border border-white/10 text-white/90 rounded-tl-none"}`}>
                        {m.text}
                      </div>
                    )}
                    {m.imageUrl && (
                      <div
                        className="rounded-[16px] overflow-hidden border border-white/20 shadow-lg cursor-pointer hover:border-[#ca498c] transition-colors"
                        onClick={() =>
                          setAiModal({
                            isOpen: true,
                            imageUrl: m.imageUrl!,
                            prompt: m.prompt || aiModal.prompt,
                            isAdded: images.includes(m.imageUrl!),
                          })
                        }
                      >
                        <img src={m.imageUrl} alt="AI Generated Concept" className="w-full h-auto object-cover max-h-[250px]" />
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>

            {(isAiThinking || isImageGenerating) && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 text-white/50 text-xs sm:text-sm italic">
                <Loader2 className="w-4 h-4 text-[#ca498c] animate-spin" />
                <span>{isImageGenerating ? "Crafting your fuzzy wire image..." : "AI is thinking..."}</span>
              </motion.div>
            )}
          </div>

          <div className="p-3 bg-[#140e11] border-t border-white/10 flex items-center gap-2 min-w-0">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!isAiThinking && !isImageGenerating && chatInput.trim()) {
                    triggerAiGeneration(chatInput);
                  }
                }
              }}
              placeholder={
                remainingGenerations > 0
                  ? "Describe a fuzzy wire bouquet, doll, or custom gift..."
                  : "Daily image limit reached (10/10) — you can still ask design questions..."
              }
              className="flex-1 min-w-0 bg-black/40 border border-white/20 rounded-full px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm text-white outline-none focus:border-[#ca498c]"
            />
            <button
              type="button"
              onClick={() => triggerAiGeneration(chatInput)}
              disabled={!chatInput.trim() || isAiThinking || isImageGenerating}
              className="w-10 h-10 rounded-full bg-[#ca498c] hover:bg-[#b83d7a] flex items-center justify-center text-white disabled:opacity-40 transition-all cursor-pointer flex-shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── CUSTOMIZED ORDER FORM ── */}
        <form onSubmit={handleSubmitOrder} className="space-y-6 sm:space-y-8">
          {/* STEP 1 */}
          <div className="bg-[#140e11] border border-white/20 rounded-[20px] p-4 sm:p-6 space-y-4 shadow-xl">
            <h2 className="font-serif text-lg sm:text-xl text-white/90">1. Choose Creation Type *</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`py-2.5 sm:py-3 px-3 sm:px-4 rounded-[12px] font-medium text-xs sm:text-sm transition-all cursor-pointer border ${category === cat ? "bg-[#ca498c] border-[#ca498c] text-white shadow-[0_4px_20px_rgba(209,126,165,0.4)]" : "bg-black/30 border-white/10 text-white/70 hover:border-white/30 hover:text-white"}`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* STEP 2 */}
          {category === "Bouquets" && (
            <div className="bg-[#140e11] border border-white/20 rounded-[20px] p-4 sm:p-6 space-y-5 sm:space-y-6 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg sm:text-xl text-white/90">2. Select Flowers & Quantities *</h2>
                <span className="text-xs text-white/60">Select at least 1 flower</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3 max-h-[420px] overflow-y-auto pr-1">
                {flowers.map((flower) => {
                  const qty = quantities[flower.id] || 0;
                  const isSelected = qty > 0;
                  return (
                    <div key={flower.id} className={`flex flex-col items-center p-2.5 sm:p-3 rounded-[14px] transition-all border text-center ${isSelected ? "bg-[#ca498c]/20 border-[#ca498c] shadow-[0_0_15px_rgba(209,126,165,0.2)]" : "bg-black/30 border-white/10"}`}>
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-[10px] overflow-hidden mb-2 border border-white/20 bg-black/40">
                        {flower.image ? <img src={flower.image} alt={flower.name} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-white/20 text-xs">No Img</div>}
                      </div>
                      <span className="text-xs font-medium text-white leading-tight mb-1">{flower.name}</span>
                      <span className="text-[11px] text-[#E8A0BE] mb-2">₱{flower.price}</span>
                      <div className="flex items-center gap-2 bg-black/50 px-2.5 py-1 rounded-full border border-white/10">
                        <button type="button" onClick={() => handleQuantityChange(flower.id, -1)} className="text-white/70 hover:text-white p-0.5"><Minus className="w-3 h-3" /></button>
                        <span className="text-xs font-medium text-white w-4">{qty}</span>
                        <button type="button" onClick={() => handleQuantityChange(flower.id, 1)} className="text-white/70 hover:text-white p-0.5"><Plus className="w-3 h-3" /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {category === "Themed" && (
            <div className="bg-[#140e11] border border-white/20 rounded-[20px] p-4 sm:p-6 space-y-4 shadow-xl">
              <h2 className="font-serif text-lg sm:text-xl text-white/90">2. Theme Specification *</h2>
              <div>
                <label className="block text-xs sm:text-sm font-medium text-white/80 mb-2">What theme or character do you want? *</label>
                <input
                  type="text"
                  required
                  value={themeInput}
                  onChange={(e) => setThemeInput(e.target.value)}
                  placeholder="e.g. Rapunzel, Minnie Mouse, Graduation, Valentine's..."
                  className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]"
                />
              </div>
            </div>
          )}

          {(category === "Dolls" || category === "Crafts") && (
            <div className="bg-[#140e11] border border-white/20 rounded-[20px] p-4 sm:p-6 space-y-4 shadow-xl">
              <h2 className="font-serif text-lg sm:text-xl text-white/90">2. {category} Details *</h2>
              <p className="text-xs text-white/60">Please describe your custom {category.toLowerCase()} concept in the Order Description box below so we can quote accurately.</p>
            </div>
          )}

          {/* STEP 3 */}
          <div className="bg-[#140e11] border border-white/20 rounded-[20px] p-4 sm:p-6 space-y-5 sm:space-y-6 shadow-xl">
            <h2 className="font-serif text-lg sm:text-xl text-white/90">3. Select Wrapping Style, Color & Size</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-4">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-white/80 mb-2">Bouquet / Item Size *</label>
                <select value={size} onChange={(e) => setSize(e.target.value)} className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]">
                  {SIZE_OPTIONS.map((s) => <option key={s} value={s} className="bg-[#140e11] text-white">{s}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-medium text-white/80 mb-2">Preferred Color Palette</label>
                <input
                  type="text"
                  value={colorPalette}
                  onChange={(e) => setColorPalette(e.target.value)}
                  placeholder="e.g. Pastel Pink & White, Lavender & Gold"
                  className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-white/80 mb-3">Wrappers (Select quantities)</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {wrappers.map((wrap) => {
                  const qty = quantities[wrap.id] || 0;
                  const isSelected = qty > 0;
                  return (
                    <div key={wrap.id} className={`flex flex-col items-center p-2.5 sm:p-3 rounded-[14px] transition-all border text-center ${isSelected ? "bg-[#ca498c]/20 border-[#ca498c] shadow-[0_0_15px_rgba(209,126,165,0.2)]" : "bg-black/30 border-white/10"}`}>
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-[10px] overflow-hidden mb-2 border border-white/20 bg-black/40">
                        {wrap.image ? <img src={wrap.image} alt={wrap.name} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-white/20 text-xs">No Img</div>}
                      </div>
                      <span className="text-xs font-medium text-white leading-tight mb-1">{wrap.name}</span>
                      <span className="text-[11px] text-[#E8A0BE] mb-2">₱{wrap.price}</span>
                      <div className="flex items-center gap-2 bg-black/50 px-2.5 py-1 rounded-full border border-white/10">
                        <button type="button" onClick={() => handleQuantityChange(wrap.id, -1)} className="text-white/70 hover:text-white p-0.5"><Minus className="w-3 h-3" /></button>
                        <span className="text-xs font-medium text-white w-4">{qty}</span>
                        <button type="button" onClick={() => handleQuantityChange(wrap.id, 1)} className="text-white/70 hover:text-white p-0.5"><Plus className="w-3 h-3" /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-white/80 mb-2">
                Order Description & Instructions {(category === "Dolls" || category === "Crafts") ? "*" : ""}
              </label>
              <textarea
                required={category === "Dolls" || category === "Crafts"}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Describe specific requests, ribbon preferences, or custom details..."
                className="w-full bg-black/40 border border-white/20 rounded-[10px] p-3.5 sm:p-4 text-sm text-white outline-none focus:border-[#ca498c] resize-none"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-white/80 mb-1">Inspiration Pictures (AI Concepts Auto-Added)</label>
              <p className="text-xs text-white/50 mb-3">Attach reference photos so we can match your vision!</p>
              <div className="flex flex-wrap gap-2.5 sm:gap-3">
                <button type="button" onClick={() => fileRef.current?.click()} disabled={isUploading} className="w-24 h-24 sm:w-28 sm:h-28 border border-dashed border-white/30 rounded-[12px] flex flex-col items-center justify-center gap-2 hover:border-[#ca498c] transition-colors cursor-pointer bg-black/20 disabled:opacity-50">
                  {isUploading ? <Loader2 className="w-5 h-5 text-white/60 animate-spin" /> : <Upload className="w-5 h-5 text-white/60" />}
                  <span className="text-[11px] text-white/70">{isUploading ? "Uploading..." : "Upload"}</span>
                </button>
                <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
                {images.map((src, i) => (
                  <div key={i} className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[12px] overflow-hidden border border-white/20 bg-black/40">
                    <img src={src} alt="Inspo" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))} className="absolute top-1 right-1 w-6 h-6 bg-black/70 rounded-full flex items-center justify-center text-white hover:bg-red-600"><X className="w-3 h-3" /></button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── STEP 4: OPTIONAL PAID ADD-ON INQUIRY (QR GIFT PHOTOBOOTH) ── */}
          <div
            className={`rounded-[20px] p-4 sm:p-6 border shadow-xl transition-all ${
              includePhotoboothAddon
                ? "bg-[#140e11] border-[#ca498c]/70 shadow-[0_10px_35px_rgba(202,73,140,0.2)]"
                : "bg-[#140e11] border-white/20"
            }`}
          >
            <label className="flex items-start justify-between gap-3 cursor-pointer select-none">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={includePhotoboothAddon}
                  onChange={(e) => setIncludePhotoboothAddon(e.target.checked)}
                  className="accent-[#ca498c] w-5 h-5 mt-0.5 rounded cursor-pointer flex-shrink-0"
                />
                <div>
                  <h2 className="font-serif text-lg sm:text-xl text-white/95 flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-[#ca498c] flex-shrink-0" />
                    4. Optional Add-On: Personalized QR Gift Photobooth
                  </h2>
                  <p className="text-xs text-white/65 mt-1 leading-relaxed">
                    Request a private QR-unlocked photobooth surprise (with custom theme, banner, optional secret envelope letter, and hanging polaroid photos). Our admin prepares the design and sends your QR code & unlock code once confirmed.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#ca498c]/20 border border-[#ca498c]/50 text-[#E8A0BE] text-xs font-semibold whitespace-nowrap flex-shrink-0">
                +₱{PHOTOBOOTH_ADDON_PRICE}
              </span>
            </label>

            <AnimatePresence initial={false}>
              {includePhotoboothAddon && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25 }}
                  className="overflow-hidden"
                >
                  <div className="pt-5 mt-5 border-t border-white/10 space-y-5">
                    {/* Theme Preset Picker */}
                    <div>
                      <label className="block text-xs sm:text-sm font-medium text-white/85 mb-2.5">
                        Preferred Photobooth Design *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {PHOTOBOOTH_PRESETS.map((preset) => {
                          const active = pbPresetId === preset.id;
                          return (
                            <button
                              type="button"
                              key={preset.id}
                              onClick={() => setPbPresetId(preset.id)}
                              className={`p-3 rounded-[14px] border text-left transition-all cursor-pointer flex flex-col gap-2 ${
                                active
                                  ? "bg-[#ca498c]/15 border-[#ca498c] shadow-[0_0_16px_rgba(202,73,140,0.25)]"
                                  : "bg-black/35 border-white/10 hover:border-white/30"
                              }`}
                            >
                              <div
                                className="h-12 w-full rounded-[9px] border border-white/15 flex items-center justify-between px-3"
                                style={{ background: preset.previewGradient }}
                              >
                                <span className="text-sm tracking-widest">
                                  {preset.stickers.slice(0, 4).join(" ")}
                                </span>
                                {active && (
                                  <span className="w-5 h-5 rounded-full bg-white text-[#140e11] flex items-center justify-center flex-shrink-0">
                                    <Check className="w-3 h-3 stroke-[3]" />
                                  </span>
                                )}
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-white">{preset.name}</p>
                                <p className="text-[10px] text-white/60 leading-snug mt-0.5 line-clamp-2">
                                  {preset.description}
                                </p>
                              </div>
                            </button>
                          );
                        })}

                        {/* Custom / New Design Option */}
                        <button
                          type="button"
                          onClick={() => setPbPresetId("custom")}
                          className={`p-3 rounded-[14px] border text-left transition-all cursor-pointer flex flex-col gap-2 ${
                            isCustomPbTheme
                              ? "bg-[#ca498c]/15 border-[#ca498c] shadow-[0_0_16px_rgba(202,73,140,0.25)]"
                              : "bg-black/35 border-dashed border-white/25 hover:border-white/45"
                          }`}
                        >
                          <div className="h-12 w-full rounded-[9px] border border-white/15 bg-gradient-to-br from-[#3b2620] via-[#261815] to-[#140e11] flex items-center justify-between px-3">
                            <span className="flex items-center gap-1.5 text-xs text-[#E8A0BE] font-medium">
                              <Camera className="w-3.5 h-3.5" /> Custom Request
                            </span>
                            {isCustomPbTheme && (
                              <span className="w-5 h-5 rounded-full bg-white text-[#140e11] flex items-center justify-center flex-shrink-0">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-white">
                              Custom / Admin to Design
                            </p>
                            <p className="text-[10px] text-white/60 leading-snug mt-0.5">
                              Request a brand-new layout, palette, or theme tailored for your gift.
                            </p>
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* Text Fields & Live Mini Preview */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-white/80 mb-1.5">
                            Banner Headline / Screen Title *
                          </label>
                          <input
                            type="text"
                            maxLength={48}
                            required={includePhotoboothAddon}
                            value={pbBannerTitle}
                            onChange={(e) => setPbBannerTitle(e.target.value)}
                            placeholder="e.g. Happy Birthday, Mae! 🎂"
                            className="w-full h-11 bg-black/40 border border-white/20 rounded-[10px] px-3.5 text-sm text-white outline-none focus:border-[#ca498c]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-white/80 mb-1.5">
                            Subtitle / Dedication Line
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={pbBannerSubtitle}
                            onChange={(e) => setPbBannerSubtitle(e.target.value)}
                            placeholder="e.g. From Andrie • Yuri's Craft"
                            className="w-full h-11 bg-black/40 border border-white/20 rounded-[10px] px-3.5 text-sm text-white outline-none focus:border-[#ca498c]"
                          />
                        </div>

                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-white/80 mb-1.5">
                            <Mail className="w-3.5 h-3.5 text-[#ca498c]" />
                            Envelope / Scrapbook Letter Message (Optional)
                          </label>
                          <textarea
                            rows={2}
                            maxLength={300}
                            value={pbEnvelopeLetter}
                            onChange={(e) => setPbEnvelopeLetter(e.target.value)}
                            placeholder="Short message shown inside the clickable letter envelope or scrapbook card..."
                            className="w-full bg-black/40 border border-white/20 rounded-[10px] p-3 text-xs sm:text-sm text-white outline-none focus:border-[#ca498c] resize-none"
                          />
                        </div>

                        <label className="flex items-center gap-2.5 text-xs text-white/80 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pbAutoStickers}
                            onChange={(e) => setPbAutoStickers(e.target.checked)}
                            className="accent-[#ca498c] w-4 h-4 rounded cursor-pointer flex-shrink-0"
                          />
                          <span>Include matching auto-stickers on screen</span>
                        </label>
                      </div>

                      <div
                        className="rounded-[16px] p-4 border flex flex-col justify-between min-h-[190px]"
                        style={{
                          background:
                            selectedPbPreset?.previewGradient ??
                            "linear-gradient(135deg, #3c261f 0%, #241612 60%, #140e11 100%)",
                          borderColor: selectedPbPreset?.accentHex ?? "#ca498c",
                        }}
                      >
                        <div className="flex items-center justify-between text-[11px] text-white/80">
                          <span className="px-2.5 py-0.5 rounded-full bg-black/45 backdrop-blur-sm border border-white/15">
                            {isCustomPbTheme ? "Custom Request Preview" : "Theme Request Preview"}
                          </span>
                          <span>
                            {selectedPbPreset
                              ? selectedPbPreset.stickers.slice(0, 3).join(" ")
                              : "💌 ✨ 📸"}
                          </span>
                        </div>

                        <div
                          className="my-2 rounded-[12px] p-3 border text-center shadow-lg"
                          style={{
                            backgroundColor:
                              selectedPbPreset?.windowBgHex ?? "rgba(28, 19, 17, 0.92)",
                            borderColor: selectedPbPreset?.accentHex ?? "#ca498c",
                          }}
                        >
                          <p
                            className="font-serif text-sm sm:text-base font-bold break-words"
                            style={{
                              color: selectedPbPreset?.accentLightHex ?? "#f6d5c5",
                            }}
                          >
                            {pbBannerTitle || selectedPbPreset?.name || "Custom Gift Photobooth"}
                          </p>
                          {pbBannerSubtitle && (
                            <p className="text-[11px] text-white/75 mt-0.5 break-words">
                              {pbBannerSubtitle}
                            </p>
                          )}
                        </div>

                        <div className="text-[10px] text-white/75 text-center leading-snug">
                          QR & unlock code are issued by the admin after reviewing your inquiry
                        </div>
                      </div>
                    </div>

                    {/* Optional Slot Photos for Polaroids / Scrapbook Card */}
                    <div>
                      <label className="block text-xs font-medium text-white/85 mb-1">
                        Optional Starter Photos (for Hanging Polaroid / Scrapbook Themes)
                      </label>
                      <p className="text-[11px] text-white/55 mb-2.5">
                        Upload up to 3 photos you want pre-loaded onto the photobooth screen. Recipients can still swap hanging photos anytime!
                      </p>
                      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                        {PHOTOBOOTH_SLOT_META.map((slot) => {
                          const slotUrl = pbSlotPhotos[slot.key];
                          const isBusy = uploadingSlot === slot.key;
                          return (
                            <div
                              key={slot.key}
                              className="bg-black/35 border border-white/15 rounded-[12px] p-2 flex flex-col items-center text-center gap-1.5"
                            >
                              <input
                                ref={(el) => {
                                  pbSlotInputRefs.current[slot.key] = el;
                                }}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  handleSlotPhotoUpload(slot.key, e.target.files)
                                }
                              />
                              {slotUrl ? (
                                <div className="relative w-full aspect-square rounded-[8px] overflow-hidden border border-white/20 bg-black/50">
                                  <img
                                    src={slotUrl}
                                    alt={slot.label}
                                    className="w-full h-full object-cover"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPbSlotPhotos((prev) => ({
                                        ...prev,
                                        [slot.key]: "",
                                      }))
                                    }
                                    className="absolute top-1 right-1 w-5 h-5 bg-black/75 rounded-full flex items-center justify-center text-white hover:bg-red-600 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => pbSlotInputRefs.current[slot.key]?.click()}
                                  className="w-full aspect-square rounded-[8px] border border-dashed border-white/25 hover:border-[#ca498c] bg-black/25 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-4 h-4 text-[#ca498c] animate-spin" />
                                  ) : (
                                    <Upload className="w-4 h-4 text-white/60" />
                                  )}
                                  <span className="text-[10px] text-white/60 px-1">
                                    {isBusy ? "Uploading..." : "Upload"}
                                  </span>
                                </button>
                              )}
                              <div className="leading-tight">
                                <p className="text-[11px] font-medium text-white/90">
                                  {slot.label}
                                </p>
                                <p className="text-[9px] text-white/50">{slot.hint}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ── STEP 5: CUSTOMER INFORMATION ── */}
          <div className="bg-[#140e11] border border-white/20 rounded-[20px] p-4 sm:p-6 space-y-4 shadow-xl">
            <h2 className="font-serif text-lg sm:text-xl text-white/90">5. Your Information & Delivery Card *</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-white/80 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Juan Dela Cruz"
                  className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium text-white/80 mb-1">Mobile Number or Email *</label>
                <input
                  type="text"
                  required
                  value={customerContact}
                  onChange={(e) => setCustomerContact(e.target.value)}
                  placeholder="0917XXXXXXX or you@email.com"
                  className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-white/80 mb-1">Delivery Area / Service Zone</label>
                <select
                  value={selectedZoneName}
                  onChange={(e) => setSelectedZoneName(e.target.value)}
                  className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]"
                >
                  <option value="" className="bg-[#140e11] text-white">Select Area / Other Location</option>
                  {deliveryZones.map((z) => (
                    <option key={z.id} value={z.zoneName} className="bg-[#140e11] text-white">
                      {z.zoneName}{z.isFreeDelivery ? " (Free Delivery)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium text-white/80 mb-1">Facebook Name / Profile Link (Optional)</label>
                <input
                  type="text"
                  value={customerFbLink}
                  onChange={(e) => setCustomerFbLink(e.target.value)}
                  placeholder="e.g. fb.com/username"
                  className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-white/80 mb-1">Street / Barangay / Meetup Location *</label>
              <input
                type="text"
                required
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="House/Unit No., Street, Barangay, or Meetup Point"
                className="w-full h-11 sm:h-12 bg-black/40 border border-white/20 rounded-[10px] px-4 text-sm text-white outline-none focus:border-[#ca498c]"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-white/80 mb-1">Additional Notes / Card Message</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Dedication message, preferred delivery date, or landmarks..."
                className="w-full bg-black/40 border border-white/20 rounded-[10px] p-3.5 sm:p-4 text-sm text-white outline-none focus:border-[#ca498c] resize-none"
              />
            </div>
          </div>

          {/* ── TOTAL PRICE & SUBMIT ── */}
          <div className="bg-[#140e11] border border-white/20 rounded-[20px] p-4 sm:p-6 space-y-4 shadow-xl">
            <div className="space-y-2 pb-4 border-b border-white/10">
              {includePhotoboothAddon && (
                <div className="space-y-1 text-xs text-white/70 pb-1">
                  <div className="flex items-center justify-between">
                    <span>Selected Materials Subtotal:</span>
                    <span>₱{materialsPrice}</span>
                  </div>
                  <div className="flex items-center justify-between text-[#E8A0BE]">
                    <span>QR Gift Photobooth Add-On:</span>
                    <span>+₱{PHOTOBOOTH_ADDON_PRICE}</span>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-white/80 font-medium text-sm sm:text-base">Estimated Total Price:</span>
                <span className="font-serif text-2xl sm:text-3xl text-[#ca498c]">₱{totalPrice}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleFormToAi}
                disabled={isAiThinking || isImageGenerating || isUploading || remainingGenerations <= 0}
                className="flex-1 h-12 sm:h-14 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-medium rounded-full transition-all flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm px-4 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isAiThinking || isImageGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImageIcon className="w-5 h-5" />}
                {remainingGenerations > 0
                  ? `Generate Concept from Form (${remainingGenerations}/${DAILY_IMAGE_GENERATION_LIMIT})`
                  : `Daily Limit Reached (0/${DAILY_IMAGE_GENERATION_LIMIT})`}
              </button>

              <button
                type="submit"
                disabled={isUploading || uploadingSlot !== null}
                className="flex-1 h-12 sm:h-14 bg-[#ca498c] hover:bg-[#b83d7a] text-white font-semibold rounded-full shadow-[0_4px_25px_rgba(209,126,165,0.5)] transition-all flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm px-4 disabled:opacity-50"
              >
                {isUploading || uploadingSlot !== null ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                Submit & Send to Messenger
              </button>
            </div>

            <div className="bg-black/30 border border-white/10 rounded-[14px] p-3.5 sm:p-4 flex items-start gap-3 text-xs text-white/70">
              <AlertCircle className="w-4 h-4 text-[#ca498c] flex-shrink-0 mt-0.5" />
              <p className="leading-relaxed"><strong className="text-white">Important Note:</strong> We require at least a <strong className="text-white">30% downpayment</strong> to process your custom order. Please allow <strong className="text-white">2 to 5 days</strong> for crafting and completion.</p>
            </div>
          </div>
        </form>

        {/* ── Pop-Up Modal for Generated AI Concept ── */}
        <AnimatePresence>
          {aiModal.isOpen && aiModal.imageUrl && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => setAiModal((prev) => ({ ...prev, isOpen: false }))}
            >
              <motion.div
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.9, y: 20 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-[#140e11] border border-[#ca498c]/50 rounded-[24px] p-4 sm:p-6 max-w-lg w-full max-h-[90dvh] overflow-y-auto shadow-[0_20px_60px_rgba(209,126,165,0.3)] flex flex-col gap-4 relative"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h3 className="font-serif text-base sm:text-lg text-white font-bold flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-[#ca498c]" /> AI Generated Concept
                  </h3>
                  <button
                    onClick={() => setAiModal((prev) => ({ ...prev, isOpen: false }))}
                    className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-[16px] overflow-hidden border border-white/15 bg-black flex items-center justify-center min-h-[220px] sm:min-h-[260px] max-h-[360px]">
                  <img
                    src={aiModal.imageUrl}
                    alt="AI Concept"
                    className="w-full h-full object-contain max-h-[340px]"
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      triggerAiGeneration(
                        `Please regenerate a fresh variation of this exact fuzzy wire craft design: ${aiModal.prompt}`,
                        { displayUserText: "Regenerate concept ✨", forceGenerate: true }
                      )
                    }
                    disabled={isAiThinking || isImageGenerating || remainingGenerations <= 0}
                    className="w-full sm:w-auto px-4 py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-full text-xs text-white font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isImageGenerating ? "animate-spin" : ""}`} />
                    {remainingGenerations > 0
                      ? `Regenerate (${remainingGenerations} left)`
                      : "Daily Limit Reached"}
                  </button>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      onClick={() => setAiModal((prev) => ({ ...prev, isOpen: false }))}
                      className="px-4 py-2.5 bg-white/5 hover:bg-white/10 rounded-full text-xs text-white/70 hover:text-white transition-colors cursor-pointer"
                    >
                      Exit
                    </button>

                    <button
                      type="button"
                      onClick={handleAddConceptToInspo}
                      disabled={aiModal.isAdded}
                      className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg ${
                        aiModal.isAdded
                          ? "bg-green-600 text-white cursor-default"
                          : "bg-[#ca498c] hover:bg-[#b83d7a] text-white"
                      }`}
                    >
                      {aiModal.isAdded ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      {aiModal.isAdded ? "Added to Inspo" : "Add to Inspiration"}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}