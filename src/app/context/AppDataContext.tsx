import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";

import imgItemMain from "@/imports/ItemPage/8bbe4ef13bf84089b951b93a9d69a2de0996fbf9.png";
import imgExampleImage from "@/imports/ShopPage/bd0d35e3b33ca2ee7e667baf374d09ada53d69bc.png";
import imgGallerySample from "@/imports/GalleryPage/8bbe4ef13bf84089b951b93a9d69a2de0996fbf9.png";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = createClient(supabaseUrl, supabaseKey);

export type OrderLifecycleStatus =
  | "Pending"
  | "Processing"
  | "Out for Delivery"
  | "Delivered"
  | "Cancelled";

export type CatalogStatus = "Available" | "Preorder" | "Out of Stock";

export type Product = {
  id: number;
  name: string;
  price: number;
  category: string;
  status: "Available" | "Sold Out";
  image: string;
  description: string;
  bouquetType: string;
  size: string;
};

export type DeliveryZone = {
  id: number;
  zoneName: string;
  city: string;
  isFreeDelivery: boolean;
};

export type OrderMaterialItem = {
  materialId: number;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
};

export type OrderProductItem = {
  productId: number;
  name: string;
  quantity: number;
  unitPrice: number;
};

export type Order = {
  id: string;
  isCatalogProduct?: boolean;
  title: string;
  price: number;
  category: string;
  status: OrderLifecycleStatus | CatalogStatus | "Paid";
  paymentStatus?: "Unpaid" | "Paid";
  description: string;
  definition: string;
  customer: string;
  customerId?: number | null;
  customerPhone?: string;
  customerEmail?: string;
  zoneId?: number | null;
  zoneName?: string;
  isFreeDelivery?: boolean;
  street?: string;
  size?: string;
  color?: string;
  addon?: string;
  inquiryId?: number | null;
  submissionMethod?: "Form" | "AI Chat";
  aiPrompt?: string;
  materialsUsed?: OrderMaterialItem[];
  orderItems?: OrderProductItem[];
  payment: "GCASH" | "CASH";
  paymentDate: string;
  notes?: string;
  images: string[];
};

export type InventoryItem = {
  id: string;
  name: string;
  category: string;
  stock: number;
  unit: string;
  lastRestock: string;
  unitPrice: number;
  totalValue: number;
  supplier: string;
  supplierLink?: string;
};

export type GalleryImage = {
  id: string;
  src: string;
  productId?: number;
};

export type CustomizedMaterial = {
  id: string;
  name: string;
  category: "flower" | "wrapper";
  price: number;
  image?: string;
};

export type CustomOrderSubmission = {
  orderId: string;
  title: string;
  price: number;
  category: string;
  size: string;
  color?: string;
  themeInput?: string;
  description: string;
  definition: string;
  customerName: string;
  customerContact: string;
  customerAddress: string;
  notes: string;
  selectedMaterials: { materialId: string; quantity: number }[];
  images: string[];
  aiConcepts?: { prompt: string; imageUrl: string }[];
  submissionMethod?: "Form" | "AI Chat";
};

export type PhotoboothQrRecord = {
  qrCodeId?: number;
  shareCode: string;
  presetId: string;
  bannerTitle: string;
  bannerSubtitle?: string;
  autoStickers: boolean;
  customerId?: number | null;
  orderId?: string | null;
  scanCount?: number;
};

export type SharedChatMessage = {
  id: string;
  sender: "Customer" | "AI";
  text: string;
  imageUrl?: string;
  prompt?: string;
};

type ImageOrders = Record<number, number[]>;

interface AppDataContextValue {
  products: Product[];
  nextCatalogProductId: string;
  getPrimaryImageIndex: (productId: number) => number;
  setPrimaryImage: (productId: number, imgIndex: number) => void;

  deliveryZones: DeliveryZone[];

  orders: Order[];
  addOrder: (o: Order) => Promise<void>;
  submitNormalizedCustomOrder: (payload: CustomOrderSubmission) => Promise<void>;
  updateOrder: (id: string, patch: Partial<Order>) => Promise<void>;
  cancelOrder: (id: string) => Promise<void>;
  deleteOrder: (id: string) => Promise<void>;

  inventory: InventoryItem[];
  addInventoryItem: (item: InventoryItem) => Promise<void>;
  updateInventoryItem: (id: string, patch: Partial<InventoryItem>) => Promise<void>;
  deleteInventoryItem: (id: string) => Promise<void>;

  galleryImages: GalleryImage[];
  addGalleryImage: (img: GalleryImage) => Promise<void>;
  deleteGalleryImage: (id: string) => Promise<void>;

  customizedMaterials: CustomizedMaterial[];
  addCustomizedMaterial: (item: CustomizedMaterial) => Promise<void>;
  updateCustomizedMaterial: (id: string, patch: Partial<CustomizedMaterial>) => Promise<void>;
  deleteCustomizedMaterial: (id: string) => Promise<void>;

  savePhotoboothQrCode: (params: PhotoboothQrRecord) => Promise<void>;
  getPhotoboothQrCodeByShareCode: (shareCode: string) => Promise<PhotoboothQrRecord | null>;
  getPhotoboothQrCodes: () => Promise<PhotoboothQrRecord[]>;
  logPhotoboothActivity: (shareCode?: string) => Promise<void>;

  activeChatSessionId: number | null;
  sharedChatHistory: SharedChatMessage[];
  createChatSession: () => Promise<number | null>;
  ensureChatSession: () => Promise<number | null>;
  appendLocalChatMessage: (msg: SharedChatMessage) => void;
  logChatMessage: (sessionId: number | null, sender: "Customer" | "AI", messageText: string) => Promise<void>;
  resetChatSession: () => Promise<void>;
}

const SEED_PRODUCTS: Product[] = [
  {
    id: 1,
    name: "Lily Gold Purple Bouquet",
    price: 170,
    category: "Bouquets",
    status: "Available",
    image: imgItemMain,
    description:
      "A beautiful handmade bouquet featuring vibrant yellow lilies, delicate purple and pink flowers, and lush greenery, wrapped in elegant lavender paper with a soft white ribbon.",
    bouquetType: "Medium Bouquet",
    size: "Approx. 35cm H",
  },
  {
    id: 2,
    name: "Pink Lily Bouquet",
    price: 120,
    category: "Bouquets",
    status: "Available",
    image: imgExampleImage,
    description:
      "A delicate handmade bouquet of soft pink lilies crafted with fuzzy wire, wrapped in pastel tissue paper. Perfect for expressing warmth and affection.",
    bouquetType: "Small Bouquet",
    size: "Approx. 28cm H",
  },
];

const SEED_DELIVERY_ZONES: DeliveryZone[] = [
  { id: 1, zoneName: "Pulanglupa Uno", city: "", isFreeDelivery: true },
  { id: 2, zoneName: "Naga Road Area", city: "", isFreeDelivery: true },
  { id: 3, zoneName: "BF Homes", city: "", isFreeDelivery: false },
  { id: 4, zoneName: "Sucat", city: "", isFreeDelivery: false },
  { id: 5, zoneName: "Makati CBD", city: "", isFreeDelivery: false },
];

const SEED_GALLERY: GalleryImage[] = [
  { id: "1", src: imgGallerySample, productId: 1 },
  { id: "2", src: imgItemMain, productId: 1 },
  { id: "3", src: imgExampleImage, productId: 2 },
];

const SEED_MATERIALS: CustomizedMaterial[] = [
  { id: "1", name: "Sunflower", category: "flower", price: 50 },
  { id: "2", name: "Rose", category: "flower", price: 40 },
  { id: "3", name: "Classic Cellophane", category: "wrapper", price: 30 },
  { id: "4", name: "Korean Paper", category: "wrapper", price: 45 },
];

const ACTIVE_STOCK_STATUSES = new Set(["Processing", "Out for Delivery", "Delivered"]);
const LEGACY_CHAT_SESSION_KEY = "fazzyu_chat_session_id";
const CHAT_SESSION_KEY_PREFIX = "fazzyu_chat_session_id_";

const AppDataContext = createContext<AppDataContextValue | null>(null);

function isShortPhotoboothCode(raw: string): boolean {
  return /^FAZZYU-PB-[A-Z0-9]{4,12}$/i.test(raw.trim());
}

function normalizePhotoboothShareCode(raw: string): string {
  const trimmed = raw.trim();
  if (isShortPhotoboothCode(trimmed)) {
    return trimmed.toUpperCase();
  }
  return trimmed;
}

function formatSupabaseError(err: any): string {
  if (!err) return "Unknown Supabase error";
  const parts = [
    err.code ? `[${err.code}]` : "",
    err.message || "Request failed",
    err.details ? `(${err.details})` : "",
    err.hint ? `Hint: ${err.hint}` : "",
  ].filter(Boolean);
  return parts.join(" ");
}

function mapPhotoboothQrRow(row: any): PhotoboothQrRecord {
  return {
    qrCodeId: Number(row.qr_code_id),
    shareCode: String(row.share_code || "").trim(),
    presetId: String(row.preset_id || "").trim(),
    bannerTitle: row.banner_title || "",
    bannerSubtitle: row.banner_subtitle || undefined,
    autoStickers:
      typeof row.auto_stickers === "boolean"
        ? row.auto_stickers
        : String(row.auto_stickers ?? "true").toLowerCase() !== "false" &&
          row.auto_stickers !== 0,
    customerId: row.customer_id ?? null,
    orderId: row.order_id ?? null,
    scanCount: Number(row.scan_count ?? 0),
  };
}

function getChatSessionStorageKey(userId: string | null): string {
  return `${CHAT_SESSION_KEY_PREFIX}${userId || "guest"}`;
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem("yc_app_data");
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return null;
}

function saveToStorage(data: object) {
  try {
    localStorage.setItem("yc_app_data", JSON.stringify(data));
  } catch {
    // ignore
  }
}

function loadSavedChatSessionId(userId: string | null): number | null {
  try {
    localStorage.removeItem(LEGACY_CHAT_SESSION_KEY);
    const saved = localStorage.getItem(getChatSessionStorageKey(userId));
    if (!saved) return null;
    const parsed = Number(saved);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function parseOrderNotesMeta(rawNotes?: string | null): {
  cleanNotes: string;
  paymentStatus: "Unpaid" | "Paid";
  stockDeducted: boolean;
} {
  const source = rawNotes || "";
  const isPaid = /\[PAYMENT:\s*PAID\]/i.test(source);
  const stockDeducted = /\[STOCK_DEDUCTED\]/i.test(source);
  const cleanNotes = source
    .replace(/\[PAYMENT:\s*(PAID|UNPAID)\]\s*/gi, "")
    .replace(/\[STOCK_DEDUCTED\]\s*/gi, "")
    .trim();

  return {
    cleanNotes,
    paymentStatus: isPaid ? "Paid" : "Unpaid",
    stockDeducted,
  };
}

function buildOrderNotesWithMeta(
  cleanNotes: string,
  paymentStatus: "Unpaid" | "Paid",
  stockDeducted: boolean
): string | null {
  const tags: string[] = [];
  if (paymentStatus === "Paid") tags.push("[PAYMENT: PAID]");
  if (stockDeducted) tags.push("[STOCK_DEDUCTED]");
  const body = cleanNotes.trim();
  const combined = [...tags, body].filter(Boolean).join("\n").trim();
  return combined || null;
}

function mapDbStatusToUi(dbStatus: string, isCustomerOrder: boolean): Order["status"] {
  if (!isCustomerOrder) {
    if (dbStatus === "Preorder") return "Preorder";
    if (dbStatus === "Cancelled" || dbStatus === "Out of Stock") return "Out of Stock";
    return "Available";
  }

  switch (dbStatus) {
    case "Processing":
      return "Processing";
    case "Out for Delivery":
      return "Out for Delivery";
    case "Delivered":
    case "Paid":
      return "Delivered";
    case "Cancelled":
      return "Cancelled";
    default:
      return "Pending";
  }
}

function mapUiStatusToDb(uiStatus?: string): string {
  switch (uiStatus) {
    case "Paid":
    case "Delivered":
      return "Delivered";
    case "Out of Stock":
    case "Cancelled":
      return "Cancelled";
    case "Preorder":
      return "Preorder";
    case "Available":
    case "Processing":
      return "Processing";
    case "Out for Delivery":
      return "Out for Delivery";
    default:
      return "Pending";
  }
}

function normalizeOrderId(rawId: string): string {
  const cleaned = rawId.trim();
  if (cleaned.startsWith("#YC-CUST-")) return cleaned.slice(0, 30);
  if (/^#YC-\d+$/i.test(cleaned)) return cleaned.toUpperCase().slice(0, 30);
  const suffix = cleaned.replace(/^#?(YC-CUST-|YC-)?/i, "");
  return `#YC-CUST-${suffix}`.slice(0, 30);
}

function extractCatalogProductId(orderId: string): number | null {
  const match = orderId.trim().match(/^#YC-(\d+)$/i);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

function detectDeliveryZoneId(address: string, zones: DeliveryZone[]): number | null {
  const lower = address.toLowerCase();
  const matched = zones.find((z) => lower.includes(z.zoneName.toLowerCase()));
  if (matched) return matched.id;
  if (lower.includes("pulanglupa")) return 1;
  if (lower.includes("naga")) return 2;
  if (lower.includes("bf")) return 3;
  if (lower.includes("sucat")) return 4;
  if (lower.includes("makati")) return 5;
  return null;
}

function buildSeedCatalogOrders(): Order[] {
  return SEED_PRODUCTS.map((p) => ({
    id: `#YC-${p.id}`,
    isCatalogProduct: true,
    title: p.name,
    price: p.price,
    category: p.category,
    status: p.status === "Available" ? "Available" : "Out of Stock",
    description: p.description,
    definition: "Stock: 10 pcs",
    customer: "",
    payment: "GCASH",
    paymentDate: new Date().toISOString().split("T")[0],
    notes: "",
    images: p.image ? [p.image] : [],
  }));
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const stored = loadFromStorage();

  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [nextCatalogProductId, setNextCatalogProductId] = useState<string>("");
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>(SEED_DELIVERY_ZONES);
  const [imageOrders, setImageOrders] = useState<ImageOrders>(stored?.imageOrders ?? {});
  const [orders, setOrders] = useState<Order[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [customizedMaterials, setCustomizedMaterials] = useState<CustomizedMaterial[]>([]);

  const authUserIdRef = useRef<string | null>(null);
  const authUserEmailRef = useRef<string | null>(null);

  const [activeChatSessionId, setActiveChatSessionId] = useState<number | null>(() =>
    loadSavedChatSessionId(null)
  );
  const [sharedChatHistory, setSharedChatHistory] = useState<SharedChatMessage[]>([]);
  const loadedChatSessionRef = useRef<number | null>(null);

  // Isolate AI chat sessions per authenticated user and clear on logout / account switch
  useEffect(() => {
    function handleAuthTransition(nextUserId: string | null, nextEmail: string | null) {
      const prevUserId = authUserIdRef.current;
      authUserIdRef.current = nextUserId;
      authUserEmailRef.current = nextEmail;

      if (prevUserId !== nextUserId) {
        loadedChatSessionRef.current = null;
        setSharedChatHistory([]);

        if (!nextUserId) {
          try {
            localStorage.removeItem(getChatSessionStorageKey(null));
          } catch {
            // ignore
          }
          setActiveChatSessionId(null);
        } else {
          setActiveChatSessionId(loadSavedChatSessionId(nextUserId));
        }
      }
    }

    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user ?? null;
      handleAuthTransition(user?.id ?? null, user?.email ?? null);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      handleAuthTransition(user?.id ?? null, user?.email ?? null);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!activeChatSessionId) return;
    if (loadedChatSessionRef.current === activeChatSessionId) return;

    let cancelled = false;
    const targetSessionId = activeChatSessionId;

    async function loadSavedChatHistory() {
      const { data, error } = await supabase
        .from("chat_message")
        .select("message_id, sender, message_text, sent_at")
        .eq("session_id", targetSessionId)
        .order("sent_at", { ascending: true });

      if (cancelled || activeChatSessionId !== targetSessionId) return;

      if (!error && data) {
        loadedChatSessionRef.current = targetSessionId;
        if (data.length > 0) {
          setSharedChatHistory(
            data.map((row: any) => ({
              id: `db-${row.message_id}`,
              sender: row.sender === "Customer" ? "Customer" : "AI",
              text: row.message_text,
            }))
          );
        }
      }
    }

    loadSavedChatHistory();
    return () => {
      cancelled = true;
    };
  }, [activeChatSessionId]);

  async function fetchAllNormalizedData() {
    const [
      { data: prodData, error: prodErr },
      { data: zoneData, error: zoneErr },
      { data: orderData, error: orderErr },
      { data: matData, error: matErr },
      { data: galData, error: galErr },
    ] = await Promise.all([
      supabase
        .from("product")
        .select(
          "product_id, product_name, description, price, stock_quantity, image_url, is_visible, category(category_name)"
        )
        .order("product_id", { ascending: true }),
      supabase
        .from("delivery_zone")
        .select("zone_id, zone_name, is_free_delivery")
        .order("zone_id", { ascending: true }),
      supabase
        .from("orders")
        .select(`
          order_id,
          customer_id,
          inquiry_id,
          zone_id,
          payment_method,
          order_date,
          status,
          street,
          barangay,
          size,
          color,
          addon,
          notes,
          customer(customer_id, first_name, last_name, email, phone),
          delivery_zone(zone_id, zone_name, is_free_delivery),
          customization_inquiry(
            inquiry_id,
            submission_method,
            arrangement,
            additional_instructions,
            estimated_price,
            final_price,
            status,
            reference_image(image_url),
            ai_design(prompt_text, generated_image_url),
            inquiry_material(
              quantity,
              material(material_id, item_name, unit, unit_price)
            )
          ),
          order_item!order_item_order_id_fkey(
            order_id,
            product_id,
            quantity,
            unit_price,
            product(product_name, category(category_name))
          ),
          order_item_material(
            order_id,
            product_id,
            material_id,
            material(material_id, item_name, unit, unit_price)
          )
        `)
        .order("order_date", { ascending: false }),
      supabase
        .from("material")
        .select(
          "material_id, item_name, color, description, image_url, stock, unit, unit_price, last_restock, is_available, material_type(type_name)"
        )
        .order("material_id", { ascending: true }),
      supabase
        .from("gallery_image")
        .select("gallery_image_id, image_url, caption, display_order")
        .order("display_order", { ascending: true }),
    ]);

    if (zoneErr) console.error("delivery_zone query error:", zoneErr);
    if (orderErr) console.error("orders query error:", orderErr);
    if (prodErr) console.error("product query error:", prodErr);

    // 1. Products (feeds storefront `products` AND Admin Product Catalog)
    let catalogAsOrders: Order[] = [];
    if (!prodErr && prodData) {
      const maxProdId = prodData.reduce(
        (max: number, p: any) => Math.max(max, Number(p.product_id) || 0),
        0
      );
      setNextCatalogProductId(`#YC-${maxProdId + 1}`);

      if (prodData.length > 0) {
        setProducts(
          prodData.map((p: any) => {
            const catName = p.category?.category_name || "Bouquets";
            const inStock = (p.stock_quantity ?? 0) > 0 && p.is_visible !== false;
            return {
              id: p.product_id,
              name: p.product_name,
              price: Number(p.price ?? 0),
              category: catName,
              status: inStock ? "Available" : "Sold Out",
              image: p.image_url || imgExampleImage,
              description: p.description || "Handmade fuzzy-wire craft by Yuri's Craft.",
              bouquetType: `${catName} Arrangement`,
              size: "Standard",
            };
          })
        );

        catalogAsOrders = prodData.map((p: any) => {
          const catName = p.category?.category_name || "Bouquets";
          const qty = Number(p.stock_quantity ?? 0);
          const catalogStatus: CatalogStatus =
            p.is_visible === false
              ? "Out of Stock"
              : qty > 0
              ? "Available"
              : "Preorder";

          return {
            id: `#YC-${p.product_id}`,
            isCatalogProduct: true,
            title: p.product_name,
            price: Number(p.price ?? 0),
            category: catName,
            status: catalogStatus,
            description: p.description || "",
            definition: `Stock: ${qty} pcs`,
            customer: "",
            payment: "GCASH",
            paymentDate: new Date().toISOString().split("T")[0],
            notes: "",
            images: p.image_url ? [p.image_url] : [],
          };
        });
      } else {
        setProducts(SEED_PRODUCTS);
        catalogAsOrders = buildSeedCatalogOrders();
      }
    } else {
      setProducts(SEED_PRODUCTS);
      setNextCatalogProductId(`#YC-${SEED_PRODUCTS.length + 1}`);
      catalogAsOrders = buildSeedCatalogOrders();
    }

    // 2. Delivery Zones
    const activeZones: DeliveryZone[] =
      !zoneErr && zoneData && zoneData.length > 0
        ? zoneData.map((z: any) => ({
            id: z.zone_id,
            zoneName: z.zone_name,
            city: "",
            isFreeDelivery: Boolean(z.is_free_delivery),
          }))
        : SEED_DELIVERY_ZONES;
    setDeliveryZones(activeZones);

    // 3. Customer Orders (from `orders` table — always `isCatalogProduct: false`, Admin-only)
    let customerOrders: Order[] = [];
    if (!orderErr && orderData) {
      customerOrders = orderData.map((row: any) => {
        const cust = row.customer;
        const zone = row.delivery_zone;
        const inq = row.customization_inquiry;
        const items = row.order_item || [];
        const oimRows = row.order_item_material || [];
        const inqMats = inq?.inquiry_material || [];

        const mappedOrderItems: OrderProductItem[] = items.map((it: any) => ({
          productId: Number(it.product_id),
          name: it.product?.product_name || `Product #${it.product_id}`,
          quantity: Number(it.quantity || 1),
          unitPrice: Number(it.unit_price || 0),
        }));

        const matMap = new Map<number, OrderMaterialItem>();
        for (const oim of oimRows) {
          if (!oim.material) continue;
          const mId = Number(oim.material.material_id);
          const existingMat = matMap.get(mId);
          matMap.set(mId, {
            materialId: mId,
            name: oim.material.item_name,
            quantity: (existingMat?.quantity || 0) + 1,
            unit: oim.material.unit || "pcs",
            unitPrice: Number(oim.material.unit_price || 0),
          });
        }
        if (matMap.size === 0) {
          for (const im of inqMats) {
            if (!im.material) continue;
            const mId = Number(im.material.material_id);
            matMap.set(mId, {
              materialId: mId,
              name: im.material.item_name,
              quantity: Number(im.quantity || 1),
              unit: im.material.unit || "pcs",
              unitPrice: Number(im.material.unit_price || 0),
            });
          }
        }
        const mappedMaterials: OrderMaterialItem[] = Array.from(matMap.values());

        const itemTotal = mappedOrderItems.reduce(
          (sum, it) => sum + it.quantity * it.unitPrice,
          0
        );
        const computedPrice =
          inq?.final_price !== null &&
          inq?.final_price !== undefined &&
          Number(inq.final_price) > 0
            ? Number(inq.final_price)
            : itemTotal > 0
            ? itemTotal
            : Number(inq?.final_price ?? inq?.estimated_price ?? 0);

        const refImgs = (inq?.reference_image || [])
          .map((r: any) => r.image_url)
          .filter(Boolean);
        const aiDesigns = inq?.ai_design || [];
        const aiImgs = aiDesigns
          .map((a: any) => a.generated_image_url)
          .filter(Boolean);
        const allImages = Array.from(new Set([...refImgs, ...aiImgs]));
        const firstAiPrompt = aiDesigns.find((a: any) => a.prompt_text)?.prompt_text;

        const firstProductCat = items[0]?.product?.category?.category_name;
        const inferredCat =
          firstProductCat ||
          (inq?.arrangement?.includes("Dolls")
            ? "Dolls"
            : inq?.arrangement?.includes("Themed")
            ? "Themed"
            : inq?.arrangement?.includes("Crafts")
            ? "Crafts"
            : "Bouquets");

        const customerFullName = cust
          ? `${cust.first_name || ""} ${cust.last_name || ""}`.trim()
          : "";

        const { cleanNotes, paymentStatus } = parseOrderNotesMeta(row.notes);
        const resolvedPaymentStatus: "Unpaid" | "Paid" =
          row.status === "Delivered" || row.status === "Paid"
            ? "Paid"
            : paymentStatus;

        const fullStreet = [row.street, row.barangay].filter(Boolean).join(", ");

        const defParts = [
          row.size ? `Size: ${row.size}` : null,
          row.color ? `Color: ${row.color}` : null,
          row.addon ? `Add-on: ${row.addon}` : null,
          zone?.zone_name ? `Zone: ${zone.zone_name}` : null,
          fullStreet ? `Address: ${fullStreet}` : null,
        ].filter(Boolean);

        return {
          id: row.order_id,
          isCatalogProduct: false,
          title:
            inq?.arrangement ||
            items[0]?.product?.product_name ||
            "Custom Creation",
          price: computedPrice,
          category: inferredCat,
          status: mapDbStatusToUi(row.status, true),
          paymentStatus: resolvedPaymentStatus,
          description: inq?.additional_instructions || "Custom client request.",
          definition: defParts.join(" | ") || "Standard specification",
          customer: customerFullName,
          customerId: row.customer_id ?? cust?.customer_id ?? null,
          customerPhone: cust?.phone || "",
          customerEmail: cust?.email || "",
          zoneId: row.zone_id ?? zone?.zone_id ?? null,
          zoneName: zone?.zone_name || "",
          isFreeDelivery: Boolean(zone?.is_free_delivery),
          street: fullStreet,
          size: row.size || "",
          color: row.color || "",
          addon: row.addon || "",
          inquiryId: row.inquiry_id ?? inq?.inquiry_id ?? null,
          submissionMethod:
            inq?.submission_method === "AI Chat" ? "AI Chat" : "Form",
          aiPrompt: firstAiPrompt || "",
          materialsUsed: mappedMaterials,
          orderItems: mappedOrderItems,
          payment: row.payment_method === "COD" ? "CASH" : "GCASH",
          paymentDate: row.order_date || new Date().toISOString().split("T")[0],
          notes: cleanNotes,
          images: allImages,
        };
      });
    }

    setOrders([...customerOrders, ...catalogAsOrders]);

    // 4. Materials -> feeds BOTH `inventory` & `customizedMaterials`
    if (!matErr && matData && matData.length > 0) {
      const formattedInv: InventoryItem[] = matData.map((m: any) => {
        const stockNum = Number(m.stock ?? 0);
        const unitPriceNum = Number(m.unit_price ?? 0);
        return {
          id: String(m.material_id),
          name: m.item_name,
          category: m.material_type?.type_name || "Fuzzy Wire",
          stock: stockNum,
          unit: m.unit || "pcs",
          lastRestock: m.last_restock || new Date().toISOString().split("T")[0],
          unitPrice: unitPriceNum,
          totalValue: stockNum * unitPriceNum,
          supplier: m.description || "Craft Supplies PH",
          supplierLink: m.image_url || "",
        };
      });
      setInventory(formattedInv);

      const customMats: CustomizedMaterial[] = matData
        .filter((m: any) => m.is_available !== false)
        .map((m: any) => {
          const tName = (m.material_type?.type_name || "").toLowerCase();
          const matCategory: "flower" | "wrapper" =
            tName.includes("wrap") ||
            tName.includes("paper") ||
            tName.includes("fabric")
              ? "wrapper"
              : "flower";
          return {
            id: String(m.material_id),
            name: m.item_name,
            category: matCategory,
            price: Number(m.unit_price ?? 0),
            image: m.image_url || undefined,
          };
        });
      setCustomizedMaterials(
        customMats.length > 0 ? customMats : SEED_MATERIALS
      );
    } else {
      setCustomizedMaterials(SEED_MATERIALS);
    }

    // 5. Gallery
    if (!galErr && galData && galData.length > 0) {
      setGalleryImages(
        galData.map((g: any) => ({
          id: String(g.gallery_image_id),
          src: g.image_url,
          productId: undefined,
        }))
      );
    } else {
      setGalleryImages(SEED_GALLERY);
    }
  }

  useEffect(() => {
    fetchAllNormalizedData();

    const channel = supabase
      .channel("fazzyu-3nf-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => fetchAllNormalizedData())
      .on("postgres_changes", { event: "*", schema: "public", table: "order_item" }, () => fetchAllNormalizedData())
      .on("postgres_changes", { event: "*", schema: "public", table: "order_item_material" }, () => fetchAllNormalizedData())
      .on("postgres_changes", { event: "*", schema: "public", table: "customization_inquiry" }, () => fetchAllNormalizedData())
      .on("postgres_changes", { event: "*", schema: "public", table: "product" }, () => fetchAllNormalizedData())
      .on("postgres_changes", { event: "*", schema: "public", table: "material" }, () => fetchAllNormalizedData())
      .on("postgres_changes", { event: "*", schema: "public", table: "delivery_zone" }, () => fetchAllNormalizedData())
      .on("postgres_changes", { event: "*", schema: "public", table: "gallery_image" }, () => fetchAllNormalizedData())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    saveToStorage({ imageOrders });
  }, [imageOrders]);

  function getPrimaryImageIndex(productId: number): number {
    const order = imageOrders[productId];
    return order?.[0] ?? 0;
  }

  function setPrimaryImage(productId: number, imgIndex: number) {
    setImageOrders((prev) => {
      const current = prev[productId] ?? [];
      const rest = current.filter((i) => i !== imgIndex);
      return { ...prev, [productId]: [imgIndex, ...rest] };
    });
  }

  async function resolveCategoryId(categoryName: string): Promise<number> {
    const clean = (categoryName || "Bouquets").trim().slice(0, 60);
    const { data: existing } = await supabase
      .from("category")
      .select("category_id")
      .ilike("category_name", clean)
      .limit(1)
      .maybeSingle();

    if (existing) return existing.category_id;

    const { data: created, error } = await supabase
      .from("category")
      .insert({ category_name: clean })
      .select("category_id")
      .single();

    if (error) return 1;
    return created.category_id;
  }

  async function findOrCreateCustomer(
    fullName: string,
    contact?: string,
    explicitPhone?: string,
    explicitEmail?: string
  ): Promise<number> {
    const parts = fullName.trim().split(/\s+/);
    const firstName = (parts[0] || "Guest").slice(0, 50);
    const lastName = (parts.slice(1).join(" ") || "Customer").slice(0, 50);
    const isEmail = contact?.includes("@");
    const rawEmail = explicitEmail ?? (isEmail ? contact : "");
    const rawPhone = explicitPhone ?? (!isEmail ? contact : "");

    const cleanEmail = rawEmail?.trim() ? rawEmail.trim().slice(0, 150) : null;
    const digitsPhone = rawPhone
      ? rawPhone.replace(/[^0-9+-]/g, "").slice(0, 20)
      : "";
    const cleanPhone = digitsPhone.length >= 7 ? digitsPhone : null;

    if (cleanEmail) {
      const { data: byEmail } = await supabase
        .from("customer")
        .select("customer_id")
        .eq("email", cleanEmail)
        .maybeSingle();
      if (byEmail) return byEmail.customer_id;
    }

    const { data: existing } = await supabase
      .from("customer")
      .select("customer_id")
      .ilike("first_name", firstName)
      .ilike("last_name", lastName)
      .limit(1)
      .maybeSingle();

    if (existing) {
      if (cleanPhone || cleanEmail) {
        await supabase
          .from("customer")
          .update({
            ...(cleanPhone ? { phone: cleanPhone } : {}),
            ...(cleanEmail ? { email: cleanEmail } : {}),
          })
          .eq("customer_id", existing.customer_id);
      }
      return existing.customer_id;
    }

    const { data: inserted, error } = await supabase
      .from("customer")
      .insert({
        first_name: firstName,
        last_name: lastName,
        email: cleanEmail,
        phone: cleanPhone,
      })
      .select("customer_id")
      .single();

    if (error) throw error;
    return inserted.customer_id;
  }

  async function syncOrderItemsAndMaterials(
    targetOrderId: string,
    items: OrderProductItem[],
    materials: OrderMaterialItem[]
  ): Promise<void> {
    const { error: delMatErr } = await supabase
      .from("order_item_material")
      .delete()
      .eq("order_id", targetOrderId);
    if (delMatErr) throw delMatErr;

    const { error: delItemErr } = await supabase
      .from("order_item")
      .delete()
      .eq("order_id", targetOrderId);
    if (delItemErr) throw delItemErr;

    const validItems = (items || []).filter(
      (it) => Number.isFinite(it.productId) && it.productId > 0 && it.quantity > 0
    );
    const validMats = (materials || []).filter(
      (m) => Number.isFinite(m.materialId) && m.materialId > 0 && m.quantity > 0
    );

    let itemsToInsert = [...validItems];
    if (itemsToInsert.length === 0 && validMats.length > 0 && products.length > 0) {
      itemsToInsert = [
        {
          productId: products[0].id,
          name: products[0].name,
          quantity: 1,
          unitPrice: products[0].price,
        },
      ];
    }

    if (itemsToInsert.length > 0) {
      const { error: itemErr } = await supabase.from("order_item").insert(
        itemsToInsert.map((item) => ({
          order_id: targetOrderId,
          product_id: item.productId,
          quantity: item.quantity,
          unit_price: Math.max(0, Number(item.unitPrice || 0)),
        }))
      );
      if (itemErr) throw itemErr;
    }

    const primaryProductId = itemsToInsert[0]?.productId;
    if (primaryProductId && validMats.length > 0) {
      const uniqueMaterialIds = Array.from(
        new Set(validMats.map((m) => m.materialId))
      );
      const { error: matErr } = await supabase
        .from("order_item_material")
        .insert(
          uniqueMaterialIds.map((materialId) => ({
            order_id: targetOrderId,
            product_id: primaryProductId,
            material_id: materialId,
          }))
        );
      if (matErr) throw matErr;
    }
  }

  async function adjustInventoryForOrder(
    order: Order,
    direction: "deduct" | "restore"
  ): Promise<void> {
    const materials = order.materialsUsed || [];
    const items = order.orderItems || [];
    if (materials.length === 0 && items.length === 0) return;

    if (direction === "deduct") {
      for (const mat of materials) {
        const { data: matRow, error } = await supabase
          .from("material")
          .select("item_name, stock")
          .eq("material_id", mat.materialId)
          .single();
        if (error) throw error;
        if ((matRow.stock ?? 0) < mat.quantity) {
          throw new Error(
            `Insufficient material stock for "${matRow.item_name}" (Available: ${matRow.stock}, Needed: ${mat.quantity}).`
          );
        }
      }

      for (const item of items) {
        const { data: prodRow, error } = await supabase
          .from("product")
          .select("product_name, stock_quantity")
          .eq("product_id", item.productId)
          .single();
        if (error) throw error;
        if ((prodRow.stock_quantity ?? 0) < item.quantity) {
          throw new Error(
            `Insufficient product stock for "${prodRow.product_name}" (Available: ${prodRow.stock_quantity}, Needed: ${item.quantity}).`
          );
        }
      }
    }

    const factor = direction === "deduct" ? -1 : 1;

    for (const mat of materials) {
      const { data: matRow } = await supabase
        .from("material")
        .select("stock")
        .eq("material_id", mat.materialId)
        .single();
      if (matRow) {
        const nextStock = Math.max(
          0,
          Number(matRow.stock || 0) + factor * mat.quantity
        );
        const { error } = await supabase
          .from("material")
          .update({ stock: nextStock, is_available: nextStock > 0 })
          .eq("material_id", mat.materialId);
        if (error) throw error;
      }
    }

    for (const item of items) {
      const { data: prodRow } = await supabase
        .from("product")
        .select("stock_quantity")
        .eq("product_id", item.productId)
        .single();
      if (prodRow) {
        const nextQty = Math.max(
          0,
          Number(prodRow.stock_quantity || 0) + factor * item.quantity
        );
        const { error } = await supabase
          .from("product")
          .update({ stock_quantity: nextQty })
          .eq("product_id", item.productId);
        if (error) throw error;
      }
    }
  }

  async function submitNormalizedCustomOrder(payload: CustomOrderSubmission) {
    const validOrderId = normalizeOrderId(payload.orderId);
    const customerId = await findOrCreateCustomer(
      payload.customerName,
      payload.customerContact
    );

    const { data: inquiryRow, error: inqErr } = await supabase
      .from("customization_inquiry")
      .insert({
        customer_id: customerId,
        submission_method: payload.submissionMethod || "Form",
        arrangement: payload.title.slice(0, 100),
        additional_instructions: payload.description || null,
        estimated_price: payload.price,
        final_price: payload.price,
        status: "Pending",
      })
      .select("inquiry_id")
      .single();

    if (inqErr) throw inqErr;
    const inquiryId = inquiryRow.inquiry_id;

    const validMaterials = payload.selectedMaterials
      .map((m) => ({
        materialId: Number(m.materialId),
        quantity: m.quantity,
      }))
      .filter(
        (m) =>
          Number.isFinite(m.materialId) && m.materialId > 0 && m.quantity > 0
      );

    if (validMaterials.length > 0) {
      const { error: imErr } = await supabase.from("inquiry_material").insert(
        validMaterials.map((m) => ({
          inquiry_id: inquiryId,
          material_id: m.materialId,
          quantity: m.quantity,
        }))
      );
      if (imErr) throw imErr;
    }

    if (payload.images.length > 0) {
      await supabase.from("reference_image").insert(
        payload.images.map((url) => ({
          inquiry_id: inquiryId,
          image_url: url,
        }))
      );
    }

    if (payload.aiConcepts && payload.aiConcepts.length > 0) {
      await supabase.from("ai_design").insert(
        payload.aiConcepts.map((c) => ({
          inquiry_id: inquiryId,
          prompt_text: c.prompt || "Custom AI bouquet design",
          generated_image_url: c.imageUrl,
          disclaimer_acknowledged: true,
        }))
      );
    }

    const zoneId = detectDeliveryZoneId(payload.customerAddress, deliveryZones);
    const { error: orderErr } = await supabase.from("orders").insert({
      order_id: validOrderId,
      customer_id: customerId,
      inquiry_id: inquiryId,
      zone_id: zoneId,
      payment_method: "GCash",
      status: "Pending",
      street: payload.customerAddress
        ? payload.customerAddress.slice(0, 100)
        : null,
      size: payload.size || null,
      color: payload.color ? payload.color.slice(0, 60) : null,
      addon: payload.themeInput ? payload.themeInput.slice(0, 60) : null,
      notes: payload.notes ? payload.notes.trim() : null,
    });

    if (orderErr) throw orderErr;
    await fetchAllNormalizedData();
    await resetChatSession();
  }

  async function addOrder(o: Order) {
    const isCatalogProduct =
      o.isCatalogProduct === true ||
      (!o.customer?.trim() && !o.id.trim().toUpperCase().startsWith("#YC-CUST-"));

    if (isCatalogProduct) {
      const categoryId = await resolveCategoryId(o.category);
      const isPreorder = o.status === "Preorder";
      const isHidden = o.status === "Out of Stock";

      const { error: prodInsertErr } = await supabase.from("product").insert({
        product_name: (o.title || "New Product").slice(0, 120),
        category_id: categoryId,
        description: o.description || o.definition || null,
        price: Math.max(0, Number(o.price || 0)),
        stock_quantity: isPreorder || isHidden ? 0 : 10,
        image_url: o.images?.[0] || null,
        is_visible: !isHidden,
      });

      if (prodInsertErr) throw prodInsertErr;
      await fetchAllNormalizedData();
      return;
    }

    const validOrderId = normalizeOrderId(o.id);
    const customerId = await findOrCreateCustomer(
      o.customer,
      undefined,
      o.customerPhone,
      o.customerEmail
    );

    const dbStatus = mapUiStatusToDb(o.status);
    const isPaid =
      o.paymentStatus === "Paid" ||
      o.status === "Paid" ||
      dbStatus === "Delivered";

    const { data: inquiryRow, error: inqErr } = await supabase
      .from("customization_inquiry")
      .insert({
        customer_id: customerId,
        submission_method: o.submissionMethod || "Form",
        arrangement: (o.title || "Custom Order").slice(0, 100),
        additional_instructions: o.description || o.definition || null,
        estimated_price: Number(o.price || 0),
        final_price: Number(o.price || 0),
        status:
          dbStatus === "Delivered"
            ? "Completed"
            : dbStatus === "Cancelled"
            ? "Cancelled"
            : "Pending",
      })
      .select("inquiry_id")
      .single();

    if (inqErr) throw inqErr;

    if (o.images && o.images.length > 0) {
      await supabase.from("reference_image").insert(
        o.images.map((url) => ({
          inquiry_id: inquiryRow.inquiry_id,
          image_url: url,
        }))
      );
    }

    const encodedNotes = buildOrderNotesWithMeta(
      o.notes || "",
      isPaid ? "Paid" : "Unpaid",
      false
    );

    const { error: orderErr } = await supabase.from("orders").insert({
      order_id: validOrderId,
      customer_id: customerId,
      inquiry_id: inquiryRow.inquiry_id,
      zone_id: o.zoneId ?? null,
      payment_method: o.payment === "CASH" ? "COD" : "GCash",
      order_date: o.paymentDate || new Date().toISOString().split("T")[0],
      status: dbStatus,
      street: o.street ? o.street.slice(0, 100) : null,
      size: o.size || null,
      color: o.color || null,
      addon: o.addon || null,
      notes: encodedNotes,
    });

    if (orderErr) throw orderErr;

    await syncOrderItemsAndMaterials(
      validOrderId,
      o.orderItems || [],
      o.materialsUsed || []
    );

    await fetchAllNormalizedData();
  }

  async function updateOrder(id: string, patch: Partial<Order>) {
    const currentOrder = orders.find((o) => o.id === id);
    const isCatalog = currentOrder
      ? Boolean(currentOrder.isCatalogProduct)
      : extractCatalogProductId(id) !== null;

    if (isCatalog) {
      const catalogProductId = extractCatalogProductId(id);
      if (catalogProductId === null) {
        throw new Error(`Invalid catalog product ID: ${id}`);
      }

      const prodPatch: Record<string, any> = {};
      if (patch.title !== undefined) {
        prodPatch.product_name = patch.title.slice(0, 120);
      }
      if (patch.price !== undefined) {
        prodPatch.price = Math.max(0, Number(patch.price));
      }
      if (patch.category !== undefined) {
        prodPatch.category_id = await resolveCategoryId(patch.category);
      }
      if (patch.description !== undefined) {
        prodPatch.description = patch.description;
      }
      if (patch.images !== undefined) {
        prodPatch.image_url = patch.images[0] || null;
      }
      if (patch.status !== undefined) {
        if (patch.status === "Preorder") {
          prodPatch.stock_quantity = 0;
          prodPatch.is_visible = true;
        } else if (patch.status === "Out of Stock") {
          prodPatch.stock_quantity = 0;
          prodPatch.is_visible = false;
        } else {
          prodPatch.stock_quantity = 10;
          prodPatch.is_visible = true;
        }
      }

      const { error: prodUpdateErr } = await supabase
        .from("product")
        .update(prodPatch)
        .eq("product_id", catalogProductId);

      if (prodUpdateErr) throw prodUpdateErr;
      await fetchAllNormalizedData();
      return;
    }

    const { data: existingRow, error: fetchErr } = await supabase
      .from("orders")
      .select("order_id, customer_id, inquiry_id, status, notes")
      .eq("order_id", id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existingRow) {
      throw new Error(`Order ${id} was not found in the orders table.`);
    }

    const existingMeta = parseOrderNotesMeta(existingRow.notes);
    const nextDbStatus =
      patch.status !== undefined
        ? mapUiStatusToDb(patch.status)
        : existingRow.status || "Pending";

    const nextPaymentStatus: "Unpaid" | "Paid" =
      patch.paymentStatus !== undefined
        ? patch.paymentStatus
        : patch.status === "Paid" || nextDbStatus === "Delivered"
        ? "Paid"
        : existingMeta.paymentStatus;

    let nextStockDeducted = existingMeta.stockDeducted;

    const effectiveOrder: Order | undefined = currentOrder
      ? {
          ...currentOrder,
          ...patch,
          orderItems: patch.orderItems ?? currentOrder.orderItems,
          materialsUsed: patch.materialsUsed ?? currentOrder.materialsUsed,
        }
      : undefined;

    if (effectiveOrder && patch.status !== undefined) {
      const enteringActive =
        ACTIVE_STOCK_STATUSES.has(nextDbStatus) && !existingMeta.stockDeducted;
      const enteringCancelled =
        nextDbStatus === "Cancelled" && existingMeta.stockDeducted;

      if (enteringActive) {
        const { error: rpcError } = await supabase.rpc(
          "update_order_status_with_stock",
          {
            p_order_id: id,
            p_new_status: nextDbStatus,
          }
        );

        if (rpcError) {
          if (rpcError.code === "42883" || rpcError.code === "PGRST202") {
            await adjustInventoryForOrder(effectiveOrder, "deduct");
          } else {
            throw rpcError;
          }
        }
        nextStockDeducted = true;
      } else if (enteringCancelled) {
        const { error: rpcError } = await supabase.rpc(
          "update_order_status_with_stock",
          {
            p_order_id: id,
            p_new_status: "Cancelled",
          }
        );

        if (rpcError) {
          if (rpcError.code === "42883" || rpcError.code === "PGRST202") {
            await adjustInventoryForOrder(effectiveOrder, "restore");
          } else {
            throw rpcError;
          }
        }
        nextStockDeducted = false;
      }
    }

    let resolvedCustomerId =
      existingRow.customer_id ?? currentOrder?.customerId ?? null;
    if (
      patch.customer !== undefined &&
      patch.customer.trim() &&
      patch.customer.trim() !== (currentOrder?.customer ?? "").trim()
    ) {
      resolvedCustomerId = await findOrCreateCustomer(
        patch.customer.trim(),
        undefined,
        patch.customerPhone,
        patch.customerEmail
      );
    } else if (
      resolvedCustomerId &&
      (patch.customerPhone !== undefined || patch.customerEmail !== undefined)
    ) {
      const custPatch: Record<string, any> = {};
      if (patch.customerPhone !== undefined) {
        const digits = patch.customerPhone
          .replace(/[^0-9+-]/g, "")
          .slice(0, 20);
        custPatch.phone = digits.length >= 7 ? digits : null;
      }
      if (patch.customerEmail !== undefined) {
        custPatch.email = patch.customerEmail.trim()
          ? patch.customerEmail.trim().slice(0, 150)
          : null;
      }
      if (Object.keys(custPatch).length > 0) {
        await supabase
          .from("customer")
          .update(custPatch)
          .eq("customer_id", resolvedCustomerId);
      }
    }

    const baseCleanNotes =
      patch.notes !== undefined ? patch.notes : existingMeta.cleanNotes;
    const encodedNotes = buildOrderNotesWithMeta(
      baseCleanNotes,
      nextPaymentStatus,
      nextStockDeducted
    );

    const orderPatch: Record<string, any> = {
      notes: encodedNotes,
    };

    if (patch.status !== undefined) orderPatch.status = nextDbStatus;
    if (patch.payment !== undefined)
      orderPatch.payment_method = patch.payment === "CASH" ? "COD" : "GCash";
    if (patch.paymentDate !== undefined && patch.paymentDate.trim()) {
      orderPatch.order_date = patch.paymentDate.trim();
    }
    if (patch.zoneId !== undefined) orderPatch.zone_id = patch.zoneId;
    if (patch.street !== undefined)
      orderPatch.street = patch.street.trim()
        ? patch.street.trim().slice(0, 100)
        : null;
    if (patch.size !== undefined) orderPatch.size = patch.size.trim() || null;
    if (patch.color !== undefined) orderPatch.color = patch.color.trim() || null;
    if (patch.addon !== undefined) orderPatch.addon = patch.addon.trim() || null;
    if (resolvedCustomerId) orderPatch.customer_id = resolvedCustomerId;
    if (patch.id !== undefined && patch.id.trim() && patch.id.trim() !== id) {
      orderPatch.order_id = patch.id.trim().slice(0, 30);
    }

    let targetInquiryId =
      existingRow.inquiry_id ?? currentOrder?.inquiryId ?? null;

    if (
      !targetInquiryId &&
      (patch.price !== undefined ||
        patch.title !== undefined ||
        patch.description !== undefined)
    ) {
      const { data: createdInq, error: createInqErr } = await supabase
        .from("customization_inquiry")
        .insert({
          customer_id: resolvedCustomerId,
          submission_method: "Form",
          arrangement: (
            patch.title ??
            currentOrder?.title ??
            "Custom Order"
          ).slice(0, 100),
          additional_instructions:
            patch.description ?? currentOrder?.description ?? null,
          estimated_price: Number(patch.price ?? currentOrder?.price ?? 0),
          final_price: Number(patch.price ?? currentOrder?.price ?? 0),
          status:
            nextDbStatus === "Delivered"
              ? "Completed"
              : nextDbStatus === "Cancelled"
              ? "Cancelled"
              : "Processing",
        })
        .select("inquiry_id")
        .single();

      if (createInqErr) throw createInqErr;
      targetInquiryId = createdInq.inquiry_id;
      orderPatch.inquiry_id = targetInquiryId;
    }

    const { error } = await supabase
      .from("orders")
      .update(orderPatch)
      .eq("order_id", id);

    if (error) throw error;

    const finalOrderId = orderPatch.order_id || id;
    if (patch.orderItems !== undefined || patch.materialsUsed !== undefined) {
      await syncOrderItemsAndMaterials(
        finalOrderId,
        patch.orderItems ?? currentOrder?.orderItems ?? [],
        patch.materialsUsed ?? currentOrder?.materialsUsed ?? []
      );
    }

    if (targetInquiryId) {
      const inqPatch: Record<string, any> = {};
      if (patch.title !== undefined)
        inqPatch.arrangement = patch.title.slice(0, 100);
      if (patch.price !== undefined) {
        inqPatch.estimated_price = Number(patch.price);
        inqPatch.final_price = Number(patch.price);
      }
      if (patch.description !== undefined)
        inqPatch.additional_instructions = patch.description;
      if (patch.status !== undefined) {
        inqPatch.status =
          nextDbStatus === "Delivered"
            ? "Completed"
            : nextDbStatus === "Cancelled"
            ? "Cancelled"
            : "Processing";
      }
      if (Object.keys(inqPatch).length > 0) {
        const { error: inqError } = await supabase
          .from("customization_inquiry")
          .update(inqPatch)
          .eq("inquiry_id", targetInquiryId);
        if (inqError) throw inqError;
      }
    }

    await fetchAllNormalizedData();
  }

  async function cancelOrder(id: string) {
    await updateOrder(id, { status: "Cancelled" });
  }

  async function deleteOrder(id: string) {
    const currentOrder = orders.find((o) => o.id === id);
    const isCatalog = currentOrder
      ? Boolean(currentOrder.isCatalogProduct)
      : extractCatalogProductId(id) !== null;

    if (isCatalog) {
      const catalogProductId = extractCatalogProductId(id);
      if (catalogProductId !== null) {
        const { error } = await supabase
          .from("product")
          .delete()
          .eq("product_id", catalogProductId);
        if (error) throw error;
        await fetchAllNormalizedData();
        return;
      }
    }

    const { data: row } = await supabase
      .from("orders")
      .select("inquiry_id")
      .eq("order_id", id)
      .maybeSingle();

    await supabase.from("order_item_material").delete().eq("order_id", id);
    await supabase.from("order_item").delete().eq("order_id", id);
    await supabase.from("orders").delete().eq("order_id", id);

    if (row?.inquiry_id) {
      await supabase
        .from("inquiry_material")
        .delete()
        .eq("inquiry_id", row.inquiry_id);
      await supabase
        .from("reference_image")
        .delete()
        .eq("inquiry_id", row.inquiry_id);
      await supabase
        .from("ai_design")
        .delete()
        .eq("inquiry_id", row.inquiry_id);
      await supabase
        .from("customization_inquiry")
        .delete()
        .eq("inquiry_id", row.inquiry_id);
    }
    await fetchAllNormalizedData();
  }

  // --- INVENTORY (`material` + `material_type`) ---
  async function resolveMaterialTypeId(typeName: string): Promise<number> {
    const clean = (typeName || "Fuzzy Wire").trim().slice(0, 50);
    const { data: existing } = await supabase
      .from("material_type")
      .select("material_type_id")
      .ilike("type_name", clean)
      .limit(1)
      .maybeSingle();

    if (existing) return existing.material_type_id;

    const { data: created, error } = await supabase
      .from("material_type")
      .insert({ type_name: clean })
      .select("material_type_id")
      .single();

    if (error) return 1;
    return created.material_type_id;
  }

  async function addInventoryItem(item: InventoryItem) {
    const typeId = await resolveMaterialTypeId(item.category);
    await supabase.from("material").insert({
      item_name: item.name.slice(0, 100),
      material_type_id: typeId,
      admin_id: 1,
      stock: Math.max(0, Number(item.stock || 0)),
      unit: (item.unit || "pcs").slice(0, 20),
      unit_price: Math.max(0, Number(item.unitPrice || 0)),
      description: item.supplier || null,
      image_url: item.supplierLink || null,
      is_available: true,
    });
    await fetchAllNormalizedData();
  }

  async function updateInventoryItem(id: string, patch: Partial<InventoryItem>) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return;

    const dbPatch: Record<string, any> = {};
    if (patch.name !== undefined) dbPatch.item_name = patch.name.slice(0, 100);
    if (patch.category !== undefined)
      dbPatch.material_type_id = await resolveMaterialTypeId(patch.category);
    if (patch.stock !== undefined) {
      dbPatch.stock = Math.max(0, Number(patch.stock));
      dbPatch.is_available = dbPatch.stock > 0;
    }
    if (patch.unit !== undefined) dbPatch.unit = patch.unit.slice(0, 20);
    if (patch.unitPrice !== undefined)
      dbPatch.unit_price = Math.max(0, Number(patch.unitPrice));
    if (patch.supplier !== undefined) dbPatch.description = patch.supplier;
    if (patch.supplierLink !== undefined) dbPatch.image_url = patch.supplierLink;

    await supabase.from("material").update(dbPatch).eq("material_id", numId);
    await fetchAllNormalizedData();
  }

  async function deleteInventoryItem(id: string) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return;
    await supabase.from("material").delete().eq("material_id", numId);
    await fetchAllNormalizedData();
  }

  // --- GALLERY (`gallery_image`) ---
  async function addGalleryImage(img: GalleryImage) {
    const { error } = await supabase.from("gallery_image").insert({
      admin_id: 1,
      image_url: img.src,
      caption: img.productId ? `Product #${img.productId}` : "Fazzyu Showcase",
      display_order: galleryImages.length + 1,
    });
    if (!error) {
      await fetchAllNormalizedData();
    } else {
      console.error("Failed to add gallery image:", error);
    }
  }

  async function deleteGalleryImage(id: string) {
    const numId = Number(id);
    if (Number.isFinite(numId)) {
      await supabase
        .from("gallery_image")
        .delete()
        .eq("gallery_image_id", numId);
    } else {
      await supabase.from("gallery_image").delete().eq("image_url", id);
    }
    await fetchAllNormalizedData();
  }

  // --- CUSTOMIZED MATERIALS (`material` with type `flower` / `wrapper`) ---
  async function addCustomizedMaterial(item: CustomizedMaterial) {
    const typeId = await resolveMaterialTypeId(item.category);
    const { error } = await supabase.from("material").insert({
      item_name: item.name.slice(0, 100),
      material_type_id: typeId,
      admin_id: 1,
      stock: 50,
      unit: "pcs",
      unit_price: Math.max(0, Number(item.price || 0)),
      image_url: item.image || null,
      is_available: true,
    });
    if (!error) {
      await fetchAllNormalizedData();
    } else {
      console.error("Failed to add custom material:", error);
    }
  }

  async function updateCustomizedMaterial(
    id: string,
    patch: Partial<CustomizedMaterial>
  ) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return;

    const dbPatch: Record<string, any> = {};
    if (patch.name !== undefined) dbPatch.item_name = patch.name.slice(0, 100);
    if (patch.category !== undefined)
      dbPatch.material_type_id = await resolveMaterialTypeId(patch.category);
    if (patch.price !== undefined)
      dbPatch.unit_price = Math.max(0, Number(patch.price));
    if (patch.image !== undefined) dbPatch.image_url = patch.image;

    await supabase.from("material").update(dbPatch).eq("material_id", numId);
    await fetchAllNormalizedData();
  }

  async function deleteCustomizedMaterial(id: string) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return;
    await supabase.from("material").delete().eq("material_id", numId);
    await fetchAllNormalizedData();
  }

  // --- PHOTOBOOTH QR & SESSION TRACKING ---
  async function findPhotoboothRowId(normalizedCode: string): Promise<number | null> {
    const { data: exactRows, error: exactErr } = await supabase
      .from("photobooth_qr_code")
      .select("qr_code_id")
      .eq("share_code", normalizedCode)
      .order("qr_code_id", { ascending: false })
      .limit(1);

    if (exactErr) {
      console.warn(
        "Photobooth existing-row lookup failed:",
        formatSupabaseError(exactErr)
      );
      return null;
    }

    if (exactRows && exactRows.length > 0) {
      return Number(exactRows[0].qr_code_id);
    }

    if (isShortPhotoboothCode(normalizedCode)) {
      const { data: ciRows, error: ciErr } = await supabase
        .from("photobooth_qr_code")
        .select("qr_code_id")
        .ilike("share_code", normalizedCode)
        .order("qr_code_id", { ascending: false })
        .limit(1);

      if (!ciErr && ciRows && ciRows.length > 0) {
        return Number(ciRows[0].qr_code_id);
      }
    }

    return null;
  }

  async function savePhotoboothQrCode(params: PhotoboothQrRecord): Promise<void> {
    const normalizedCode = normalizePhotoboothShareCode(params.shareCode || "");
    if (!normalizedCode) {
      throw new Error("Share code is required to save a Photobooth QR code.");
    }

    const cleanCustomerId =
      params.customerId !== null &&
      params.customerId !== undefined &&
      Number.isFinite(Number(params.customerId)) &&
      Number(params.customerId) > 0
        ? Number(params.customerId)
        : null;

    const cleanOrderId = params.orderId?.trim() ? params.orderId.trim() : null;

    const rowPayload = {
      share_code: normalizedCode,
      preset_id: (params.presetId || "fazzyu-signature").trim(),
      banner_title: (params.bannerTitle || "Happy Special Day!").trim().slice(0, 80),
      banner_subtitle: params.bannerSubtitle?.trim()
        ? params.bannerSubtitle
        : null,
      auto_stickers: Boolean(params.autoStickers),
      customer_id: cleanCustomerId,
      order_id: cleanOrderId,
    };

    // Avoid .upsert(..., { onConflict: "share_code" }) so tables without a UNIQUE
    // constraint on share_code (or INSERT-only RLS policies) don't fail with 42P10/42501.
    const existingId = await findPhotoboothRowId(normalizedCode);

    if (existingId !== null) {
      const { error: updateErr } = await supabase
        .from("photobooth_qr_code")
        .update(rowPayload)
        .eq("qr_code_id", existingId)
        .select("qr_code_id")
        .single();

      if (updateErr) {
        const msg = `Failed to update Photobooth QR code "${normalizedCode}": ${formatSupabaseError(
          updateErr
        )}`;
        console.error(msg);
        throw new Error(msg);
      }
      return;
    }

    const { error: insertErr } = await supabase
      .from("photobooth_qr_code")
      .insert(rowPayload)
      .select("qr_code_id")
      .single();

    if (insertErr) {
      // Handle race condition if another save inserted the same unique share_code first
      if (insertErr.code === "23505") {
        const { error: retryUpdateErr } = await supabase
          .from("photobooth_qr_code")
          .update(rowPayload)
          .eq("share_code", normalizedCode)
          .select("qr_code_id")
          .single();

        if (!retryUpdateErr) return;

        const retryMsg = `Failed to update duplicate Photobooth QR code "${normalizedCode}": ${formatSupabaseError(
          retryUpdateErr
        )}`;
        console.error(retryMsg);
        throw new Error(retryMsg);
      }

      const msg = `Failed to save Photobooth QR code "${normalizedCode}": ${formatSupabaseError(
        insertErr
      )}`;
      console.error(msg, {
        bannerSubtitleLength: rowPayload.banner_subtitle?.length ?? 0,
      });
      throw new Error(msg);
    }
  }

  async function getPhotoboothQrCodeByShareCode(
    shareCode: string
  ): Promise<PhotoboothQrRecord | null> {
    const normalized = normalizePhotoboothShareCode(shareCode);
    if (!normalized) return null;

    const selectCols =
      "qr_code_id, share_code, preset_id, banner_title, banner_subtitle, auto_stickers, customer_id, order_id, scan_count";

    const { data: exactRows, error: exactErr } = await supabase
      .from("photobooth_qr_code")
      .select(selectCols)
      .eq("share_code", normalized)
      .order("qr_code_id", { ascending: false })
      .limit(1);

    if (exactErr) {
      console.error(
        "Failed to fetch Photobooth QR code:",
        formatSupabaseError(exactErr)
      );
      throw exactErr;
    }

    if (exactRows && exactRows.length > 0) {
      return mapPhotoboothQrRow(exactRows[0]);
    }

    if (isShortPhotoboothCode(normalized)) {
      const { data: ciRows, error: ciErr } = await supabase
        .from("photobooth_qr_code")
        .select(selectCols)
        .ilike("share_code", normalized)
        .order("qr_code_id", { ascending: false })
        .limit(1);

      if (ciErr) {
        console.error(
          "Failed to fetch Photobooth QR code (case-insensitive):",
          formatSupabaseError(ciErr)
        );
        throw ciErr;
      }

      if (ciRows && ciRows.length > 0) {
        return mapPhotoboothQrRow(ciRows[0]);
      }
    }

    return null;
  }

  async function getPhotoboothQrCodes(): Promise<PhotoboothQrRecord[]> {
    const { data, error } = await supabase
      .from("photobooth_qr_code")
      .select(
        "qr_code_id, share_code, preset_id, banner_title, banner_subtitle, auto_stickers, customer_id, order_id, scan_count"
      )
      .order("qr_code_id", { ascending: false });

    if (error) {
      console.error(
        "Failed to list Photobooth QR codes:",
        formatSupabaseError(error)
      );
      throw error;
    }
    return (data || []).map(mapPhotoboothQrRow);
  }

  async function logPhotoboothActivity(shareCode?: string) {
    let qrCodeId: number | null = null;

    try {
      if (shareCode) {
        const normalized = normalizePhotoboothShareCode(shareCode);
        const { data: qrRows } = await supabase
          .from("photobooth_qr_code")
          .select("qr_code_id, scan_count")
          .eq("share_code", normalized)
          .order("qr_code_id", { ascending: false })
          .limit(1);

        let qrRow = qrRows && qrRows.length > 0 ? qrRows[0] : null;

        if (!qrRow && isShortPhotoboothCode(normalized)) {
          const { data: ciRows } = await supabase
            .from("photobooth_qr_code")
            .select("qr_code_id, scan_count")
            .ilike("share_code", normalized)
            .order("qr_code_id", { ascending: false })
            .limit(1);
          qrRow = ciRows && ciRows.length > 0 ? ciRows[0] : null;
        }

        if (qrRow) {
          qrCodeId = Number(qrRow.qr_code_id);
          const { error: scanErr } = await supabase
            .from("photobooth_qr_code")
            .update({ scan_count: Number(qrRow.scan_count || 0) + 1 })
            .eq("qr_code_id", qrCodeId);
          if (scanErr) {
            console.warn(
              "Photobooth scan_count update skipped:",
              formatSupabaseError(scanErr)
            );
          }
        }
      }

      const { error: sessionErr } = await supabase
        .from("photobooth_session")
        .insert({
          customer_id: null,
          qr_code_id: qrCodeId,
        });
      if (sessionErr) {
        console.warn(
          "Photobooth session log skipped:",
          formatSupabaseError(sessionErr)
        );
      }
    } catch (err) {
      console.warn("Photobooth activity log skipped:", err);
    }
  }

  // --- SHARED AI CHAT SESSION & CONVERSATION HISTORY (SCOPED PER USER) ---
  async function resolveCurrentCustomerId(): Promise<number | null> {
    const email = authUserEmailRef.current?.trim();
    if (!email) return null;

    const { data } = await supabase
      .from("customer")
      .select("customer_id")
      .eq("email", email)
      .maybeSingle();

    return data?.customer_id ?? null;
  }

  async function createChatSession(): Promise<number | null> {
    const currentUserId = authUserIdRef.current;
    const linkedCustomerId = await resolveCurrentCustomerId();

    const { data, error } = await supabase
      .from("chat_session")
      .insert({ customer_id: linkedCustomerId })
      .select("session_id")
      .single();

    if (error) {
      console.error("Failed to create chat session:", error);
      return null;
    }

    loadedChatSessionRef.current = data.session_id;
    try {
      localStorage.setItem(
        getChatSessionStorageKey(currentUserId),
        String(data.session_id)
      );
    } catch {
      // ignore storage errors
    }
    setActiveChatSessionId(data.session_id);
    return data.session_id;
  }

  async function ensureChatSession(): Promise<number | null> {
    if (activeChatSessionId) return activeChatSessionId;
    return await createChatSession();
  }

  function appendLocalChatMessage(msg: SharedChatMessage) {
    setSharedChatHistory((prev) => [...prev, msg]);
  }

  async function logChatMessage(
    sessionId: number | null,
    sender: "Customer" | "AI",
    messageText: string
  ) {
    const resolvedId = sessionId ?? (await ensureChatSession());
    if (!resolvedId || !messageText.trim()) return;

    await supabase.from("chat_message").insert({
      session_id: resolvedId,
      sender,
      message_text: messageText,
    });
  }

  async function resetChatSession() {
    const currentUserId = authUserIdRef.current;
    try {
      localStorage.removeItem(getChatSessionStorageKey(currentUserId));
      localStorage.removeItem(LEGACY_CHAT_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
    loadedChatSessionRef.current = null;
    setActiveChatSessionId(null);
    setSharedChatHistory([]);
  }

  return (
    <AppDataContext.Provider
      value={{
        products,
        nextCatalogProductId,
        getPrimaryImageIndex,
        setPrimaryImage,
        deliveryZones,
        orders,
        addOrder,
        submitNormalizedCustomOrder,
        updateOrder,
        cancelOrder,
        deleteOrder,
        inventory,
        addInventoryItem,
        updateInventoryItem,
        deleteInventoryItem,
        galleryImages,
        addGalleryImage,
        deleteGalleryImage,
        customizedMaterials,
        addCustomizedMaterial,
        updateCustomizedMaterial,
        deleteCustomizedMaterial,
        savePhotoboothQrCode,
        getPhotoboothQrCodeByShareCode,
        getPhotoboothQrCodes,
        logPhotoboothActivity,
        activeChatSessionId,
        sharedChatHistory,
        createChatSession,
        ensureChatSession,
        appendLocalChatMessage,
        logChatMessage,
        resetChatSession,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used within AppDataProvider");
  return ctx;
}