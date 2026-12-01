import { useState } from "react";
import { useNavigate } from "react-router";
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

export default function AdminAddNewItemPage() {
  const { addInventoryItem } = useAppData();
  const navigate = useNavigate();

  const [itemId, setItemId] = useState(
    `INV-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Fuzzy Wire");
  const [stock, setStock] = useState("1");
  const [unit, setUnit] = useState("pcs");
  const [lastRestock, setLastRestock] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [unitPrice, setUnitPrice] = useState("0");
  const [supplier, setSupplier] = useState("");
  const [supplierLink, setSupplierLink] = useState("");
  const [isSaving, setIsSaving] = useState(false);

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
      await addInventoryItem({
        id: itemId.trim() || `INV-${Date.now()}`,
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
      toast.success(`Added "${name.trim()}" (${category}) to inventory!`);
      navigate("/admin/inventory");
    } catch (err: any) {
      console.error("Failed to add inventory item:", err);
      toast.error(err?.message || "Failed to add inventory item.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="text-white">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Add New Item
          </h1>
          <p className="font-['Roboto',sans-serif] text-[20px] text-white/75">
            Register crafting materials (select Flower or Wrapper to also list in the Customizer).
          </p>
        </div>

        <div className="flex items-center gap-3 mt-2">
          <button
            type="button"
            onClick={() => navigate("/admin/inventory")}
            disabled={isSaving}
            className="h-[64px] px-8 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-medium text-[20px] text-white/75 hover:border-white/50 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="h-[64px] px-8 bg-[#ca498c] border border-[rgba(255,255,255,0.25)] rounded-[15px] font-['Roboto',sans-serif] font-semibold text-[20px] text-white hover:bg-[#b83d7a] transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {isSaving && <Loader2 className="w-5 h-5 animate-spin" />}
            {isSaving ? "Saving..." : "Save Item"}
          </button>
        </div>
      </div>

      {/* Form Grid */}
      <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-8 flex flex-col gap-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className={labelCls}>Item ID</label>
            <input
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Item Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Pink Fuzzy Wire or Korean Paper"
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
            <label className={labelCls}>Initial Stock</label>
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
              placeholder="pcs, pack, roll, m"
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
                placeholder="YYYY-MM-DD"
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
              placeholder="Supplier name"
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