'use client';

import { useEffect, useState } from 'react';
import { useAuthStore } from '../../../store/auth-store';
import { getAdminOrders, updateAdminOrderStatus } from '../../../lib/admin';
import type { Order, OrderStatus } from '../../../lib/orders';

function formatNaira(value: string) {
  return `₦${Number(value).toLocaleString()}`;
}

const STATUS_OPTIONS: OrderStatus[] = ['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'FAILED'];
const EDITABLE_STATUSES = ['PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

export default function AdminOrdersPage() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
    useEffect(() => {
    if (!accessToken) return;

    getAdminOrders({ status: filter || undefined }, accessToken)
      .then((res) => {
        setOrders(res.data);
        setLoading(false);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load orders');
        setLoading(false);
      });
  }, [accessToken, filter]);

  async function handleStatusChange(orderId: string, status: string) {
    const updated = await updateAdminOrderStatus(orderId, status, accessToken);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-violet-600" />
          <p className="text-sm">Loading orders…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
        <p className="text-sm font-medium text-red-800">Failed to load orders</p>
        <p className="mt-1 text-xs text-red-600">{error}</p>
        <button
          onClick={() => setError(null)}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-light text-ink">Orders</h1>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-line px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {orders.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-line bg-white p-12 text-center">
          <p className="text-sm text-ink/50">No orders found</p>
        </div>
      ) : (
      <div className="mt-6 overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink/40">
              <th className="p-4">Order</th>
              <th className="p-4">Customer</th>
              <th className="p-4">Total</th>
              <th className="p-4">Status</th>
              <th className="p-4">Update</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id} className="border-b border-line last:border-0">
                <td className="p-4">#{order.id.slice(0, 8).toUpperCase()}</td>
                <td className="p-4">{order.fullName}</td>
                <td className="p-4 font-medium">{formatNaira(order.total)}</td>
                <td className="p-4">{order.status}</td>
                <td className="p-4">
                  {EDITABLE_STATUSES.includes(order.status) || order.status === 'PAID' ? (
                    <select
                      defaultValue=""
                      onChange={(e) => e.target.value && handleStatusChange(order.id, e.target.value)}
                      className="rounded-lg border border-line px-2 py-1.5 text-xs"
                    >
                      <option value="" disabled>Change to...</option>
                      {EDITABLE_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-ink/30">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
