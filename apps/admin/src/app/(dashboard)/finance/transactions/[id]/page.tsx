'use client';

import { useEffect, useState, use } from 'react';

import Link from 'next/link';
import { useAuthStore } from '../../../../../store/auth-store';

import {
  getFinanceTransaction,
  toNumber,
  type FinanceTransaction,
} from '../../../../../lib/finance';


import { ArrowLeft, FileText, ShoppingBag } from 'lucide-react';


function formatNaira(value: number) {
  return `₦${value.toLocaleString()}`;
}



const STATUS_CONFIG: Record<string, { label: string; tone: string; dot: string }> = {
  POSTED: { label: 'Completed', tone: 'bg-green-50 text-green-600', dot: '#22c55e' },
  PENDING: { label: 'Processing', tone: 'bg-amber-50 text-amber-600', dot: '#f59e0b' },
  CANCELLED: { label: 'Failed', tone: 'bg-red-50 text-red-600', dot: '#ef4444' },
};

export default function TransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [tx, setTx] = useState<FinanceTransaction | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getFinanceTransaction(id, accessToken);
        if (!cancelled) setTx(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load transaction');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true };
  }, [accessToken, id]);

  const totalDebit = (t: FinanceTransaction) =>
  t.ledgerEntries.reduce((s, e) => s + toNumber(e.debit), 0);
const totalCredit = (t: FinanceTransaction) =>
  t.ledgerEntries.reduce((s, e) => s + toNumber(e.credit), 0);


  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Loading transaction…
      </div>
    );
  }

  if (error || !tx) {
    return (
      <div className="space-y-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Transaction not found</h1>
            <p className="mt-1 text-sm text-red-600">{error || 'Transaction not found'}</p>
          </div>
          <Link
            href="/finance/transactions"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft size={16} /> Back to Transactions
          </Link>
        </div>
      </div>
    );
  }

  const status = STATUS_CONFIG[tx.status] || { label: tx.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b' };
  const balanced = Math.abs(totalDebit(tx) - totalCredit(tx)) < 0.01;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <Link href="/finance" className="hover:text-violet-600">Finance</Link>
            <span>&gt;</span>
            <Link href="/finance/transactions" className="hover:text-violet-600">Transactions</Link>
            <span>&gt;</span>
            <span className="text-slate-700">Detail</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900">Transaction Detail</h1>
          <p className="mt-1 text-sm text-slate-500 font-mono">{tx.reference}</p>
        </div>
        <Link
          href="/finance/transactions"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          <ArrowLeft size={16} /> Back to Transactions
        </Link>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Type', value: tx.type.replace(/_/g, ' '), tone: 'bg-blue-50 text-blue-700', icon: FileText },
          { label: 'Status', value: status.label, tone: status.tone, icon: FileText },
          { label: 'Posted', value: tx.postedAt ? new Date(tx.postedAt).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '—', tone: 'bg-amber-50 text-amber-700', icon: FileText },
          { label: 'Order', value: tx.order ? `#${tx.order.id.slice(0, 8).toUpperCase()}` : '—', tone: 'bg-purple-50 text-purple-700', icon: ShoppingBag },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className={`flex h-9 w-9 items-center justify-center rounded-full ${card.tone}`}>
                <card.icon size={17} />
              </div>
              <span className="text-xs font-medium text-slate-500">{card.label}</span>
            </div>
            <p className="mt-2.5 text-sm font-medium text-slate-900">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Description */}
      {tx.description && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] uppercase tracking-wider text-slate-400">Description</p>
          <p className="mt-1 text-sm text-slate-700">{tx.description}</p>
        </div>
      )}

      {/* Double-entry lines */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">Double-Entry Lines</h2>
          <p className="text-xs text-slate-500">
            {tx.ledgerEntries.length} line{tx.ledgerEntries.length !== 1 ? 's' : ''} ·{' '}
            {balanced ? '✓ Balanced' : '✗ Unbalanced'}
          </p>
        </div>
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50 text-left">
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">#</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Account</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Memo</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Debit</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tx.ledgerEntries.map((entry) => (
              <tr key={entry.lineNumber} className="hover:bg-slate-50">
                <td className="px-4 py-2 text-slate-400">{entry.lineNumber}</td>
                <td className="px-4 py-2">
                  <div className="text-slate-700 font-medium">{entry.accountCode}</div>
                  <div className="text-xs text-slate-500">{entry.accountName}</div>
                </td>
                <td className="px-4 py-2 text-slate-500 text-xs">{entry.memo || '—'}</td>
                <td className="px-4 py-2 text-right text-slate-700 font-medium">
                  {toNumber(entry.debit) > 0 ? formatNaira(toNumber(entry.debit)) : '—'}
                </td>
                <td className="px-4 py-2 text-right text-slate-700 font-medium">
                  {toNumber(entry.credit) > 0 ? formatNaira(toNumber(entry.credit)) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
              <td colSpan={3} className="px-4 py-2 text-right pr-6">Total</td>
              <td className="px-4 py-2 text-right">{formatNaira(totalDebit(tx))}</td>
              <td className="px-4 py-2 text-right">{formatNaira(totalCredit(tx))}</td>

            </tr>
          </tfoot>
        </table>
        {!balanced && (
          <p className="px-5 py-3 text-xs text-red-600 font-medium border-t border-slate-100">
            ⚠ This transaction is unbalanced — debits do not equal credits.
          </p>
        )}
      </div>
    </div>
  );
}
