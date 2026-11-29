'use client';

import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../store/auth-store';

import { api } from '../../../../lib/api';

function formatNaira(value: number) {
  return `₦${value.toLocaleString()}`;
}

interface Order {
  id: string;
  status: string;
  total: number;
  fullName: string;
  phone: string;
  addressLine1: string;
  city: string;
  state: string;
  createdAt: string;
  userId: string;
  items?: Array<{ productName: string; quantity: number; unitPrice: number }>;
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await api.get<Order>(`/orders/${id}`, accessToken);
        if (!cancelled) setOrder(data);
      } catch {
        if (!cancelled) setOrder(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true };
  }, [accessToken, id]);

  if (loading) return <div className="flex min-h-screen items-center justify-center">Loading order…</div>;
  if (!order) return <div className="flex min-h-screen items-center justify-center">Order not found</div>;

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <Link href="/orders" className="text-slate-600 hover:text-violet-600">← Back to Orders</Link>
      </div>

      <div className="border border-slate-200 rounded-xl p-6 bg-white shadow-sm">
        <div className="flex justify-between items-start mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 mb-2">Order #{order.id.slice(0, 8).toUpperCase()}</h1>
            <p className="text-slate-500">{order.fullName}</p>
          </div>
          <span className={`text-xs font-medium ${order.status === 'DELIVERED' ? 'text-green-600 bg-green-50' : order.status === 'CANCELLED' ? 'text-red-600 bg-red-50' : 'text-amber-600 bg-amber-50'} px-2 py-1 rounded capitalize`}>
            {order.status}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Total</p>
            <p className="text-xl font-bold text-slate-900">{formatNaira(order.total)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Date</p>
            <p className="text-slate-700">{new Date(order.createdAt).toLocaleDateString()}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Phone</p>
            <p className="text-slate-700">{order.phone}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Location</p>
            <p className="text-slate-700">{order.city}, {order.state}</p>
          </div>
        </div>

        <div className="mb-6">
          <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-2">Address</p>
          <p className="text-slate-700">{order.addressLine1}, {order.city}, {order.state}</p>
        </div>

        {order.items && order.items.length > 0 && (
          <div>
            <h2 className="text-sm font-bold text-slate-900 mb-3">Items</h2>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-left">
                  <th className="px-4 py-2 text-slate-500 font-semibold text-xs">Product</th>
                  <th className="px-4 py-2 text-slate-500 font-semibold text-xs text-right">Qty</th>
                  <th className="px-4 py-2 text-slate-500 font-semibold text-xs text-right">Unit Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.items.map((item) => (
                  <tr key={item.productName}>
                    <td className="px-4 py-2 text-slate-700">{item.productName}</td>
                    <td className="px-4 py-2 text-right text-slate-700">{item.quantity}</td>
                    <td className="px-4 py-2 text-right text-slate-700">{formatNaira(item.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
