import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Save,
  Ban,
  Loader2,
  Calendar,
  Sparkles,
  Truck,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import {
  useAppData,
  type Order,
  type OrderLifecycleStatus,
} from "@/app/context/AppDataContext";
import { AdminDropdown } from "@/app/components/admin/AdminDropdown";

const ORDER_STATUS_OPTIONS: OrderLifecycleStatus[] = [
  "Pending",
  "Processing",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
];

const PAYMENT_STATUS_OPTIONS = ["Unpaid", "Paid"] as const;
const PAYMENT_OPTIONS = ["GCASH", "CASH"] as const;

const inputCls =
  "w-full h-[48px] px-4 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 placeholder:text-white/30";
const labelCls =
  "block font-['Roboto',sans-serif] font-medium text-[18px] text-white/75 mb-2";

function normalizeLifecycleStatus(status?: Order["status"]): OrderLifecycleStatus {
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

function getStatusBadgeStyle(status: OrderLifecycleStatus): string {
  switch (status) {
    case "Delivered":
      return "bg-emerald-500/20 text-emerald-400";
    case "Out for Delivery":
      return "bg-purple-500/20 text-purple-400";
    case "Processing":
      return "bg-blue-500/20 text-blue-400";
    case "Cancelled":
      return "bg-red-500/20 text-red-400";
    default:
      return "bg-amber-500/20 text-amber-400";
  }
}

export default function AdminOrderDetailPage() {
  const { id: rawId } = useParams<{ id: string }>();
  const { orders, deliveryZones, updateOrder, cancelOrder } = useAppData();
  const navigate = useNavigate();

  const orderId = rawId ? decodeURIComponent(rawId) : "";
  const order = orders.find((o) => o.id === orderId);

  const [status, setStatus] = useState<OrderLifecycleStatus>(
    normalizeLifecycleStatus(order?.status)
  );
  const [paymentStatus, setPaymentStatus] = useState<"Unpaid" | "Paid">(
    order?.paymentStatus ?? (order?.status === "Paid" ? "Paid" : "Unpaid")
  );
  const [customer, setCustomer] = useState(order?.customer ?? "");
  const [customerPhone, setCustomerPhone] = useState(order?.customerPhone ?? "");
  const [customerEmail, setCustomerEmail] = useState(order?.customerEmail ?? "");
  const [zoneId, setZoneId] = useState<number | null>(order?.zoneId ?? null);
  const [street, setStreet] = useState(order?.street ?? "");
  const [title, setTitle] = useState(order?.title ?? "");
  const [price, setPrice] = useState(String(order?.price ?? 0));
  const [size, setSize] = useState(order?.size ?? "");
  const [color, setColor] = useState(order?.color ?? "");
  const [addon, setAddon] = useState(order?.addon ?? "");
  const [description, setDescription] = useState(order?.description ?? "");
  const [payment, setPayment] = useState<"GCASH" | "CASH">(order?.payment ?? "GCASH");
  const [paymentDate, setPaymentDate] = useState(order?.paymentDate ?? "");
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    if (order) {
      setStatus(normalizeLifecycleStatus(order.status));
      setPaymentStatus(
        order.paymentStatus ?? (order.status === "Paid" ? "Paid" : "Unpaid")
      );
      setCustomer(order.customer ?? "");
      setCustomerPhone(order.customerPhone ?? "");
      setCustomerEmail(order.customerEmail ?? "");
      setZoneId(order.zoneId ?? null);
      setStreet(order.street ?? "");
      setTitle(order.title ?? "");
      setPrice(String(order.price ?? 0));
      setSize(order.size ?? "");
      setColor(order.color ?? "");
      setAddon(order.addon ?? "");
      setDescription(order.description ?? "");
      setPayment(order.payment ?? "GCASH");
      setPaymentDate(order.paymentDate ?? "");
      setNotes(order.notes ?? "");
    }
  }, [order]);

  const selectedZone = deliveryZones.find((z) => z.id === zoneId) ?? null;

  const zoneDropdownOptions = [
    "Unassigned / Other Area",
    ...deliveryZones.map(
      (z) =>
        `${z.zoneName} (${z.city})${z.isFreeDelivery ? " - Free Delivery" : ""}`
    ),
  ];

  const selectedZoneLabel = selectedZone
    ? `${selectedZone.zoneName} (${selectedZone.city})${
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
        `${z.zoneName} (${z.city})${z.isFreeDelivery ? " - Free Delivery" : ""}` ===
        label
    );
    setZoneId(matched ? matched.id : null);
  }

  async function handleSaveChanges() {
    if (!order) return;
    setIsSaving(true);
    try {
      await updateOrder(order.id, {
        status,
        paymentStatus,
        customer: customer.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        zoneId,
        street: street.trim(),
        title: title.trim() || order.title,
        price: Math.max(0, Number(price || 0)),
        size: size.trim(),
        color: color.trim(),
        addon: addon.trim(),
        description: description.trim(),
        payment,
        paymentDate: paymentDate.trim(),
        notes: notes.trim(),
      });
      toast.success(`Order ${order.id} updated (${status} • ${paymentStatus}).`);
      navigate("/admin/order-list");
    } catch (err: any) {
      console.error("Failed to update order:", err);
      toast.error(
        err?.message ? err.message : "Failed to update order."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCancelOrder() {
    if (!order) return;
    if (status === "Cancelled") {
      toast.info("This order is already cancelled.");
      return;
    }
    setIsCancelling(true);
    try {
      await cancelOrder(order.id);
      toast.success(
        `Order ${order.id} marked as Cancelled and inventory stock restored.`
      );
      navigate("/admin/order-list");
    } catch (err: any) {
      console.error("Failed to cancel order:", err);
      toast.error(
        err?.message ? err.message : "Failed to cancel order."
      );
    } finally {
      setIsCancelling(false);
    }
  }

  if (!order) {
    return (
      <div className="text-white">
        <button
          type="button"
          onClick={() => navigate("/admin/order-list")}
          className="inline-flex items-center gap-2 h-[46px] px-5 mb-6 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white/80 hover:border-white/40 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Order List
        </button>
        <div className="bg-[#140e11] border border-white/15 rounded-[16px] p-10 text-center text-white/60">
          Order not found. It may have been removed or is still loading.
        </div>
      </div>
    );
  }

  return (
    <div className="text-white">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <button
            type="button"
            onClick={() => navigate("/admin/order-list")}
            className="inline-flex items-center gap-2 h-[42px] px-4 mb-3 bg-[#140e11] border border-white/20 rounded-[10px] text-sm text-white/75 hover:border-white/40 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Order List
          </button>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Order Details
          </h1>
          <p className="font-['Roboto',sans-serif] text-[20px] text-white/75">
            Managing <span className="text-[#ca498c] font-semibold">{order.id}</span> — update fulfillment stage, final quote, and delivery zone.
          </p>
        </div>

        <div className="flex items-center gap-3 mt-2">
          <button
            type="button"
            onClick={handleCancelOrder}
            disabled={isSaving || isCancelling || status === "Cancelled"}
            className="h-[64px] px-6 bg-[#140e11] border border-red-500/30 rounded-[15px] font-['Roboto',sans-serif] font-medium text-[18px] text-red-400 hover:border-red-500/60 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {isCancelling ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Ban className="w-5 h-5" />
            )}
            {status === "Cancelled" ? "Cancelled" : "Cancel Order"}
          </button>
          <button
            type="button"
            onClick={handleSaveChanges}
            disabled={isSaving || isCancelling}
            className="h-[64px] px-8 bg-[#ca498c] border border-white/25 rounded-[15px] font-['Roboto',sans-serif] font-semibold text-[20px] text-white hover:bg-[#b83d7a] transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {isSaving ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Save className="w-5 h-5" />
            )}
            {isSaving ? "Saving..." : "Save Order"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        {/* Left Column: Order Lifecycle, Customer & Delivery */}
        <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-['Roboto',sans-serif] font-bold text-[22px] text-white/85">
              Order, Customer & Delivery
            </h2>
            <div className="flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusBadgeStyle(
                  status
                )}`}
              >
                {status}
              </span>
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  paymentStatus === "Paid"
                    ? "bg-emerald-500/20 text-emerald-400"
                    : "bg-white/10 text-white/70"
                }`}
              >
                {paymentStatus}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Fulfillment Status</label>
              <AdminDropdown
                options={[...ORDER_STATUS_OPTIONS]}
                value={status}
                onChange={(val) => setStatus(val as OrderLifecycleStatus)}
              />
            </div>

            <div>
              <label className={labelCls}>Payment Status</label>
              <AdminDropdown
                options={[...PAYMENT_STATUS_OPTIONS]}
                value={paymentStatus}
                onChange={(val) => setPaymentStatus(val as "Unpaid" | "Paid")}
              />
            </div>
          </div>

          <p className="text-xs text-white/50 -mt-2">
            Moving status to <span className="text-blue-400 font-medium">Processing</span> automatically deducts linked inventory stock; setting <span className="text-red-400 font-medium">Cancelled</span> restores stock.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Payment Method</label>
              <AdminDropdown
                options={[...PAYMENT_OPTIONS]}
                value={payment}
                onChange={(val) => setPayment(val as "GCASH" | "CASH")}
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

          <div className="border-t border-white/10 pt-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white/60 mb-3">
              Linked Customer Profile
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={labelCls}>Customer Name</label>
                <input
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  placeholder="Full name"
                  className={inputCls}
                />
              </div>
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
          </div>

          <div className="border-t border-white/10 pt-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#ca498c]" />
                Delivery Zone & Address
              </h3>
              {selectedZone && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    selectedZone.isFreeDelivery
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {selectedZone.isFreeDelivery
                    ? "Free Delivery Qualified"
                    : "Standard Delivery Fee"}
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

          <div>
            <label className={labelCls}>Admin / Delivery Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Delivery landmarks, rider instructions, or internal remarks..."
              className="w-full px-4 py-3 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 resize-none"
            />
          </div>
        </div>

        {/* Right Column: Quote Pricing, Specifications, Materials & Images */}
        <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-['Roboto',sans-serif] font-bold text-[22px] text-white/85">
              Ordered Item & Quote Summary
            </h2>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-white/10 text-white/80">
              {order.submissionMethod === "AI Chat" && (
                <Sparkles className="w-3.5 h-3.5 text-[#ca498c]" />
              )}
              Source: {order.submissionMethod || "Form"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Arrangement / Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Final Price (₱)</label>
              <input
                type="number"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0"
                className={`${inputCls} font-semibold text-[#ca498c]`}
              />
            </div>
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
              <label className={labelCls}>Color Palette</label>
              <input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Pastel Pink"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Add-On / Theme</label>
              <input
                value={addon}
                onChange={(e) => setAddon(e.target.value)}
                placeholder="e.g. Fairy Lights"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Instructions / Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full px-4 py-3 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 resize-none"
            />
          </div>

          {order.aiPrompt && (
            <div className="bg-[#ca498c]/10 border border-[#ca498c]/30 rounded-[12px] p-4">
              <p className="text-xs text-[#ca498c] uppercase font-semibold mb-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                AI Design Prompt
              </p>
              <p className="text-sm text-white/90">{order.aiPrompt}</p>
            </div>
          )}

          {/* Requested Crafting Materials (`inquiry_material`) */}
          {order.materialsUsed && order.materialsUsed.length > 0 && (
            <div className="bg-black/25 border border-white/10 rounded-[12px] p-4">
              <p className="text-xs text-white/50 uppercase mb-2 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-[#ca498c]" />
                Crafting Materials Breakdown
              </p>
              <div className="divide-y divide-white/10">
                {order.materialsUsed.map((mat) => (
                  <div
                    key={mat.materialId}
                    className="py-2 flex items-center justify-between text-sm"
                  >
                    <span className="text-white/90">
                      {mat.name}{" "}
                      <span className="text-white/50">
                        ({mat.quantity} {mat.unit})
                      </span>
                    </span>
                    <span className="text-white/75">
                      ₱{(mat.quantity * mat.unitPrice).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Ready-Made Line Items (`order_item`) */}
          {order.orderItems && order.orderItems.length > 0 && (
            <div className="bg-black/25 border border-white/10 rounded-[12px] p-4">
              <p className="text-xs text-white/50 uppercase mb-2">
                Catalog Line Items
              </p>
              <div className="divide-y divide-white/10">
                {order.orderItems.map((item) => (
                  <div
                    key={item.productId}
                    className="py-2 flex items-center justify-between text-sm"
                  >
                    <span className="text-white/90">
                      {item.name}{" "}
                      <span className="text-white/50">x{item.quantity}</span>
                    </span>
                    <span className="text-white/75">
                      ₱{(item.quantity * item.unitPrice).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {order.images && order.images.length > 0 && (
            <div>
              <p className="text-xs text-white/50 uppercase mb-2">
                Attached Reference / AI Images
              </p>
              <div className="flex flex-wrap gap-3">
                {order.images.map((src, idx) => (
                  <img
                    key={idx}
                    src={src}
                    alt={`${order.title} ${idx + 1}`}
                    className="w-28 h-28 object-cover rounded-[10px] border border-white/20"
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}