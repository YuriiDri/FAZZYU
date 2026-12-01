import { useState, useRef } from "react";
import { useNavigate } from "react-router";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Upload,
  Loader2,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import {
  useAppData,
  supabase,
  type CustomizedMaterial,
} from "@/app/context/AppDataContext";

export default function AdminCustomMaterialsPage() {
  const {
    customizedMaterials,
    inventory,
    addCustomizedMaterial,
    updateCustomizedMaterial,
    deleteCustomizedMaterial,
  } = useAppData();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"flower" | "wrapper">("flower");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomizedMaterial | null>(null);

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [image, setImage] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = customizedMaterials.filter((m) => m.category === tab);

  function openAdd() {
    setEditing(null);
    setName("");
    setPrice("");
    setImage("");
    setModalOpen(true);
  }

  function openEdit(item: CustomizedMaterial) {
    setEditing(item);
    setName(item.name);
    setPrice(String(item.price));
    setImage(item.image ?? "");
    setModalOpen(true);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const fileExt = file.name.split(".").pop() || "png";
      const fileName = `material-${Date.now()}-${Math.random()
        .toString(36)
        .substring(2, 7)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("images")
        .upload(fileName, file, { upsert: true });

      if (uploadError) {
        console.warn("Storage fallback:", uploadError.message);
        const reader = new FileReader();
        reader.onload = () => setImage(reader.result as string);
        reader.readAsDataURL(file);
      } else {
        const {
          data: { publicUrl },
        } = supabase.storage.from("images").getPublicUrl(fileName);
        setImage(publicUrl);
        toast.success("Image uploaded!");
      }
    } catch {
      toast.error("Failed to upload image.");
    } finally {
      setIsUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Material name is required.");
      return;
    }
    const numPrice = parseFloat(price);
    if (isNaN(numPrice) || numPrice < 0) {
      toast.error("Please enter a valid price.");
      return;
    }

    setIsSaving(true);
    try {
      if (editing) {
        await updateCustomizedMaterial(editing.id, {
          name: name.trim(),
          price: numPrice,
          image: image.trim() || undefined,
        });
        toast.success(`Updated "${name.trim()}".`);
      } else {
        await addCustomizedMaterial({
          id: `mat-${Date.now()}`,
          name: name.trim(),
          category: tab,
          price: numPrice,
          image: image.trim() || undefined,
        });
        toast.success(
          `Added "${name.trim()}" to ${
            tab === "flower" ? "Flowers" : "Wrappers"
          }!`
        );
      }
      setModalOpen(false);
    } catch (err: any) {
      console.error("Failed to save material:", err);
      toast.error(err?.message || "Failed to save material.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(item: CustomizedMaterial) {
    try {
      await deleteCustomizedMaterial(item.id);
      toast.success(`Removed "${item.name}".`);
    } catch (err: any) {
      console.error("Failed to delete material:", err);
      toast.error(err?.message || "Failed to remove material.");
    }
  }

  return (
    <div className="text-white">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Customized Materials
          </h1>
          <p className="font-['Roboto',sans-serif] text-[20px] text-white/75">
            Manage flower types and wrapper options available in the customer customizer (linked to Inventory stock).
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="h-[64px] px-7 bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] flex items-center gap-3 font-['Roboto',sans-serif] font-medium text-[20px] text-white/85 hover:border-[#ca498c]/60 transition-colors cursor-pointer mt-2"
        >
          <Plus className="w-6 h-6" />
          Add {tab === "flower" ? "Flower" : "Wrapper"}
        </button>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => setTab("flower")}
          className={`h-[46px] px-6 rounded-[12px] border font-['Roboto',sans-serif] text-[16px] transition-colors cursor-pointer ${
            tab === "flower"
              ? "bg-[#ca498c]/20 border-[#ca498c]/60 text-white"
              : "bg-[#140e11] border-[rgba(255,255,255,0.25)] text-white/60 hover:text-white"
          }`}
        >
          Flowers (
          {customizedMaterials.filter((m) => m.category === "flower").length})
        </button>
        <button
          type="button"
          onClick={() => setTab("wrapper")}
          className={`h-[46px] px-6 rounded-[12px] border font-['Roboto',sans-serif] text-[16px] transition-colors cursor-pointer ${
            tab === "wrapper"
              ? "bg-[#ca498c]/20 border-[#ca498c]/60 text-white"
              : "bg-[#140e11] border-[rgba(255,255,255,0.25)] text-white/60 hover:text-white"
          }`}
        >
          Wrappers (
          {customizedMaterials.filter((m) => m.category === "wrapper").length})
        </button>
      </div>

      {/* Grid of Materials */}
      {filtered.length === 0 ? (
        <div className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-16 text-center text-white/40 font-['Roboto',sans-serif] text-[18px]">
          No {tab === "flower" ? "flowers" : "wrappers"} added yet. Click &quot;Add{" "}
          {tab === "flower" ? "Flower" : "Wrapper"}&quot; to get started.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map((item) => {
            const linkedInv = inventory.find((inv) => inv.id === item.id);
            const stockCount = linkedInv?.stock ?? 0;

            return (
              <div
                key={item.id}
                className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[15px] p-5 flex flex-col justify-between gap-4 hover:border-[#ca498c]/40 transition-colors"
              >
                <div>
                  <div className="w-full h-[140px] rounded-[10px] bg-white/5 border border-white/10 overflow-hidden flex items-center justify-center mb-4">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-white/30 text-sm">No image</span>
                    )}
                  </div>
                  <h3 className="font-['Roboto',sans-serif] font-semibold text-[18px] text-white">
                    {item.name}
                  </h3>
                  <div className="flex items-center justify-between mt-1">
                    <p className="font-['Roboto',sans-serif] text-[15px] text-[#ca498c]">
                      ₱{item.price.toLocaleString()}
                    </p>
                    {linkedInv && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/admin/inventory/${encodeURIComponent(
                              linkedInv.id
                            )}/edit`
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer ${
                          stockCount === 0
                            ? "bg-red-500/20 text-red-400"
                            : stockCount <= 10
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/20 text-emerald-400"
                        }`}
                      >
                        <Package className="w-3 h-3" />
                        {stockCount} {linkedInv.unit}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="flex-1 h-[38px] rounded-[8px] border border-white/20 flex items-center justify-center gap-1.5 text-xs text-white/80 hover:border-[#ca498c]/60 hover:text-white transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="h-[38px] px-3 rounded-[8px] border border-white/20 flex items-center justify-center text-red-400 hover:border-red-500/50 transition-colors cursor-pointer"
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-[#140e11] border border-[rgba(255,255,255,0.25)] rounded-[18px] p-7 w-full max-w-[460px] flex flex-col gap-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-['Crimson_Text',serif] text-[30px] text-white">
                {editing ? "Edit" : "Add"}{" "}
                {tab === "flower" ? "Flower" : "Wrapper"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-sm text-white/70 mb-1.5">Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  tab === "flower" ? "e.g. Tulip" : "e.g. Satin Ribbon Wrap"
                }
                className="w-full h-[46px] px-4 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white outline-none focus:border-[#ca498c]/60"
              />
            </div>

            <div>
              <label className="block text-sm text-white/70 mb-1.5">
                Price (₱)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 45"
                className="w-full h-[46px] px-4 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white outline-none focus:border-[#ca498c]/60"
              />
            </div>

            <div>
              <label className="block text-sm text-white/70 mb-1.5">
                Image (Optional)
              </label>
              <div className="flex gap-2">
                <input
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="Paste image URL or upload..."
                  className="flex-1 h-[46px] px-4 bg-black/40 border border-white/25 rounded-[10px] text-sm text-white outline-none focus:border-[#ca498c]/60"
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileRef.current?.click()}
                  className="h-[46px] px-3.5 bg-white/10 rounded-[10px] text-white/80 hover:bg-white/15 cursor-pointer disabled:opacity-50"
                  title="Upload image"
                >
                  {isUploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                </button>
              </div>
              {image && (
                <img
                  src={image}
                  alt="Preview"
                  className="mt-3 w-full h-[120px] object-cover rounded-[10px] border border-white/15"
                />
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={isSaving}
                className="h-[44px] px-5 rounded-[10px] border border-white/25 text-sm text-white/75 hover:border-white/50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || isUploading}
                className="h-[44px] px-6 rounded-[10px] bg-[#ca498c] text-sm font-medium text-white hover:bg-[#b83d7a] cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {isSaving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}