'use client';

import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../../../store/auth-store';

import { getFinanceTransaction, type FinanceTransaction } from '../../../../../../lib/finance';

import { Printer } from 'lucide-react';


function formatNaira(value: number) {
  return `₦${value.toLocaleString()}`;
}

export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [tx, setTx] = useState<FinanceTransaction | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getFinanceTransaction(id, accessToken);
        if (!cancelled) setTx(data);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true };
  }, [accessToken, id]);

  const totalDebit = (t: FinanceTransaction) =>
    t.ledgerEntries.reduce((s, e) => s + Number(e.debit ?? 0), 0);

  if (loading) return <div className="flex min-h-screen items-center justify-center">Loading receipt…</div>;
  if (!tx) return <div className="flex min-h-screen items-center justify-center">Receipt not found</div>;

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <Link href="/finance/transactions" className="text-slate-600 hover:text-violet-600">
          ← Back to Transactions
        </Link>
        <button onClick={() => window.print()} className="flex items-center gap-2 text-sm font-medium text-violet-600">
          <Printer size={16} /> Print receipt
        </button>
      </div>

      <div className="border border-slate-200 rounded-xl p-6 bg-white shadow-sm">
        <div className="flex justify-between items-start mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Payment Receipt</h1>
            <p className="text-slate-500 font-mono">{tx.reference}</p>
          </div>
          <span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded">Paid</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Amount</p>
            <p className="text-xl font-bold text-slate-900">{formatNaira(totalDebit(tx))}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Date</p>
            <p className="text-slate-700">{tx.createdAt ? new Date(tx.createdAt).toLocaleDateString() : '—'}</p>
          </div>
        </div>

        <table className="w-full text-sm border-collapse mb-6">
          <thead>
            <tr className="border-b border-slate-100 text-left">
              <th className="px-4 py-2 text-slate-500 font-semibold text-xs">Description</th>
              <th className="px-4 py-2 text-right text-slate-500 font-semibold text-xs">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tx.ledgerEntries.map((entry) => (
              <tr key={entry.lineNumber}>
                <td className="px-4 py-2 text-slate-700">{entry.accountName}</td>
                <td className="px-4 py-2 text-right text-slate-700">
                  {Number(entry.credit ?? 0) > 0 ? formatNaira(Number(entry.credit)) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
