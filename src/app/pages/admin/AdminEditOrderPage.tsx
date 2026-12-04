import { useState, useRef, useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Plus,
  Minus,
  Upload,
  X,
  Calendar,
  Loader2,
  Ban,
  Trash2,
  Truck,
  ShoppingBag,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import {
  useAppData,
  supabase,
  type Order,
  type OrderLifecycleStatus,
  type OrderProductItem,
  type OrderMaterialItem,
} from "@/app/context/AppDataContext";
import { AdminDropdown } from "@/app/components/admin/AdminDropdown";

const CATEGORIES = ["Bouquets", "Dolls", "Themed", "Crafts"];
const PRODUCT_STATUS_OPTIONS = ["Available", "Preorder"] as const;
const ORDER_STATUS_OPTIONS: OrderLifecycleStatus[] = [
  "Pending",
  "Processing",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
];
const PAYMENT_OPTIONS = ["GCASH", "CASH"] as const;
const PAYMENT_STATUS_OPTIONS = ["Unpaid", "Paid"] as const;

const inputCls =
  "w-full h-[48px] px-4 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 placeholder:text-white/30";
const labelCls =
  "block font-['Roboto',sans-serif] font-medium text-[18px] text-white/75 mb-2";

function normalizeCustomerStatus(status?: Order["status"]): OrderLifecycleStatus {
  switch (status) {
    case "Processing":
      return "Processing";
    case "Out for Delivery":
      return "Out for Delivery";
    case "Delivered":
    case "Paid":
      return "Delivered";
    case "Cancelled":
    case "Out of Stock":
      return "Cancelled";
    default:
      return "Pending";
  }
}

function generateCustOrderId(): string {
  return `#YC-CUST-${Math.floor(1000 + Math.random() * 9000)}`;
}

function collectUsedCatalogNumbers(
  existingOrders: Order[],
  existingProducts: Array<Record<string, any>>
): { usedNumbers: Set<number>; maxNum: number } {
  const usedNumbers = new Set<number>();
  let maxNum = 0;

  const scanList = (list: Array<Record<string, any>>) => {
    for (const item of list) {
      if (item?.isCatalogProduct === false) continue;
      const candidates = [item?.id, item?.orderId, item?.order_code, item?.code];
      for (const rawVal of candidates) {
        if (rawVal === null || rawVal === undefined) continue;
        const str = String(rawVal).trim().toUpperCase();
        if (!str || str.startsWith("#YC-CUST-")) continue;

        const ycMatch = str.match(/^#?YC-(\d+)$/);
        if (ycMatch) {
          const num = Number(ycMatch[1]);
          usedNumbers.add(num);
          maxNum = Math.max(maxNum, num);
          continue;
        }

        const plainNumMatch = str.match(/^#?(\d+)$/);
        if (plainNumMatch) {
          const num = Number(plainNumMatch[1]);
          usedNumbers.add(num);
          maxNum = Math.max(maxNum, num);
        }
      }
    }
  };

  scanList(existingOrders as Array<Record<string, any>>);
  scanList(existingProducts);

  return { usedNumbers, maxNum };
}

function getNextCatalogProductId(
  existingOrders: Order[],
  existingProducts: Array<Record<string, any>>
): string {
  const { usedNumbers, maxNum } = collectUsedCatalogNumbers(
    existingOrders,
    existingProducts
  );

  let candidate = maxNum + 1;
  while (usedNumbers.has(candidate)) {
    candidate += 1;
  }

  return `#YC-${candidate}`;
}

export default function AdminEditOrderPage() {
  const { id: rawId } = useParams<{ id: string }>();
  const {
    products,
    nextCatalogProductId,
    inventory,
    orders,
    deliveryZones,
    updateOrder,
    cancelOrder,
    deleteOrder,
    addOrder,
  } = useAppData();
  const navigate = useNavigate();

  const decodedId = rawId ? decodeURIComponent(rawId) : undefined;
  const isNew = !decodedId || decodedId === "new";
  const existing = isNew ? undefined : orders.find((o) => o.id === decodedId);

  // Any row loaded from the Supabase `orders` table has `isCatalogProduct === false`
  const isExistingCustOrder = Boolean(
    existing && existing.isCatalogProduct !== true
  );

  // Item / Arrangement Details
  const [title, setTitle] = useState(existing?.title ?? "");
  const [price, setPrice] = useState(existing ? String(existing.price) : "");
  const [category, setCategory] = useState(existing?.category ?? "Bouquets");
  const [productStatus, setProductStatus] = useState<"Available" | "Preorder">(
    existing?.status === "Preorder" ? "Preorder" : "Available"
  );
  const [orderStatus, setOrderStatus] = useState<OrderLifecycleStatus>(
    normalizeCustomerStatus(existing?.status)
  );
  const [paymentStatus, setPaymentStatus] = useState<"Unpaid" | "Paid">(
    existing?.paymentStatus ?? (existing?.status === "Paid" ? "Paid" : "Unpaid")
  );
  const [description, setDescription] = useState(existing?.description ?? "");
  const [definition, setDefinition] = useState(existing?.definition ?? "");
  const [size, setSize] = useState(existing?.size ?? "");
  const [color, setColor] = useState(existing?.color ?? "");
  const [addon, setAddon] = useState(existing?.addon ?? "");

  // Customer & Delivery Details
  const [orderId, setOrderId] = useState(
    existing?.id ?? (isNew ? nextCatalogProductId : decodedId || "#YC-1")
  );
  const [hasManualIdEdit, setHasManualIdEdit] = useState(false);
  const [customer, setCustomer] = useState(existing?.customer ?? "");
  const [customerPhone, setCustomerPhone] = useState(existing?.customerPhone ?? "");
  const [customerEmail, setCustomerEmail] = useState(existing?.customerEmail ?? "");
  const [zoneId, setZoneId] = useState<number | null>(existing?.zoneId ?? null);
  const [street, setStreet] = useState(existing?.street ?? "");
  const [payment, setPayment] = useState<"GCASH" | "CASH">(
    existing?.payment ?? "GCASH"
  );
  const [paymentDate, setPaymentDate] = useState(
    existing?.paymentDate ?? new Date().toISOString().split("T")[0]
  );
  const [notes, setNotes] = useState(existing?.notes ?? "");

  // `order_item` & `order_item_material` state
  const [selectedOrderItems, setSelectedOrderItems] = useState<OrderProductItem[]>(
    existing?.orderItems ?? []
  );
  const [selectedMaterials, setSelectedMaterials] = useState<OrderMaterialItem[]>(
    existing?.materialsUsed ?? []
  );
  const [pickerProductId, setPickerProductId] = useState<string>("");
  const [pickerProductQty, setPickerProductQty] = useState<number>(1);
  const [pickerMaterialId, setPickerMaterialId] = useState<string>("");
  const [pickerMaterialQty, setPickerMaterialQty] = useState<number>(1);

  // Images
  const [images, setImages] = useState<string[]>(existing?.images ?? []);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [showImageForm, setShowImageForm] = useState(false);
  const [imgUrl, setImgUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isNew || existing || hasManualIdEdit) return;
    if (nextCatalogProductId) {
      setOrderId(nextCatalogProductId);
    }
  }, [isNew, existing, hasManualIdEdit, nextCatalogProductId]);

  useEffect(() => {
    if (!pickerProductId && products.length > 0) {
      setPickerProductId(String(products[0].id));
    }
  }, [products, pickerProductId]);

  useEffect(() => {
    if (!pickerMaterialId && inventory.length > 0) {
      setPickerMaterialId(String(inventory[0].id));
    }
  }, [inventory, pickerMaterialId]);

  useEffect(() => {
    if (!existing) return;
    setTitle(existing.title ?? "");
    setPrice(String(existing.price ?? 0));
    setCategory(existing.category ?? "Bouquets");
    setProductStatus(existing.status === "Preorder" ? "Preorder" : "Available");
    setOrderStatus(normalizeCustomerStatus(existing.status));
    setPaymentStatus(
      existing.paymentStatus ?? (existing.status === "Paid" ? "Paid" : "Unpaid")
    );
    setDescription(existing.description ?? "");
    setDefinition(existing.definition ?? "");
    setSize(existing.size ?? "");
    setColor(existing.color ?? "");
    setAddon(existing.addon ?? "");
    setOrderId(existing.id);
    setHasManualIdEdit(false);
    setCustomer(existing.customer ?? "");
    setCustomerPhone(existing.customerPhone ?? "");
    setCustomerEmail(existing.customerEmail ?? "");
    setZoneId(existing.zoneId ?? null);
    setStreet(existing.street ?? "");
    setPayment(existing.payment ?? "GCASH");
    setPaymentDate(
      existing.paymentDate ?? new Date().toISOString().split("T")[0]
    );
    setNotes(existing.notes ?? "");
    setSelectedOrderItems(existing.orderItems ?? []);
    setSelectedMaterials(existing.materialsUsed ?? []);
    setImages(existing.images ?? []);
  }, [existing]);

  // When creating a new customer order from a catalog item (#YC-5),
  // swap the Order / Item ID to a #YC-CUST-... ID.
  function handleCustomerNameChange(value: string) {
    setCustomer(value);
    if (
      !isExistingCustOrder &&
      value.trim() &&
      !orderId.trim().toUpperCase().startsWith("#YC-CUST-")
    ) {
      setHasManualIdEdit(true);
      setOrderId(generateCustOrderId());
    }
  }

  const selectedZone = deliveryZones.find((z) => z.id === zoneId) ?? null;
  const zoneDropdownOptions = [
    "Unassigned / Other Area",
    ...deliveryZones.map(
      (z) =>
        `${z.zoneName}${z.city ? ` (${z.city})` : ""}${
          z.isFreeDelivery ? " - Free Delivery" : ""
        }`
    ),
  ];
  const selectedZoneLabel = selectedZone
    ? `${selectedZone.zoneName}${selectedZone.city ? ` (${selectedZone.city})` : ""}${
        selectedZone.isFreeDelivery ? " - Free Delivery" : ""
      }`
    : "Unassigned / Other Area";

  function handleZoneChange(label: string) {
    if (label === "Unassigned / Other Area") {
      setZoneId(null);
      return;
    }
    const matched = deliveryZones.find(
      (z) =>
        `${z.zoneName}${z.city ? ` (${z.city})` : ""}${
          z.isFreeDelivery ? " - Free Delivery" : ""
        }` === label
    );
    setZoneId(matched ? matched.id : null);
  }

  function handleExit() {
    navigate(isExistingCustOrder ? "/admin/order-list" : "/admin/orders");
  }

  // Handlers for `order_item`
  function handleAddOrderItem() {
    const prod = products.find((p) => String(p.id) === pickerProductId);
    if (!prod) return;
    const qty = Math.max(1, Number(pickerProductQty) || 1);

    setSelectedOrderItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      const next =
        idx >= 0
          ? prev.map((item, i) =>
              i === idx ? { ...item, quantity: item.quantity + qty } : item
            )
          : [
              ...prev,
              {
                productId: prod.id,
                name: prod.name,
                quantity: qty,
                unitPrice: prod.price,
              },
            ];

      const computedTotal = next.reduce(
        (sum, it) => sum + it.quantity * it.unitPrice,
        0
      );
      if (computedTotal > 0) setPrice(String(computedTotal));
      if (!title.trim()) setTitle(prod.name);
      return next;
    });
    setPickerProductQty(1);
  }

  function handleUpdateOrderItemQty(productId: number, delta: number) {
    setSelectedOrderItems((prev) => {
      const next = prev
        .map((it) =>
          it.productId === productId
            ? { ...it, quantity: it.quantity + delta }
            : it
        )
        .filter((it) => it.quantity > 0);
      const computedTotal = next.reduce(
        (sum, it) => sum + it.quantity * it.unitPrice,
        0
      );
      if (next.length > 0) setPrice(String(computedTotal));
      return next;
    });
  }

  // Handlers for `order_item_material`
  function handleAddMaterialItem() {
    const mat = inventory.find((m) => String(m.id) === pickerMaterialId);
    if (!mat) return;
    const qty = Math.max(1, Number(pickerMaterialQty) || 1);
    const matId = Number(mat.id);

    setSelectedMaterials((prev) => {
      const idx = prev.findIndex((m) => m.materialId === matId);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + qty } : item
        );
      }
      return [
        ...prev,
        {
          materialId: matId,
          name: mat.name,
          quantity: qty,
          unit: mat.unit || "pcs",
          unitPrice: mat.unitPrice || 0,
        },
      ];
    });
    setPickerMaterialQty(1);
  }

  function handleUpdateMaterialQty(materialId: number, delta: number) {
    setSelectedMaterials((prev) =>
      prev
        .map((m) =>
          m.materialId === materialId ? { ...m, quantity: m.quantity + delta } : m
        )
        .filter((m) => m.quantity > 0)
    );
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    files.forEach((file) => {
      const previewUrl = URL.createObjectURL(file);
      setImages((prev) => [...prev, previewUrl]);
      setPendingFiles((prev) => [...prev, file]);
    });

    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleAddImageUrl() {
    if (!imgUrl.trim()) return;
    setImages((prev) => [...prev, imgUrl.trim()]);
    setImgUrl("");
    setShowImageForm(false);
  }

  function handleRemoveImage(idx: number) {
    const target = images[idx];
    if (target?.startsWith("blob:")) {
      URL.revokeObjectURL(target);
      const blobIndex = images
        .slice(0, idx)
        .filter((u) => u.startsWith("blob:")).length;
      setPendingFiles((prev) => prev.filter((_, i) => i !== blobIndex));
    }
    setImages((prev) => prev.filter((_, i) => i !== idx));
  }

  async function uploadImagesToStorage(): Promise<string[]> {
    const keptUrls = images.filter((u) => !u.startsWith("blob:"));
    const uploadedUrls: string[] = [];

    for (const file of pendingFiles) {
      const fileExt = file.name.split(".").pop() || "png";
      const fileName = `order-${Date.now()}-${Math.random()
        .toString(36)
        .substring(2, 8)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(fileName, file, { upsert: true });

      if (uploadError) {
        console.warn("Supabase Storage upload fallback:", uploadError.message);
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        uploadedUrls.push(dataUrl);
      } else {
        const {
          data: { publicUrl },
        } = supabase.storage.from("product-images").getPublicUrl(fileName);
        uploadedUrls.push(publicUrl);
      }
    }

    return [...keptUrls, ...uploadedUrls];
  }

  // Save Catalog Product (#YC-XXXX with Available or Preorder)
  async function handleSaveProduct() {
    if (!title.trim()) {
      toast.error("Product title is required.");
      return;
    }

    setIsSaving(true);
    try {
      const finalImages = await uploadImagesToStorage();
      const rawIdTrimmed = orderId.trim();
      const fallbackCatalogId =
        nextCatalogProductId || getNextCatalogProductId(orders, products);

      let cleanProductId = rawIdTrimmed.toUpperCase().startsWith("#YC-CUST-")
        ? fallbackCatalogId
        : rawIdTrimmed
        ? rawIdTrimmed.startsWith("#")
          ? rawIdTrimmed
          : `#YC-${rawIdTrimmed.replace(/^YC-/i, "")}`
        : fallbackCatalogId;

      if (!existing || isExistingCustOrder) {
        const { usedNumbers } = collectUsedCatalogNumbers(orders, products);
        const parsedNumMatch = cleanProductId
          .toUpperCase()
          .match(/^#?YC-(\d+)$/);
        if (parsedNumMatch && usedNumbers.has(Number(parsedNumMatch[1]))) {
          cleanProductId = fallbackCatalogId;
        }
      }

      const payload: Order = {
        id: cleanProductId,
        isCatalogProduct: true,
        title: title.trim(),
        price: Number(price) || 0,
        category,
        status: productStatus,
        description: description.trim(),
        definition: definition.trim(),
        size: size.trim(),
        color: color.trim(),
        addon: addon.trim(),
        customer: "",
        payment: "GCASH",
        paymentDate: new Date().toISOString().split("T")[0],
        notes: notes.trim(),
        images: finalImages,
      };

      if (existing && !isExistingCustOrder) {
        await updateOrder(existing.id, payload);
        toast.success(`Product "${payload.title}" updated (${productStatus})!`);
      } else {
        await addOrder(payload);
        toast.success(`Product "${payload.title}" added (${productStatus})!`);
      }

      navigate("/admin/orders");
    } catch (err: any) {
      console.error("Save product error:", err);
      toast.error(
        err?.message ? `Database error: ${err.message}` : "Failed to save product."
      );
    } finally {
      setIsSaving(false);
    }
  }

  // Save Customer Order + `order_item` + `order_item_material`
  async function handleSaveOrder() {
    if (!title.trim()) {
      toast.error("Arrangement / order title is required.");
      return;
    }
    if (!customer.trim()) {
      toast.error("Customer name is required to place an order.");
      return;
    }

    setIsSaving(true);
    try {
      const finalImages = await uploadImagesToStorage();
      const rawIdTrimmed = orderId.trim();

      // Keep the existing order_id (e.g. #YC-7912 or #YC-CUST-8196) unless manually changed
      const cleanCustOrderId =
        isExistingCustOrder && existing
          ? hasManualIdEdit && rawIdTrimmed
            ? rawIdTrimmed
            : existing.id
          : rawIdTrimmed.toUpperCase().startsWith("#YC-CUST-")
          ? rawIdTrimmed
          : generateCustOrderId();

      setOrderId(cleanCustOrderId);

      // If opened from a catalog product (e.g. #YC-5) and no extra items were picked,
      // automatically attach that product as the order_item.
      const catalogProdId =
        existing && !isExistingCustOrder
          ? Number(String(existing.id).replace(/^#YC-/i, ""))
          : null;

      const effectiveOrderItems: OrderProductItem[] =
        selectedOrderItems.length > 0
          ? selectedOrderItems
          : catalogProdId && Number.isFinite(catalogProdId)
          ? [
              {
                productId: catalogProdId,
                name: title.trim() || existing!.title,
                quantity: 1,
                unitPrice: Number(price) || existing!.price || 0,
              },
            ]
          : [];

      const customerOrderPayload: Order = {
        id: cleanCustOrderId,
        isCatalogProduct: false,
        title: title.trim(),
        price: Number(price) || 0,
        category,
        status: isExistingCustOrder ? orderStatus : "Pending",
        paymentStatus,
        description: description.trim(),
        definition: definition.trim(),
        size: size.trim(),
        color: color.trim(),
        addon: addon.trim(),
        customer: customer.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        zoneId,
        street: street.trim(),
        orderItems: effectiveOrderItems,
        materialsUsed: selectedMaterials,
        payment,
        paymentDate:
          paymentDate.trim() || new Date().toISOString().split("T")[0],
        notes: notes.trim(),
        images: finalImages,
      };

      if (isExistingCustOrder && existing) {
        await updateOrder(existing.id, customerOrderPayload);
        toast.success(
          `Order ${cleanCustOrderId} updated (${orderStatus} • ${paymentStatus})!`
        );
      } else {
        await addOrder(customerOrderPayload);
        toast.success(
          `Order ${cleanCustOrderId} saved with ${effectiveOrderItems.length} item(s) and ${selectedMaterials.length} material(s)!`
        );
      }

      navigate("/admin/order-list");
    } catch (err: any) {
      console.error("Save order error:", err);
      toast.error(
        err?.message ? `Database error: ${err.message}` : "Failed to save order."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteOrCancel() {
    if (!existing) {
      handleExit();
      return;
    }

    setIsSaving(true);
    try {
      if (isExistingCustOrder) {
        await cancelOrder(existing.id);
        toast.success(
          `Order ${existing.id} marked as Cancelled and inventory restored.`
        );
        navigate("/admin/order-list");
      } else {
        await deleteOrder(existing.id);
        toast.success("Product deleted from catalog.");
        navigate("/admin/orders");
      }
    } catch (err: any) {
      console.error("Action error:", err);
      toast.error(err?.message || "Action failed.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="text-white">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            {isNew
              ? "Add Product / Order"
              : isExistingCustOrder
              ? "Edit Customer Order"
              : "Edit Catalog Product"}
          </h1>
          <p className="font-['Roboto',sans-serif] text-[20px] text-white/75">
            {isExistingCustOrder
              ? "Update customer contact, delivery zone, order items, and materials."
              : "Save to catalog (Available/Preorder) or create a manual customer order."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 mt-2">
          <button
            type="button"
            onClick={handleExit}
            disabled={isSaving}
            className="h-[64px] px-6 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-medium text-[18px] text-white/80 hover:border-white/50 hover:text-white transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            <ArrowLeft className="w-5 h-5" />
            Exit
          </button>

          <button
            type="button"
            onClick={handleDeleteOrCancel}
            disabled={isSaving}
            className="h-[64px] px-6 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-medium text-[18px] text-red-400 hover:border-red-500/50 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {isExistingCustOrder ? (
              <>
                <Ban className="w-5 h-5" />
                Cancel Order
              </>
            ) : (
              <>
                <Trash2 className="w-5 h-5" />
                {isNew ? "Discard" : "Delete"}
              </>
            )}
          </button>

          {!isExistingCustOrder && (
            <button
              type="button"
              onClick={handleSaveProduct}
              disabled={isSaving}
              className="h-[64px] px-6 bg-[#140e11] border border-[#ca498c] rounded-[15px] font-['Roboto',sans-serif] font-semibold text-[18px] text-[#ca498c] hover:bg-[#ca498c]/15 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
            >
              {isSaving && <Loader2 className="w-5 h-5 animate-spin" />}
              Save Product
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveOrder}
            disabled={isSaving}
            className="h-[64px] px-6 bg-[#ca498c] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-semibold text-[18px] text-white hover:bg-[#b83d7a] transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {isSaving && <Loader2 className="w-5 h-5 animate-spin" />}
            {isExistingCustOrder ? "Save Changes" : "Save Customer Order"}
          </button>
        </div>
      </div>

      {/* Main 2-column form */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        {/* Left Card: Arrangement & Product Details */}
        <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-6 flex flex-col gap-5">
          <h2 className="font-['Roboto',sans-serif] font-bold text-[22px] text-white/85">
            {isExistingCustOrder ? "Arrangement Details" : "Product Details"}
          </h2>

          <div>
            <label className={labelCls}>Title / Arrangement Name</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lily Gold Purple Bouquet"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Price (₱)</label>
              <input
                type="number"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 170"
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Category</label>
              <AdminDropdown
                options={CATEGORIES}
                value={category}
                onChange={setCategory}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isExistingCustOrder ? (
              <>
                <div>
                  <label className={labelCls}>Fulfillment Status</label>
                  <AdminDropdown
                    options={[...ORDER_STATUS_OPTIONS]}
                    value={orderStatus}
                    onChange={(v) => setOrderStatus(v as OrderLifecycleStatus)}
                  />
                </div>
                <div>
                  <label className={labelCls}>Payment Status</label>
                  <AdminDropdown
                    options={[...PAYMENT_STATUS_OPTIONS]}
                    value={paymentStatus}
                    onChange={(v) => setPaymentStatus(v as "Unpaid" | "Paid")}
                  />
                </div>
              </>
            ) : (
              <div>
                <label className={labelCls}>Catalog Status</label>
                <AdminDropdown
                  options={[...PRODUCT_STATUS_OPTIONS]}
                  value={productStatus}
                  onChange={(v) =>
                    setProductStatus(v as "Available" | "Preorder")
                  }
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Size</label>
              <input
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="e.g. Medium"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Color</label>
              <input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Pastel Pink"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Add-on / Theme</label>
              <input
                value={addon}
                onChange={(e) => setAddon(e.target.value)}
                placeholder="e.g. Rapunzel"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Description / Instructions</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Write detailed description or customer request..."
              className="w-full px-4 py-3 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 resize-none"
            />
          </div>

          {!isExistingCustOrder && (
            <div>
              <label className={labelCls}>Product Specification Summary</label>
              <textarea
                value={definition}
                onChange={(e) => setDefinition(e.target.value)}
                rows={2}
                placeholder="Dimensions, stem count, or packaging notes..."
                className="w-full px-4 py-3 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 resize-none"
              />
            </div>
          )}
        </div>

        {/* Right Card: Customer, Delivery & Payment */}
        <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <h2 className="font-['Roboto',sans-serif] font-bold text-[22px] text-white/85">
              Customer & Delivery Details
            </h2>
            {!isExistingCustOrder && (
              <span className="text-xs text-white/50">
                Required for Customer Orders
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Order / Item ID</label>
              <input
                value={orderId}
                onChange={(e) => {
                  setHasManualIdEdit(true);
                  setOrderId(e.target.value);
                }}
                placeholder="#YC-23"
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Customer Name</label>
              <input
                value={customer}
                onChange={(e) => handleCustomerNameChange(e.target.value)}
                placeholder="Customer full name"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Phone Number</label>
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="09XXXXXXXXX"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Email (Optional)</label>
              <input
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="customer@email.com"
                className={inputCls}
              />
            </div>
          </div>

          <div className="border-t border-white/10 pt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#ca498c]" />
                Delivery Zone & Address
              </span>
              {selectedZone && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    selectedZone.isFreeDelivery
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {selectedZone.isFreeDelivery
                    ? "Free Delivery"
                    : "Standard Delivery"}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <label className={labelCls}>Service Zone</label>
                <AdminDropdown
                  options={zoneDropdownOptions}
                  value={selectedZoneLabel}
                  onChange={handleZoneChange}
                />
              </div>
              <div>
                <label className={labelCls}>Street / Barangay Address</label>
                <input
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="House/Unit No., Street, Barangay"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Payment Method</label>
              <AdminDropdown
                options={[...PAYMENT_OPTIONS]}
                value={payment}
                onChange={(v) => setPayment(v as "GCASH" | "CASH")}
              />
            </div>

            <div>
              <label className={labelCls}>Order / Payment Date</label>
              <div className="relative">
                <input
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  placeholder="YYYY-MM-DD"
                  className={`${inputCls} pr-10`}
                />
                <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/50 pointer-events-none" />
              </div>
            </div>
          </div>

          <div>
            <label className={labelCls}>Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Delivery landmarks or order notes..."
              className="w-full px-4 py-3 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 resize-none"
            />
          </div>
        </div>
      </div>

      {/* Order Items (`order_item`) & Materials (`order_item_material`) Builder */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        {/* Left: Catalog Products -> `order_item` */}
        <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-['Roboto',sans-serif] font-bold text-[20px] text-white/90 flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#ca498c]" />
                Additional Catalog Items (Optional)
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <select
              value={pickerProductId}
              onChange={(e) => setPickerProductId(e.target.value)}
              className="flex-1 min-w-0 h-[46px] px-3 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white outline-none focus:border-[#ca498c]"
            >
              {products.map((p) => (
                <option key={p.id} value={String(p.id)} className="bg-[#140e11]">
                  {p.name} — ₱{p.price}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={pickerProductQty}
              onChange={(e) =>
                setPickerProductQty(Math.max(1, Number(e.target.value)))
              }
              className="w-20 h-[46px] px-3 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white text-center outline-none focus:border-[#ca498c]"
            />
            <button
              type="button"
              onClick={handleAddOrderItem}
              className="h-[46px] px-4 bg-[#ca498c] hover:bg-[#b83d7a] rounded-[10px] text-sm font-semibold text-white flex items-center gap-1.5 cursor-pointer flex-shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Item
            </button>
          </div>

          {selectedOrderItems.length === 0 ? (
            <div className="py-6 text-center text-xs text-white/40 border border-dashed border-white/15 rounded-[12px]">
              No catalog products attached yet.
            </div>
          ) : (
            <div className="space-y-2">
              {selectedOrderItems.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-[12px] bg-white/[0.03] border border-white/10"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-white/50">
                      ₱{item.unitPrice} each • Subtotal: ₱
                      {(item.quantity * item.unitPrice).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleUpdateOrderItemQty(item.productId, -1)}
                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-sm font-semibold w-6 text-center">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUpdateOrderItemQty(item.productId, 1)}
                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Materials Used -> `order_item_material` */}
        <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-['Roboto',sans-serif] font-bold text-[20px] text-white/90 flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#ca498c]" />
                Materials Used (Inventory Stock)
              </h2>
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-white/10 text-white/60">
                Optional
              </span>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <select
              value={pickerMaterialId}
              onChange={(e) => setPickerMaterialId(e.target.value)}
              className="flex-1 min-w-0 h-[46px] px-3 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white outline-none focus:border-[#ca498c]"
            >
              {inventory.map((m) => (
                <option key={m.id} value={String(m.id)} className="bg-[#140e11]">
                  {m.name} (Stock: {m.stock} {m.unit})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={pickerMaterialQty}
              onChange={(e) =>
                setPickerMaterialQty(Math.max(1, Number(e.target.value)))
              }
              className="w-20 h-[46px] px-3 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white text-center outline-none focus:border-[#ca498c]"
            />
            <button
              type="button"
              onClick={handleAddMaterialItem}
              className="h-[46px] px-4 bg-[#ca498c] hover:bg-[#b83d7a] rounded-[10px] text-sm font-semibold text-white flex items-center gap-1.5 cursor-pointer flex-shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Material
            </button>
          </div>

          {selectedMaterials.length === 0 ? (
            <div className="py-6 text-center text-xs text-white/40 border border-dashed border-white/15 rounded-[12px]">
              No materials attached yet.
            </div>
          ) : (
            <div className="space-y-2">
              {selectedMaterials.map((mat) => (
                <div
                  key={mat.materialId}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-[12px] bg-white/[0.03] border border-white/10"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {mat.name}
                    </p>
                    <p className="text-xs text-white/50">
                      {mat.quantity} {mat.unit}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleUpdateMaterialQty(mat.materialId, -1)}
                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-sm font-semibold w-6 text-center">
                      {mat.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUpdateMaterialQty(mat.materialId, 1)}
                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Product / Reference Image Upload Box */}
      <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-['Roboto',sans-serif] font-bold text-[22px] text-white/85">
              Images
            </h2>
            <p className="text-sm text-white/50 mt-0.5">
              Upload photos from your computer or paste an image URL.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-[46px] px-4 bg-[#ca498c] rounded-[10px] flex items-center gap-2 text-sm text-white font-medium hover:bg-[#b83d7a] transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload Photo
            </button>
            <button
              type="button"
              onClick={() => setShowImageForm((v) => !v)}
              className="h-[46px] px-4 bg-[#140e11] border border-white/25 rounded-[10px] flex items-center gap-2 text-sm text-white/80 hover:border-white/50 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add URL
            </button>
          </div>
        </div>

        {showImageForm && (
          <div className="flex gap-3 mb-5">
            <input
              value={imgUrl}
              onChange={(e) => setImgUrl(e.target.value)}
              placeholder="Paste image URL (https://...)..."
              className={`${inputCls} flex-1`}
            />
            <button
              type="button"
              onClick={handleAddImageUrl}
              className="h-[48px] px-5 bg-[#ca498c] rounded-[10px] text-sm font-medium text-white hover:bg-[#b83d7a] cursor-pointer"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setShowImageForm(false)}
              className="h-[48px] px-4 bg-white/10 rounded-[10px] text-sm text-white/70 hover:bg-white/15 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
          {images.map((src, idx) => (
            <div
              key={idx}
              className="relative group h-[180px] rounded-[15px] overflow-hidden border border-white/20 bg-white/5"
            >
              <img
                src={src}
                alt={`Image ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => handleRemoveImage(idx)}
                aria-label="Remove image"
                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-[180px] border-2 border-dashed border-[rgba(255,255,255,0.25)] rounded-[15px] flex flex-col items-center justify-center gap-2 text-white/40 hover:border-[#ca498c]/60 hover:text-white/70 transition-colors cursor-pointer"
          >
            <Plus className="w-7 h-7" />
            <span className="text-xs font-medium">Upload Image</span>
          </button>
        </div>
      </div>
    </div>
  );
}
