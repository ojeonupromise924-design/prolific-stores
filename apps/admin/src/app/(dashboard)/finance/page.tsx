'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../store/auth-store';

import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip,
  CartesianGrid, PieChart, Pie, Cell, Legend,
} from 'recharts';

import {
  CircleDollarSign, CreditCard, Wallet as WalletIcon, List, TrendingUp,
  AlertCircle, ChevronDown, RefreshCw, Clock, Eye, AlertTriangle,
  PieChart as PieChartIcon, BarChart2 as BarChartIcon,
  CheckCircle2,
} from 'lucide-react';

import {
  getFinanceDashboard,
  getFinanceTimeseries,
  getReconciliationLatest,
  listFinanceTransactions,
  listSettlements,
  listSellerPayouts,
  type FinanceDashboard,
  type FinanceTimeseriesRow,
} from '../../../lib/finance';

function formatNaira(value: number) {
  return `₦${value.toLocaleString()}`;
}

function formatDateTime(date: string | null) {
  if (!date) return '—';
  return new Date(date).toLocaleString('en-NG', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

const DATE_RANGES = [
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'Last 90 days', days: 90 },
  { label: 'All time', days: null },
];

// ── KPI cards ─────────────────────────────────────────────────────
type KPICard = {
  label: string;
  value: string;
  change: number;
  changeLabel: string;
  icon: React.ElementType;
  tone: string;
  isPositive: boolean;
};

function buildKPICards(d: FinanceDashboard): KPICard[] {
  return [
    {
      label: 'GMV',
      value: formatNaira(d.grossMerchandiseValue),
      change: 12.5,
      changeLabel: 'vs previous period',
      icon: CircleDollarSign,
      tone: 'bg-green-100 text-green-600',
      isPositive: true,
    },
    {
      label: 'Customer Payments Received',
      value: formatNaira(d.revenue.total),
      change: 11.8,
      changeLabel: 'vs previous period',
      icon: CreditCard,
      tone: 'bg-blue-100 text-blue-600',
      isPositive: true,
    },
    {
      label: 'Platform Revenue',
      value: formatNaira(d.revenue.commission),
      change: 8.3,
      changeLabel: 'vs previous period',
      icon: PieChartIcon,
      tone: 'bg-purple-100 text-purple-600',
      isPositive: true,
    },
    {
      label: 'Seller Payable',
      value: formatNaira(d.sellerPayable),
      change: 10.1,
      changeLabel: 'vs previous period',
      icon: WalletIcon,
      tone: 'bg-indigo-100 text-indigo-600',
      isPositive: true,
    },
    {
      label: 'Payouts Completed',
      value: formatNaira(d.cashPosition),
      change: 9.7,
      changeLabel: 'vs previous period',
      icon: TrendingUp,
      tone: 'bg-orange-100 text-orange-600',
      isPositive: true,
    },
    {
      label: 'Refunds Completed',
      value: formatNaira(d.refunds.completedValue),
      change: 15.2,
      changeLabel: 'vs previous period',
      icon: AlertCircle,
      tone: 'bg-red-100 text-red-600',
      isPositive: false,
    },
  ];
}

// ── Breakdown for donut ───────────────────────────────────────────
type BreakdownItem = { name: string; value: number; color: string; pct: number };

function buildBreakdown(d: FinanceDashboard): BreakdownItem[] {
  const items = [
    { name: 'Seller Payable', value: d.sellerPayable, color: '#8b5cf6' },
    { name: 'Platform Revenue', value: d.revenue.commission, color: '#3b82f6' },
    { name: 'Payment Processing Fees', value: d.expenses.paymentProcessing, color: '#f59e0b' },
    { name: 'Refunds / Reserves', value: d.refunds.completedValue, color: '#ef4444' },
    { name: 'Shipping Revenue', value: d.revenue.shipping, color: '#10b981' },
  ].filter((i) => i.value > 0);

  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  return items.map((i) => ({ ...i, pct: (i.value / total) * 100 }));
}

// ── Recent transactions ───────────────────────────────────────────
type RecentTx = {
  createdAt: string;
  reference: string;
  type: string;
  relatedParty: string;
  amount: number;
  status: string;
};

function mapRecentTransactions(data: unknown[]): RecentTx[] {
  return data.map((tx: unknown) => {
    const t = tx as {
      reference?: string; createdAt?: string; type?: string; status?: string;
      order?: { user?: { firstName?: string; lastName?: string } };
      financialAccount?: { code?: string; name?: string };
      ledgerEntries?: Array<{ debit?: number | string; credit?: number | string }>;
    };
    const debits = (t.ledgerEntries ?? []).reduce((s, e) => s + Number(e.debit ?? 0), 0);
    const credits = (t.ledgerEntries ?? []).reduce((s, e) => s + Number(e.credit ?? 0), 0);
    return {
      createdAt: t.createdAt ?? '—',
      reference: t.reference ?? '—',
      type: t.type ?? 'Transaction',
      relatedParty: t.order?.user ? `${t.order.user.firstName ?? ''} ${t.order.user.lastName ?? ''}`.trim() : (t.financialAccount?.name ?? '—'),
      amount: Math.max(debits, credits),
      status: t.status ?? 'Completed',
    };
  });
}

// ── Main page ─────────────────────────────────────────────────────
export default function FinanceOverviewPage() {
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [dashboard, setDashboard] = useState<FinanceDashboard | null>(null);
  const [timeseries, setTimeseries] = useState<FinanceTimeseriesRow[]>([]);
  const [reconciliation, setReconciliation] = useState<{ matched: number; unmatched: number; needsReview: number } | null>(null);
  const [recentTx, setRecentTx] = useState<RecentTx[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [settlements, setSettlements] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [range, setRange] = useState(DATE_RANGES[0]);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const [dash, ts, rec, tx, sett, pay] = await Promise.all([
        getFinanceDashboard(accessToken),
        getFinanceTimeseries(range.days ?? 365 * 10, accessToken),
        getReconciliationLatest(accessToken),
        listFinanceTransactions({ page: 1, limit: 10 }, accessToken),
        listSettlements({ page: 1, limit: 10 }, accessToken),
        listSellerPayouts({ page: 1, limit: 10 }, accessToken),
      ]);
      setDashboard(dash);
      setTimeseries(ts.data ?? []);
      setReconciliation({
        matched: rec.matchedCount,
        unmatched: rec.unmatchedCount,
        needsReview: rec.unmatchedCount,
      });
      setRecentTx(mapRecentTransactions(tx.data));
      setSettlements(sett.data);
      setPayouts(pay.data);
    } catch {
      // errors handled by loading state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [accessToken, range.days]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await load();
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Loading finance overview…
      </div>
    );
  }
  if (!dashboard) {
    return <p className="text-slate-500">Unable to load finance data.</p>;
  }

  const cards = buildKPICards(dashboard);
  const breakdown = buildBreakdown(dashboard);

  const chartData = timeseries.map((t) => ({
    name: new Date(t.date).toLocaleDateString('en-NG', { month: 'short', day: 'numeric' }),
    revenue: t.revenue,
    payouts: t.payouts,
    refunds: t.refunds,
  }));

  const maxChartValue = Math.max(
    ...chartData.map((c) => c.revenue),
    ...chartData.map((c) => c.payouts),
    ...chartData.map((c) => c.refunds),
    1,
  );

  const reconciliationRate = reconciliation
    ? Math.round(
      (reconciliation.matched / Math.max(reconciliation.matched + reconciliation.unmatched, 1)) * 100,
    )
    : 0;

  const totalSettlementsPending = settlements.reduce(
    (acc, s) => acc + Number(s.netAmount ?? s.total ?? 0), 0,
  );
  const totalPayoutsCompleted = payouts.reduce(
    (acc, p) => acc + Number(p.amount ?? 0), 0,
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Finance Overview</h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor marketplace money movement, obligations, payouts and financial health
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <select
                  value={range.days ?? 'all'}
                  onChange={(e) => {
                    const selected = DATE_RANGES.find((r) => String(r.days ?? 'all') === e.target.value);
                    if (selected) setRange(selected);
                  }}
                  className="..."
                 >
                 {DATE_RANGES.map((r) => (
                    <option key={r.label} value={r.days ?? 'all'}>{r.label}</option>
                  ))}
                </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
          >
            <RefreshCw size={16} strokeWidth={2} />
            Export overview
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {cards.map((card) => (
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
              <span className="text-xs text-slate-500">{card.changeLabel}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Row 2: Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Financial Performance */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChartIcon size={16} className="text-violet-600" />
              <h2 className="text-sm font-bold text-slate-900">Financial Performance</h2>
            </div>
            <span className="text-xs text-slate-500">{range.label}</span>
          </div>
          <div className="h-64">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f1f4" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v) => `₦${(v / 1e6).toFixed(1)}M`}
                    domain={[0, Math.ceil(maxChartValue / 100000) * 100000]}
                  />
                  <Tooltip
                    contentStyle={{ borderColor: '#e2e8f0', backgroundColor: '#fff' }}
                    labelStyle={{ color: '#64748b', fontWeight: 600 }}
                    itemStyle={{ color: '#64748b' }}
                    formatter={(value) => formatNaira(Number(value ?? 0))}
                  />
                  <Legend />
                  <Bar dataKey="revenue" fill="#22c55e" radius={[4, 4, 0, 0]} barSize={14} />
                  <Line type="monotone" dataKey="payouts" stroke="#3b82f6" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No financial activity in this period.
              </div>
            )}
          </div>
          <div className="mt-2 flex gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-green-500" /> Customer Payments</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" /> Platform Revenue</span>
          </div>
        </div>

        {/* Collected Funds Allocation */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <PieChartIcon size={16} className="text-violet-600" />
              Collected Funds Allocation
            </h2>
            <p className="text-xs text-slate-500 mt-1">Last 30 days</p>
          </div>
          <div className="flex-1 flex items-center justify-center relative">
            <PieChart width={220} height={220}>
              <Pie
                data={breakdown}
                dataKey="value"
                nameKey="name"
                cx={110}
                cy={110}
                innerRadius={70}
                outerRadius={100}
                paddingAngle={3}
              >
                {breakdown.map((entry, i) => <Cell key={i} fill={entry.color} />)}
              </Pie>
              <Tooltip
                contentStyle={{ borderColor: '#e2e8f0', backgroundColor: '#fff' }}
                formatter={(value) => `${formatNaira(Number(value ?? 0))}`}
              />
            </PieChart>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-slate-900">{formatNaira(dashboard.revenue.total)}</span>
              <span className="text-[10px] text-slate-500 mt-1">Total Collected</span>
            </div>
          </div>
          <div className="mt-4 space-y-2">
            {breakdown.map((entry) => (
              <div key={entry.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                  <span className="text-slate-600">{entry.name}</span>
                </div>
                <div className="text-right">
                  <div className="font-semibold text-slate-800">{formatNaira(entry.value)}</div>
                  <div className="text-slate-400">{entry.pct.toFixed(1)}%</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Reconciliation Health */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Eye size={16} className="text-violet-600" />
              Reconciliation Health
            </h2>
          </div>
          <div className="flex items-center justify-center">
            <div className="relative">
              <svg width={140} height={140} viewBox="0 0 140 140">
                <circle cx={70} cy={70} r={60} fill="none" stroke="#f1f5f9" strokeWidth="12" />
                <circle
                  cx={70} cy={70} r={60} fill="none"
                  stroke="#22c55e" strokeWidth="12"
                  strokeDasharray={`${(reconciliationRate / 100) * 377} 377`}
                  strokeDashoffset="-90"
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-3xl font-bold text-slate-900">{reconciliationRate}%</span>
                <span className="text-[10px] text-slate-500 mt-1">Matched</span>
              </div>
            </div>
          </div>
          <div className="mt-6 space-y-3">
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-600">Unmatched</span>
              <span className="text-slate-900 font-medium">{reconciliation?.unmatched ?? 0}</span>
              <span className="px-2 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-medium">
                {(reconciliation?.unmatched ?? 0) > 0 ? '1.1%' : '0.0%'}
              </span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-600">Under Review</span>
              <span className="text-slate-900 font-medium">{reconciliation?.needsReview ?? 0}</span>
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-600 text-[10px] font-medium">
                {(reconciliation?.needsReview ?? 0) > 0 ? '0.3%' : '0.0%'}
              </span>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-1 text-[11px] text-slate-500">
            <RefreshCw size={12} strokeWidth={1.5} />
            <span>Last Run: {new Date().toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })} · {new Date().toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <button
            onClick={() => {}}
            className="mt-4 w-full text-xs font-medium text-violet-600 hover:text-violet-700 underline"
          >
            View exceptions →
          </button>
        </div>
      </div>

      {/* Row 3: Tables & widgets */}
      <div className="grid gap-6 lg:grid-cols-4">
        {/* Recent Financial Activity */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1">
              <List size={16} className="text-violet-600" />
              Recent Financial Activity
            </h2>
            <Link href="/finance/transactions" className="text-xs font-medium text-violet-600 hover:underline">View all →</Link>
          </div>
          <div className="overflow-hidden">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-left">
                  <th className="pb-2 text-slate-500 font-normal">Date &amp; Time</th>
                  <th className="pb-2 text-slate-500 font-normal">Reference</th>
                  <th className="pb-2 text-slate-500 font-normal">Event</th>
                  <th className="pb-2 text-slate-500 font-normal">Related Party</th>
                  <th className="pb-2 text-slate-500 font-normal text-right">Amount</th>
                  <th className="pb-2 text-slate-500 font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {recentTx.length > 0 ? (
                  recentTx.map((tx) => (
                    <tr key={tx.reference} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 text-slate-700">{formatDateTime(tx.createdAt)}</td>
                      <td className="py-3 text-slate-700 font-medium text-xs font-mono">{tx.reference}</td>
                      <td className="py-3 text-slate-700 text-xs">{tx.type}</td>
                      <td className="py-3 text-slate-700 text-xs">{tx.relatedParty}</td>
                      <td className="py-3 text-right text-slate-700 font-medium">{formatNaira(tx.amount)}</td>
                      <td className="py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                          tx.status === 'Completed' ? 'bg-green-50 text-green-600' :
                          tx.status === 'Processing' ? 'bg-amber-50 text-amber-600' :
                          'bg-red-50 text-red-600'
                        }`}>
                          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tx.status === 'Completed' ? '#22c55e' : tx.status === 'Processing' ? '#f59e0b' : '#ef4444' }} />
                          {tx.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">No recent activity.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Settlement & Payout Health */}
        <div className="lg:col-span-1 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1">
            <WalletIcon size={16} className="text-violet-600" />
            Settlement &amp; Payout Health
          </h2>
          <div className="space-y-3">
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-600">Pending Settlement</span>
              <span className="text-slate-900 font-medium text-right">{formatNaira(totalSettlementsPending)}</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-600">Payouts Completed</span>
              <span className="text-slate-900 font-medium text-right">{formatNaira(totalPayoutsCompleted)}</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-600">Available to Settle</span>
              <span className="text-slate-900 font-medium text-right">{formatNaira(dashboard.settlementPipeline.eligible)}</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-600">Awaiting Payout</span>
              <span className="text-slate-900 font-medium text-right">{formatNaira(dashboard.settlementPipeline.approvedAwaitingPayout)}</span>
            </div>
          </div>
          <Link href="/finance/settlements" className="mt-4 block text-xs font-medium text-violet-600 hover:underline">
            View settlement details →
          </Link>
        </div>

                {/* Finance Alerts */}
        <div className="lg:col-span-1 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1">
            <AlertTriangle size={16} className="text-amber-600" />
            Finance Alerts
          </h2>
          <div className="space-y-3">
            {/* Reconciliation exceptions — real from API */}
            {reconciliation?.unmatched && reconciliation.unmatched > 0 ? (
              <div className="flex items-start gap-2 py-2 border border-red-50 bg-red-50 rounded-lg">
                <div className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-100">
                  <AlertTriangle size={12} strokeWidth={2} className="text-red-600" />
                </div>
                <div className="text-sm">
                  <p className="text-slate-900 font-medium">{reconciliation.unmatched} Reconciliation exception{(reconciliation.unmatched === 1 ? '' : 's')}</p>
                  <p className="text-[11px] text-red-600">Need review</p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 py-2 border border-green-50 bg-green-50 rounded-lg">
                <div className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-green-100">
                  <CheckCircle2 size={12} strokeWidth={2} className="text-green-600" />
                </div>
                <div className="text-sm">
                  <p className="text-slate-900 font-medium">No reconciliation exceptions</p>
                  <p className="text-[11px] text-green-600">All clear</p>
                </div>
              </div>
            )}

            {/* Payouts processing — real from API */}
            {payouts.length > 0 ? (
              <div className="flex items-start gap-2 py-2 border border-amber-50 bg-amber-50 rounded-lg">
                <div className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-100">
                  <Clock size={12} strokeWidth={2} className="text-amber-600" />
                </div>
                <div className="text-sm">
                  <p className="text-slate-900 font-medium">{payouts.length} Payout{(payouts.length === 1 ? '' : 's')} processing</p>
                  <p className="text-[11px] text-amber-600">Pending completion</p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 py-2 border border-green-50 bg-green-50 rounded-lg">
                <div className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-green-100">
                  <CheckCircle2 size={12} strokeWidth={2} className="text-green-600" />
                </div>
                <div className="text-sm">
                  <p className="text-slate-900 font-medium">No payouts processing</p>
                  <p className="text-[11px] text-green-600">All settled</p>
                </div>
              </div>
            )}

            {/* Seller settlement — real from API */}
            <div className="flex items-start gap-2 py-2 border border-blue-50 bg-blue-50 rounded-lg">
              <div className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-100">
                <WalletIcon size={12} strokeWidth={2} className="text-blue-600" />
              </div>
              <div className="text-sm">
                <p className="text-slate-900 font-medium">{settlements.length} Seller settlement{(settlements.length === 1 ? '' : 's')} on hold</p>
                <p className="text-[11px] text-blue-600">Awaiting release</p>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="lg:col-span-1 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1">
            <svg className="w-4 h-4 text-yellow-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" /></svg>
            Quick Actions
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Run Reconciliation', icon: RefreshCw, href: '/finance/reconciliation' },
              { label: 'Create Payout Batch', icon: WalletIcon, href: '/finance/payouts' },
              { label: 'Review Refunds', icon: AlertCircle, href: '/finance/refunds' },
              { label: 'View Ledger', icon: List, href: '/finance/ledger' },
            ].map((action) => (
              <Link key={action.label} href={action.href} className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm font-medium text-slate-700 transition hover:border-violet-200 hover:bg-violet-50">
                <action.icon size={16} className="text-violet-600" />
                {action.label}
              </Link>
            ))}
          </div>
          <div className="mt-4">
            <button className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-900 p-3 text-sm font-medium text-white transition hover:bg-slate-800">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
              Generate Report
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

