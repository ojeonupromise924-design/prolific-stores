'use client';

import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../store/auth-store';

import { api } from '../../../../lib/api';

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await api.get<Customer>(`/customers/${id}`, accessToken);
        if (!cancelled) setCustomer(data);
      } catch {
        if (!cancelled) setCustomer(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true };
  }, [accessToken, id]);

  if (loading) return <div className="flex min-h-screen items-center justify-center">Loading customer…</div>;
  if (!customer) return <div className="flex min-h-screen items-center justify-center">Customer not found</div>;

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <Link href="/customers" className="text-slate-600 hover:text-violet-600">← Back to Customers</Link>
      </div>

      <div className="border border-slate-200 rounded-xl p-6 bg-white shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900 mb-2">{customer.firstName} {customer.lastName}</h1>
        <p className="text-slate-500 font-mono">{customer.email}</p>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Phone</p>
            <p className="text-slate-700">{customer.phone}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Role</p>
            <p className="text-slate-700 capitalize">{customer.role}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Status</p>
            <p className={`text-sm font-medium ${customer.isActive ? 'text-green-600' : 'text-red-600'}`}>
              {customer.isActive ? 'Active' : 'Inactive'}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Joined</p>
            <p className="text-slate-700">{new Date(customer.createdAt).toLocaleDateString()}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
