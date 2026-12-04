import { useState } from "react";
import { useNavigate } from "react-router";
import { Search, Trash2, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import {
  useAppData,
  supabase,
  type Order,
} from "@/app/context/AppDataContext";

const CATALOG_ONLY_STATUSES = new Set(["Available", "Preorder", "Out of Stock"]);

function getOrderBadgeClass(status: Order["status"]): string {
  switch (status) {
    case "Delivered":
    case "Paid":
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

export default function AdminOrderListPage() {
  const { orders, deleteOrder } = useAppData();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [paymentFilter, setPaymentFilter] = useState("All");

  // Delete Confirmation Modal State
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const customerOrders = orders.filter((o) => {
    const isCustId = o.id.trim().toUpperCase().startsWith("#YC-CUST-");
    const hasRealCustomer = Boolean(
      o.customer &&
        o.customer.trim() &&
        o.customer.trim() !== "General Customer"
    );
    if (isCustId || hasRealCustomer) return true;
    return !CATALOG_ONLY_STATUSES.has(o.status);
  });

  const filteredOrders = customerOrders.filter((o) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      o.title.toLowerCase().includes(q) ||
      o.customer?.toLowerCase().includes(q) ||
      o.id.toLowerCase().includes(q) ||
      o.zoneName?.toLowerCase().includes(q) ||
      o.customerPhone?.toLowerCase().includes(q);

    const normalizedStatus = o.status === "Paid" ? "Delivered" : o.status;
    const matchesStatus =
      statusFilter === "All" || normalizedStatus === statusFilter;

    const matchesPayment =
      paymentFilter === "All" || o.payment === paymentFilter;

    return matchesSearch && matchesStatus && matchesPayment;
  });

  async function handleConfirmDeleteOrder() {
    if (!orderToDelete) return;
    const targetId = orderToDelete.id;

    setIsDeleting(true);
    try {
      // Clean up child line items first in case FK constraints are RESTRICT
      await supabase
        .from("order_item_material")
        .delete()
        .eq("order_id", targetId);

      await supabase.from("order_item").delete().eq("order_id", targetId);

      // Remove order via AppDataContext so both Supabase and global state update
      await deleteOrder(targetId);

      toast.success(`Order ${targetId} permanently deleted.`);
      setOrderToDelete(null);
    } catch (err: any) {
      console.error("Failed to delete order:", err);
      toast.error(err?.message || "Failed to delete order.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="text-white">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="font-['Crimson_Text',serif] text-[56px] text-white leading-tight">
            Order List
          </h1>
          <p className="font-['Roboto',sans-serif] text-[18px] text-white/70">
            Manage and track all customer orders across Pending, Processing, Out for Delivery, Delivered, and Cancelled stages.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 mb-6">
        <div className="relative flex-1 min-w-[280px]">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/50" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order ID, Customer, Zone, Phone..."
            className="w-full h-[48px] pl-11 pr-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-[48px] px-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c] cursor-pointer"
        >
          <option value="All">All Status</option>
          <option value="Pending">Pending</option>
          <option value="Processing">Processing</option>
          <option value="Out for Delivery">Out for Delivery</option>
          <option value="Delivered">Delivered</option>
          <option value="Cancelled">Cancelled</option>
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="h-[48px] px-4 bg-[#140e11] border border-white/20 rounded-[12px] text-sm text-white outline-none focus:border-[#ca498c] cursor-pointer"
        >
          <option value="All">All Payment</option>
          <option value="GCASH">GCASH</option>
          <option value="CASH">CASH</option>
        </select>
      </div>

      <div className="bg-[#140e11] border border-white/15 rounded-[16px] overflow-hidden shadow-xl">
        <div className="grid grid-cols-8 px-6 py-4 border-b border-white/10 text-xs font-medium text-white/50 uppercase tracking-wider">
          <span>Order ID</span>
          <span>Customer</span>
          <span>Arrangement</span>
          <span>Price</span>
          <span>Payment</span>
          <span>Date</span>
          <span className="text-right">Status</span>
          <span className="text-right">Actions</span>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="text-center py-24 text-white/40 font-['Roboto',sans-serif] text-[16px]">
            No customer orders found.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {filteredOrders.map((order) => {
              const displayStatus =
                order.status === "Paid" ? "Delivered" : order.status;
              const isPaid =
                order.paymentStatus === "Paid" || order.status === "Paid";

              return (
                <div
                  key={order.id}
                  onClick={() =>
                    navigate(
                      `/admin/order-list/${encodeURIComponent(order.id)}`
                    )
                  }
                  className="grid grid-cols-8 px-6 py-4 items-center text-sm text-white/90 hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <span className="font-medium text-[#ca498c]">{order.id}</span>
                  <div className="pr-2">
                    <p className="truncate">{order.customer || "Guest Customer"}</p>
                    {order.zoneName && (
                      <p className="text-[11px] text-white/45 truncate">
                        {order.zoneName}
                        {order.isFreeDelivery ? " • Free Del." : ""}
                      </p>
                    )}
                  </div>
                  <div className="pr-2">
                    <p className="truncate">{order.title}</p>
                    <p className="text-[11px] text-white/45">{order.category}</p>
                  </div>
                  <span className="font-medium">
                    ₱{Number(order.price || 0).toLocaleString()}
                  </span>
                  <div>
                    <span>{order.payment || "GCASH"}</span>
                    <span
                      className={`block text-[11px] font-medium ${
                        isPaid ? "text-emerald-400" : "text-white/45"
                      }`}
                    >
                      {isPaid ? "Paid" : "Unpaid"}
                    </span>
                  </div>
                  <span>{order.paymentDate || "N/A"}</span>
                  <div className="flex justify-end">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${getOrderBadgeClass(
                        displayStatus
                      )}`}
                    >
                      {displayStatus}
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      title="Delete Order"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOrderToDelete(order);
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

      {/* Permanent Delete Order Confirmation Modal */}
      {orderToDelete && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          onClick={() => !isDeleting && setOrderToDelete(null)}
        >
          <div
            className="bg-[#140e11] border border-red-500/40 rounded-[16px] p-6 w-full max-w-[440px] flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-['Crimson_Text',serif] text-[28px] text-white leading-tight">
                Delete Order {orderToDelete.id}?
              </h3>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setOrderToDelete(null)}
                className="text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-white/75 leading-relaxed">
              This will permanently remove order{" "}
              <span className="font-semibold text-[#ca498c]">
                {orderToDelete.id}
              </span>{" "}
              for{" "}
              <span className="font-semibold text-white">
                {orderToDelete.customer || "Guest Customer"}
              </span>{" "}
              ({orderToDelete.title}) from Supabase. This action cannot be
              undone.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setOrderToDelete(null)}
                className="h-[42px] px-4 rounded-[10px] border border-white/25 text-sm text-white/80 hover:border-white/50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDeleteOrder}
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