import { useState, useEffect } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { useAppData, supabase } from "@/app/context/AppDataContext";
import { AdminDropdown } from "@/app/components/admin/AdminDropdown";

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

export default function AdminInquiriesPage() {
  const { deliveryZones } = useAppData();
  const navigate = useNavigate();

  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "all" | "unconverted" | "ai" | "form" | "cancelled"
  >("unconverted");

  // Detail & Quote Modal State
  const [selected, setSelected] = useState<InquiryRecord | null>(null);
  const [quotePrice, setQuotePrice] = useState("0");
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [street, setStreet] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"GCash" | "COD">("GCash");
  const [isProcessing, setIsProcessing] = useState(false);

  // Delete Confirmation Modal State
  const [inquiryToDelete, setInquiryToDelete] = useState<InquiryRecord | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);

  async function loadInquiries() {
    setLoading(true);
    try {
      const { data, error } = await supabase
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
          orders(order_id, status)
        `
        )
        .order("inquiry_id", { ascending: false });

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

  function openInquiryModal(inq: InquiryRecord) {
    setSelected(inq);
    setQuotePrice(String(inq.finalPrice || inq.estimatedPrice || 0));
    setZoneId(null);
    setStreet("");
    setPaymentMethod("GCash");
  }

  const zoneOptions = [
    "Unassigned / Other Area",
    ...deliveryZones.map(
      (z) =>
        `${z.zoneName} (${z.city})${z.isFreeDelivery ? " - Free Delivery" : ""}`
    ),
  ];

  const selectedZone = deliveryZones.find((z) => z.id === zoneId) ?? null;
  const selectedZoneLabel = selectedZone
    ? `${selectedZone.zoneName} (${selectedZone.city})${
        selectedZone.isFreeDelivery ? " - Free Delivery" : ""
      }`
    : "Unassigned / Other Area";

  function handleZoneSelect(label: string) {
    if (label === "Unassigned / Other Area") {
      setZoneId(null);
      return;
    }
    const found = deliveryZones.find(
      (z) =>
        `${z.zoneName} (${z.city})${z.isFreeDelivery ? " - Free Delivery" : ""}` ===
        label
    );
    setZoneId(found ? found.id : null);
  }

  async function handleApproveAndConvert() {
    if (!selected) return;
    const finalAmount = Math.max(0, Number(quotePrice) || 0);
    if (finalAmount <= 0) {
      toast.error("Please enter a valid final quoted price greater than ₱0.");
      return;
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

  const filtered = inquiries.filter((inq) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      String(inq.inquiryId).includes(q) ||
      inq.customerName.toLowerCase().includes(q) ||
      inq.arrangement.toLowerCase().includes(q) ||
      (inq.linkedOrderId && inq.linkedOrderId.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (filter === "unconverted") {
      return !inq.linkedOrderId && inq.status !== "Cancelled";
    }
    if (filter === "ai") return inq.submissionMethod === "AI Chat";
    if (filter === "form") return inq.submissionMethod === "Form";
    if (filter === "cancelled") return inq.status === "Cancelled";
    return true;
  });

  const unconvertedCount = inquiries.filter(
    (i) => !i.linkedOrderId && i.status !== "Cancelled"
  ).length;

  return (
    <div className="text-white">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Customization Inquiries
          </h1>
          <p className="font-['Roboto',sans-serif] text-[18px] text-white/75">
            Review AI Chat and Custom Form requests, finalize quoted prices, and convert inquiries into active orders.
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
            placeholder="Search Inquiry ID, Customer, Arrangement..."
            className="w-full h-[44px] pl-10 pr-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#140e11] border border-white/15 rounded-[16px] overflow-hidden shadow-xl">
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
            {filtered.map((inq) => (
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
                <span className="truncate pr-2">{inq.arrangement}</span>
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
                    <span className="text-xs text-white/40">Not converted</span>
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
            ))}
          </div>
        )}
      </div>

      {/* Inquiry Review & Quote Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-[#140e11] border border-white/25 rounded-[18px] p-7 w-full max-w-[680px] flex flex-col gap-5 my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-['Crimson_Text',serif] text-[34px] text-white leading-none">
                    Inquiry #INQ-{selected.inquiryId}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs bg-white/10 text-white/80">
                    {selected.submissionMethod}
                  </span>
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

            <div className="bg-black/30 border border-white/10 rounded-[12px] p-4 flex flex-col gap-3">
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
                  <p className="text-sm text-white/85">
                    {selected.additionalInstructions}
                  </p>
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
                <div className="flex flex-wrap gap-2 pt-1">
                  {selected.images.map((url, idx) => (
                    <img
                      key={idx}
                      src={url}
                      alt={`Attachment ${idx + 1}`}
                      className="w-24 h-24 object-cover rounded-[8px] border border-white/20"
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Quote & Conversion Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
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