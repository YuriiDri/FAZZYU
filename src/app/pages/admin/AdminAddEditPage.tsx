import { useState } from "react";
import { useNavigate } from "react-router";
import { Plus, Search } from "lucide-react";
import { useAppData, type Order } from "@/app/context/AppDataContext";

const CATALOG_STATUSES = new Set(["Available", "Preorder", "Out of Stock"]);

function getCatalogBadgeClass(status: Order["status"]): string {
  switch (status) {
    case "Available":
      return "bg-emerald-500/20 text-emerald-400";
    case "Preorder":
      return "bg-amber-500/20 text-amber-400";
    default:
      return "bg-red-500/20 text-red-400";
  }
}

export default function AdminAddEditPage() {
  const { orders } = useAppData();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // Show only catalog items (#YC-XXXX / Available / Preorder / Out of Stock), excluding #YC-CUST- orders
  const catalogItems = orders.filter((o) => {
    const isCustOrder = o.id.trim().toUpperCase().startsWith("#YC-CUST-");
    const hasRealCustomer = Boolean(
      o.customer &&
        o.customer.trim() !== "" &&
        o.customer.trim() !== "General Customer"
    );
    if (isCustOrder || hasRealCustomer) return false;
    return CATALOG_STATUSES.has(o.status);
  });

  const filteredItems = catalogItems.filter((item) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === "All" || item.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="text-white">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Product Catalog
          </h1>
          <p className="font-['Roboto',sans-serif] text-[18px] text-white/70">
            View, add, and edit product status (Available or Preorder).
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/admin/add-edit/new")}
          className="h-[52px] px-6 bg-[#ca498c] hover:bg-[#b83d7a] rounded-[14px] flex items-center gap-2 text-sm font-medium text-white transition-colors cursor-pointer"
        >
          <Plus className="w-5 h-5" />
          Add New Product
        </button>
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center gap-4 mb-6">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/50" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Product ID, Title, Category..."
            className="w-full h-[48px] pl-11 pr-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-[48px] px-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c] cursor-pointer"
        >
          <option value="All">All Status</option>
          <option value="Available">Available</option>
          <option value="Preorder">Preorder</option>
          <option value="Out of Stock">Out of Stock</option>
        </select>
      </div>

      {/* Catalog Table */}
      <div className="bg-[#140e11] border border-white/15 rounded-[16px] overflow-hidden shadow-xl">
        <div className="grid grid-cols-5 px-6 py-4 border-b border-white/10 text-xs font-medium text-white/50 uppercase tracking-wider">
          <span>Item ID</span>
          <span>Product Title</span>
          <span>Category</span>
          <span>Price</span>
          <span>Status</span>
        </div>

        {filteredItems.length === 0 ? (
          <div className="text-center py-24 text-white/40 font-['Roboto',sans-serif] text-[16px]">
            No products found. Click "Add New Product" to create one.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                onClick={() =>
                  navigate(`/admin/add-edit/${encodeURIComponent(item.id)}`)
                }
                className="grid grid-cols-5 px-6 py-4 items-center text-sm text-white/90 hover:bg-white/5 transition-colors cursor-pointer"
              >
                <span className="font-medium text-[#ca498c]">{item.id}</span>
                <span className="truncate pr-2">{item.title}</span>
                <span>{item.category}</span>
                <span className="font-medium">
                  ₱{Number(item.price || 0).toLocaleString()}
                </span>
                <span>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-medium ${getCatalogBadgeClass(
                      item.status
                    )}`}
                  >
                    {item.status}
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}