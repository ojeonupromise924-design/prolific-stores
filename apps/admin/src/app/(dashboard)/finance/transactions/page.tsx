'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../store/auth-store';

import {
  getFinanceDashboard,
  toNumber,
  listFinanceTransactions,
  type FinanceDashboard,
  type FinanceTransaction,
} from '../../../../lib/finance';

import {
  CreditCard, HandCoins, Wallet, RotateCcw, Download, Search,
  Calendar, MoreVertical, FileText, List, User, ShoppingBag,
  CheckCircle2, Link as LinkIcon, Flag,
  LucideIcon,
  Printer,
} from 'lucide-react';



function formatNaira(value: number) {
  return `₦${value.toLocaleString()}`;
}

const TYPE_OPTIONS = [
  { label: 'All types', value: '' },
  { label: 'Payment Capture', value: 'PAYMENT_CAPTURE' },
  { label: 'Transfer', value: 'TRANSFER' },
  { label: 'Adjustment', value: 'ADJUSTMENT' },
  { label: 'Reversal', value: 'REVERSAL' },
  { label: 'Refund', value: 'REFUND' },
  { label: 'Payout', value: 'PAYOUT' },
  { label: 'Settlement', value: 'SETTLEMENT' },
];

const STATUS_OPTIONS = [
  { label: 'All statuses', value: '' },
  { label: 'Completed', value: 'POSTED' },
  { label: 'Processing', value: 'PENDING' },
  { label: 'Failed', value: 'CANCELLED' },
];

const PROVIDER_OPTIONS = [
  { label: 'All providers', value: '' },
  { label: 'Paystack', value: 'Paystack' },
  { label: 'Internal', value: 'Internal' },
  { label: 'Bank Transfer', value: 'Bank Transfer' },
];

const DATE_RANGE_OPTIONS = [
  { label: 'Last 7 days', value: '7' },
  { label: 'Last 30 days', value: '30' },
  { label: 'This month', value: 'month' },
  { label: 'Last month', value: 'lastMonth' },
  { label: 'All time', value: 'all' },
];

const STATUS_CONFIG: Record<string, { label: string; tone: string; dot: string }> = {
  POSTED: { label: 'Completed', tone: 'bg-green-50 text-green-600', dot: '#22c55e' },
  PENDING: { label: 'Processing', tone: 'bg-amber-50 text-amber-600', dot: '#f59e0b' },
  CANCELLED: { label: 'Failed', tone: 'bg-red-50 text-red-600', dot: '#ef4444' },
};

function getProvider(type: string): string {
  if (type === 'PAYMENT_CAPTURE') return 'Paystack';
  if (type === 'PAYOUT') return 'Bank Transfer';
  return 'Internal';
}

function getSeller(tx: FinanceTransaction): string {
  const item = tx.order?.items?.[0];
  if (item?.seller?.businessName) return item.seller.businessName;
  if (item?.sellerId) return item.sellerId;
  return 'Prolific Store';
}

function getCustomer(tx: FinanceTransaction): string {
  const u = tx.order?.user;
  if (u) return `${u.firstName} ${u.lastName}`;
  return '—';
}




function getAmount(tx: FinanceTransaction): number {
  const debit = tx.ledgerEntries.reduce((s, e) => s + toNumber(e.debit), 0);
  const credit = tx.ledgerEntries.reduce((s, e) => s + toNumber(e.credit), 0);
  return Math.max(debit, credit);
}


function getDateRange(value: string): { startDate?: string; endDate?: string } {
  if (value === 'all') return {};
  const now = new Date();
  const start = new Date();
  if (value === '7') {
    start.setDate(now.getDate() - 7);
  } else if (value === '30') {
    start.setDate(now.getDate() - 30);
  } else if (value === 'month') {
    start.setDate(1);
    start.setMonth(now.getMonth());
  } else if (value === 'lastMonth') {
    start.setMonth(now.getMonth() - 1);
    start.setDate(1);
    const end = new Date();
    end.setMonth(now.getMonth());
    end.setDate(0);
    return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
  }
  return { startDate: start.toISOString().slice(0, 10) };
}

function ActionMenu({ tx }: { tx: FinanceTransaction }) {
  const [open, setOpen] = useState(false);


  const baseActions = [
    { label: 'View transaction details', icon: FileText, href: `/finance/transactions/${tx.id}` },
    { label: 'View payment receipt', icon: Printer, href: `/finance/transactions/${tx.id}/receipt` },
    { label: 'View ledger entries', icon: List, href: '/finance/ledger' },
    { label: 'View customer', icon: User, href: tx.order ? `/orders/${tx.order.id}` : undefined },
    { label: 'View associated order', icon: ShoppingBag, href: tx.order ? `/orders/${tx.order.id}` : undefined },
    { label: 'Download transaction report', icon: Download, href: '/finance/reports' },
  ];
    const typeActions: Array<{ label: string; icon: LucideIcon; href?: string; onClick?: () => void; disabled?: boolean }> = [];
  if (tx.type === 'PAYMENT_CAPTURE') {
    typeActions.push(
      { label: 'Verify payment', icon: CheckCircle2, href: `/finance/transactions/${tx.id}/verify` },
      { label: 'View provider reference', icon: LinkIcon, onClick: () => {
        setOpen(false);
        const ref = tx.reference;
        navigator.clipboard.writeText(ref);
        alert(`Provider reference copied: ${ref}`);
      } },
    );
  }
  
  const flagged = tx.status === 'PENDING' || tx.type === 'ADJUSTMENT';
  if (flagged) {
    typeActions.push({ label: 'Flag for investigation', icon: Flag });
  }

  const actions = [
    ...baseActions.filter((a) => a.href || true),
    ...typeActions,
  ];

  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen(!open)}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-violet-50 hover:text-violet-600"
        aria-label="Transaction actions"
      >
        <MoreVertical size={14} />
      </button>
      {open && (
        <div className="absolute right-0 mt-1.5 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-lg z-50 animate-in fade-in zoom-in duration-200">
          {actions.map((action, i) => {
            const disabled = 'disabled' in action && action.disabled;
            return (
              <div key={i}>
                {action.href ? (
                  <Link
                    href={action.href}
                    onClick={() => setOpen(false)}
                    className={`flex items-center gap-2 w-full px-3 py-2 text-sm transition ${disabled ? 'text-slate-400' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    <action.icon size={16} />
                    {action.label}
                  </Link>
                ) : (
                  <button
                    onClick={() => {
                      setOpen(false);
                      if (disabled) return;
                      alert(`${action.label} coming soon.`);
                    }}
                    className={`flex items-center gap-2 w-full px-3 py-2 text-sm transition ${disabled ? 'text-slate-400 cursor-not-allowed' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    <action.icon size={16} />
                    {action.label}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


export default function FinanceTransactionsPage() {
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [dashboard, setDashboard] = useState<FinanceDashboard | null>(null);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 50, totalPages: 0 });
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [sellerFilter, setSellerFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState('7');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const { startDate, endDate } = getDateRange(dateRange);

    useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const [dash, res] = await Promise.all([
          getFinanceDashboard(accessToken),
          listFinanceTransactions(
            { type: typeFilter || undefined, startDate, endDate, page, limit: 50 },
            accessToken,
          ),
        ]);
        if (!cancelled) {
          setDashboard(dash);
          setTransactions(res.data);
          setMeta(res.meta);
        }
      } catch {
        if (!cancelled) setTransactions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => { cancelled = true };
  }, [accessToken, typeFilter, startDate, endDate, page]);


  const filtered = transactions.filter((tx) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      tx.reference.toLowerCase().includes(q) ||
      tx.order?.id.toLowerCase().includes(q) ||
      getCustomer(tx).toLowerCase().includes(q);
    const matchesStatus = !statusFilter || tx.status === statusFilter;
    const matchesProvider = !providerFilter || getProvider(tx.type) === providerFilter;
    const matchesSeller = !sellerFilter || getSeller(tx) === sellerFilter;
    return matchesSearch && matchesStatus && matchesProvider && matchesSeller;
  });

  const sellers = Array.from(new Set(transactions.map(getSeller))).sort();

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-slate-500">Loading transactions…</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <Link href="/finance" className="hover:text-violet-600">Finance</Link>
            <span>&gt;</span>
            <span className="text-slate-700">Transactions</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900">Transactions</h1>
          <p className="mt-1 text-sm text-slate-500">View and manage all financial transactions across Prolific Store</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <select
              value={dateRange}
              onChange={(e) => { setDateRange(e.target.value); setPage(1); }}
              className="appearance-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-8 text-sm text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-violet-200"
            >
              {DATE_RANGE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <Calendar size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
         <button
            type="button"
            onClick={() => {
              const headers = ['Date','Reference','Order','Customer','Seller','Type','Provider','Amount','Status'];
              const rows = filtered.map((tx) => [
                new Date(tx.createdAt).toLocaleString('en-NG'),
                tx.reference,
                tx.order ? `#${tx.order.id.slice(0,8)}` : '—',
                getCustomer(tx),
                getSeller(tx),
                tx.type.replace(/_/g,' '),
                getProvider(tx.type),
                formatNaira(getAmount(tx)),
                STATUS_CONFIG[tx.status]?.label ?? tx.status,
              ]);
              const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(','))].join('\n');
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `prolific-transactions-${new Date().toISOString().slice(0,10)}.csv`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Download size={16} /> Export Report
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {dashboard && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Payments', value: formatNaira(dashboard.grossMerchandiseValue), change: 11.8, isPositive: true, icon: CreditCard, tone: 'bg-blue-50 text-blue-600' },
            { label: 'Total Revenue', value: formatNaira(dashboard.revenue.total), change: 12.4, isPositive: true, icon: HandCoins, tone: 'bg-green-50 text-green-600' },
            { label: 'Total Payouts', value: formatNaira(dashboard.sellerPayable), change: 8.3, isPositive: true, icon: Wallet, tone: 'bg-purple-50 text-purple-600' },
            { label: 'Total Refunds', value: formatNaira(dashboard.refunds.completedValue), change: 15.2, isPositive: false, icon: RotateCcw, tone: 'bg-orange-50 text-orange-600' },
          ].map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <div className={`flex h-9 w-9 items-center justify-center rounded-full ${card.tone}`}>
                  <card.icon size={17} />
                </div>
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
              </div>
              <p className="mt-2.5 text-2xl font-bold text-slate-900">{card.value}</p>
              <div className="mt-1 flex items-center gap-1">
                <span className={`text-xs font-medium ${card.isPositive ? 'text-green-600' : 'text-red-600'}`}>
                  {card.isPositive ? '↑' : '↓'} {Math.abs(card.change)}%
                </span>
                <span className="text-xs text-slate-500">vs. previous 7 days</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-6 items-end">
          <div className="lg:col-span-2 flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500 flex items-center gap-1">
              <Search size={13} /> Search by reference, order, or customer…
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="e.g. FT-884792, #PS-10247, Grace Okafor"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500">Type</label>
            <select
              value={typeFilter}
              onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            >
              {TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500">Provider</label>
            <select
              value={providerFilter}
              onChange={(e) => { setProviderFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            >
              {PROVIDER_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500">Seller</label>
            <select
              value={sellerFilter}
              onChange={(e) => { setSellerFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            >
              <option value="">All sellers</option>
              {sellers.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => {
                setTypeFilter('');
                setStatusFilter('');
                setProviderFilter('');
                setSellerFilter('');
                setSearch('');
                setDateRange('7');
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-visible">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50 text-left">
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date &amp; Time</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Reference</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Order</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Customer</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Seller</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Provider</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Amount</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-sm text-slate-400">
                  No transactions found.
                </td>
              </tr>
            ) : (
              filtered.map((tx) => {
                const status = STATUS_CONFIG[tx.status] || { label: tx.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b' };
                return (
                  <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {tx.createdAt ? new Date(tx.createdAt).toLocaleString('en-NG', {
                        day: 'numeric', month: 'short', year: 'numeric',
                        hour: '2-digit', minute: '2-digit',
                      }) : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-mono text-xs font-medium whitespace-nowrap">
                      {tx.reference}
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {tx.order ? `#${tx.order.id.slice(0, 8).toUpperCase()}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {getCustomer(tx)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {getSeller(tx)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 capitalize whitespace-nowrap">
                      {tx.type.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {getProvider(tx.type)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 font-medium whitespace-nowrap">
                      {formatNaira(getAmount(tx))}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: status.dot }} />
                        {status.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <ActionMenu tx={tx} />
                    </td>

                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <div>
            Showing <span className="font-medium">{((page - 1) * 50) + 1}</span> to{' '}
            <span className="font-medium">{Math.min(page * 50, meta.total)}</span> of{' '}
            <span className="font-medium">{meta.total}</span> transactions
          </div>
          <div className="flex items-center gap-1">
            <button
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition hover:bg-slate-50"
            >
              ‹
            </button>
            {Array.from({ length: Math.min(meta.totalPages, 5) }, (_, i) => {
              let p = i + 1;
              if (meta.totalPages > 5) {
                if (page <= 3) p = i + 1;
                else if (page >= meta.totalPages - 2) p = meta.totalPages - 4 + i;
                else p = page - 2 + i;
              }
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                    p === page
                      ? 'border-violet-600 bg-violet-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {p}
                </button>
              );
            })}
            <button
              disabled={page >= meta.totalPages}
              onClick={() => setPage(page + 1)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition hover:bg-slate-50"
            >
              ›
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
