import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import { Calendar, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAppData } from "@/app/context/AppDataContext";
import { AdminDropdown } from "@/app/components/admin/AdminDropdown";

const MATERIAL_CATEGORIES = [
  "Fuzzy Wire",
  "Flower",
  "Wrapper",
  "Ribbon & Packaging",
  "Accessories",
];

const inputCls =
  "w-full h-[52px] px-4 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[10px] font-['Roboto',sans-serif] text-[15px] text-white outline-none focus:border-[#ca498c]/60 placeholder:text-white/30";
const labelCls =
  "block font-['Roboto',sans-serif] font-medium text-[20px] text-white/75 mb-2";

export default function AdminEditItemPage() {
  const { id } = useParams<{ id: string }>();
  const { inventory, updateInventoryItem, deleteInventoryItem } = useAppData();
  const navigate = useNavigate();

  const decodedId = id ? decodeURIComponent(id) : "";
  const item = inventory.find((i) => i.id === decodedId);

  const [name, setName] = useState(item?.name ?? "");
  const [category, setCategory] = useState(item?.category ?? "Fuzzy Wire");
  const [stock, setStock] = useState(String(item?.stock ?? 0));
  const [unit, setUnit] = useState(item?.unit ?? "pcs");
  const [lastRestock, setLastRestock] = useState(
    item?.lastRestock ?? new Date().toISOString().split("T")[0]
  );
  const [unitPrice, setUnitPrice] = useState(String(item?.unitPrice ?? 0));
  const [supplier, setSupplier] = useState(item?.supplier ?? "");
  const [supplierLink, setSupplierLink] = useState(item?.supplierLink ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!item) return;
    setName(item.name);
    setCategory(item.category || "Fuzzy Wire");
    setStock(String(item.stock));
    setUnit(item.unit || "pcs");
    setLastRestock(item.lastRestock || new Date().toISOString().split("T")[0]);
    setUnitPrice(String(item.unitPrice));
    setSupplier(item.supplier ?? "");
    setSupplierLink(item.supplierLink ?? "");
  }, [item]);

  if (!item) {
    return (
      <div className="text-white py-20 text-center">
        <p className="text-white/50 text-xl mb-4">Inventory item not found.</p>
        <button
          type="button"
          onClick={() => navigate("/admin/inventory")}
          className="px-6 py-3 bg-[#ca498c] rounded-[12px] text-sm cursor-pointer"
        >
          Back to Inventory
        </button>
      </div>
    );
  }

  const numericStock = Math.max(0, Number(stock) || 0);
  const numericUnitPrice = Math.max(0, Number(unitPrice) || 0);
  const computedTotalValue = numericStock * numericUnitPrice;

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Item name is required.");
      return;
    }

    setIsSaving(true);
    try {
      await updateInventoryItem(item!.id, {
        name: name.trim(),
        category,
        stock: numericStock,
        unit: unit.trim() || "pcs",
        lastRestock: lastRestock.trim(),
        unitPrice: numericUnitPrice,
        totalValue: computedTotalValue,
        supplier: supplier.trim(),
        supplierLink: supplierLink.trim(),
      });
      toast.success(`"${name.trim()}" updated!`);
      navigate("/admin/inventory");
    } catch (err: any) {
      console.error("Failed to update inventory item:", err);
      toast.error(err?.message || "Failed to update inventory item.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await deleteInventoryItem(item!.id);
      toast.success("Item deleted from inventory.");
      navigate("/admin/inventory");
    } catch (err: any) {
      console.error("Failed to delete inventory item:", err);
      toast.error(err?.message || "Failed to delete item.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="text-white">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Edit Item
          </h1>
          <p className="font-['Roboto',sans-serif] text-[20px] text-white/75">
            Update material stock, pricing, and supplier details for{" "}
            <span className="text-[#ca498c] font-semibold">#{item.id}</span>.
          </p>
        </div>

        <div className="flex items-center gap-3 mt-2">
          <button
            type="button"
            onClick={handleDelete}
            disabled={isSaving || isDeleting}
            className="h-[64px] px-7 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-medium text-[20px] text-red-400 hover:border-red-500/50 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {isDeleting && <Loader2 className="w-5 h-5 animate-spin" />}
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
          <button
            type="button"
            onClick={() => navigate("/admin/inventory")}
            disabled={isSaving || isDeleting}
            className="h-[64px] px-7 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-medium text-[20px] text-white/75 hover:border-white/50 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isDeleting}
            className="h-[64px] px-7 bg-[#ca498c] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-semibold text-[20px] text-white hover:bg-[#b83d7a] transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {isSaving && <Loader2 className="w-5 h-5 animate-spin" />}
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>

      {/* Form Grid */}
      <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-8 flex flex-col gap-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className={labelCls}>Item ID</label>
            <input
              value={item.id}
              readOnly
              className={`${inputCls} opacity-60 cursor-not-allowed`}
            />
          </div>
          <div>
            <label className={labelCls}>Item Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Material Category</label>
            <AdminDropdown
              options={MATERIAL_CATEGORIES}
              value={category}
              onChange={setCategory}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className={labelCls}>Stock</label>
            <input
              type="number"
              min="0"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Unit</label>
            <input
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Unit Price (₱)</label>
            <input
              type="number"
              min="0"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className={labelCls}>Last Restock</label>
            <div className="relative">
              <input
                value={lastRestock}
                onChange={(e) => setLastRestock(e.target.value)}
                className={`${inputCls} pr-10`}
              />
              <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/50 pointer-events-none" />
            </div>
          </div>
          <div>
            <label className={labelCls}>Supplier</label>
            <input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Supplier / Image Link</label>
            <input
              value={supplierLink}
              onChange={(e) => setSupplierLink(e.target.value)}
              placeholder="https://..."
              className={inputCls}
            />
          </div>
        </div>

        <div className="border-t border-white/10 pt-4 flex items-center justify-between text-sm text-white/70">
          <span>Computed Inventory Value:</span>
          <span className="text-lg font-semibold text-[#ca498c]">
            ₱{computedTotalValue.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}