'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../store/auth-store';
import { listAuditLogs } from '../../../../lib/finance';

import {
  getTrialBalance,
  getFinanceTransaction,
  listFinanceTransactions,
  toNumber,
  type TrialBalanceRow,
  type FinanceTransaction,
  type FinanceTransactionsResponse,
} from '../../../../lib/finance';

import {
  Search, Calendar, FileText, Eye, X,
  MoreVertical, Download, Landmark, Scale, FileBarChart,
  TrendingUp, TrendingDown, CheckCircle, AlertTriangle,
} from 'lucide-react';

function formatNaira(value: number) {
  return `₦${value.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const STATUS_CONFIG: Record<string, { label: string; tone: string; dot: string }> = {
  POSTED: { label: 'Posted', tone: 'bg-green-50 text-green-600', dot: '#22c55e' },
  PENDING: { label: 'Pending', tone: 'bg-amber-50 text-amber-600', dot: '#f59e0b' },
  CANCELLED: { label: 'Cancelled', tone: 'bg-red-50 text-red-600', dot: '#ef4444' },
};

interface LedgerEntryRow {
  id: string;
  lineNumber: number;
  accountCode: string;
  accountName: string;
  accountType: string;
  memo?: string;
  debit: number;
  credit: number;
  balance: number;
  date: string;
  reference: string;
  transactionId: string;
  transactionType: string;
  transactionStatus: string;
  description?: string;
}

function flattenEntries(transactions: FinanceTransaction[]): LedgerEntryRow[] {
  const rows: LedgerEntryRow[] = [];
  for (const tx of transactions) {
    for (const entry of tx.ledgerEntries) {
      rows.push({
  id: entry.financialAccount?.code ?? entry.accountCode,
  lineNumber: entry.lineNumber,
  accountCode: entry.financialAccount?.code ?? entry.accountCode,   // ← use nested
  accountName: entry.financialAccount?.name ?? entry.accountName,    // ← use nested
  accountType: entry.financialAccount?.type ?? 'ASSET',
  memo: entry.memo,
  debit: toNumber(entry.debit),
  credit: toNumber(entry.credit),
  balance: 0,
  date: tx.createdAt,
  reference: tx.reference,
  transactionId: tx.id,
  transactionType: tx.type,
  transactionStatus: tx.status,
  description: tx.description,
   });
   }
  }
  return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

function computeRunningBalance(rows: LedgerEntryRow[]): LedgerEntryRow[] {
  let balance = 0;
  return rows.map((r) => {
    balance += r.debit - r.credit;
    return { ...r, balance };
  });
}

export default function LedgerPage() {
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [trialBalance, setTrialBalance] = useState<TrialBalanceRow[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<LedgerEntryRow | null>(null);
  const [selectedTx, setSelectedTx] = useState<FinanceTransaction | null>(null);
  const [auditLogs] = useState<Array<{ action?: string; actor?: string; createdAt?: string; details?: Record<string, unknown> }>>([]);
  const [auditOpen, setAuditOpen] = useState(false);
  const [discrepancyEntry, setDiscrepancyEntry] = useState<LedgerEntryRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateRange, setDateRange] = useState('30');

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getTrialBalance(accessToken)
        .then((rows) => { if (!cancelled) setTrialBalance(rows); })
        .catch(() => {}),
      listFinanceTransactions({ page: 1, limit: 100 }, accessToken)
        .then((res: FinanceTransactionsResponse) => { if (!cancelled) setTransactions(res.data ?? []); })
        .catch(() => {}),
    ]).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true };
  }, [accessToken]);

  const entries = computeRunningBalance(flattenEntries(transactions));
  const rangeStart = dateRange === 'all' ? null : new Date();
if (rangeStart && dateRange !== 'all') {
  if (dateRange === '7') rangeStart.setDate(rangeStart.getDate() - 7);
  else if (dateRange === '30') rangeStart.setDate(rangeStart.getDate() - 30);
  else if (dateRange === '90') rangeStart.setDate(rangeStart.getDate() - 90);
}
const filteredByDate = dateRange === 'all'
  ? entries
  : entries.filter((e) => rangeStart && new Date(e.date) >= rangeStart);

  const filtered = filteredByDate.filter((entry) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (entry.reference ?? '').toLowerCase().includes(q) ||
      (entry.accountCode ?? '').toLowerCase().includes(q) ||
      (entry.accountName ?? '').toLowerCase().includes(q) ||
      (entry.memo ?? '').toLowerCase().includes(q);
    const matchesAccount = !accountFilter || entry.accountCode === accountFilter;
    const matchesType = !typeFilter || (typeFilter === 'DEBIT' ? entry.debit > 0 : entry.credit > 0);
    const matchesStatus = !statusFilter || entry.transactionStatus === statusFilter;
    return matchesSearch && matchesAccount && matchesType && matchesStatus;
  });

  const accountCodes = Array.from(new Set(entries.map((e) => e.accountCode))).sort();

  const totalDebits = entries.reduce((s, e) => s + e.debit, 0);
  const totalCredits = entries.reduce((s, e) => s + e.credit, 0);
  const netBalance = totalDebits - totalCredits;
  const balanced = Math.abs(netBalance) < 0.02;

  const openEntryDetail = async (entry: LedgerEntryRow) => {
    setDetailLoading(true);
    try {
      const full = await getFinanceTransaction(entry.transactionId, accessToken);
      setSelectedTx(full);
      setSelectedEntry(entry);
    } catch {
      setSelectedEntry(entry);
      setSelectedTx(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => { setSelectedEntry(null); setSelectedTx(null); };

 

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-slate-500">Loading ledger…</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <Link href="/finance" className="hover:text-violet-600">Finance</Link>
            <span>&gt;</span>
            <span className="text-slate-700">Ledger</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900">General Ledger</h1>
          <p className="mt-1 text-sm text-slate-500">
            Complete record of all financial transactions and account activity
          </p>
        </div>
        <div className="flex items-center gap-2">
                    <div className="relative">
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              className="appearance-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-8 text-sm text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-violet-200"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="all">All time</option>
            </select>
            <Calendar size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
          <button
            type="button"
            onClick={() => alert('Export functionality coming soon.')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Download size={16} /> Export Ledger
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total Debits', value: formatNaira(totalDebits), change: 8.2, isPositive: true, icon: TrendingUp, tone: 'bg-blue-50 text-blue-700' },
          { label: 'Total Credits', value: formatNaira(totalCredits), change: 8.2, isPositive: true, icon: TrendingDown, tone: 'bg-green-50 text-green-700' },
          { label: 'Balance (Net)', value: formatNaira(Math.abs(netBalance)), change: 0, isPositive: balanced, icon: Scale, tone: balanced ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700' },
          { label: 'Total Transactions', value: String(transactions.length), change: 12.5, isPositive: true, icon: FileBarChart, tone: 'bg-purple-50 text-purple-700' },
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Filter Bar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5 items-end">
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500 flex items-center gap-1">
                  <Search size={13} /> Search by reference, account…
                </label>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Reference, account, or memo…"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500">Account</label>
                <select
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                >
                  <option value="">All accounts</option>
                  {accountCodes.map((code) => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500">Type</label>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                >
                  <option value="">All types</option>
                  <option value="DEBIT">Debit</option>
                  <option value="CREDIT">Credit</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                >
                  <option value="">All statuses</option>
                  <option value="POSTED">Posted</option>
                  <option value="PENDING">Pending</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setSearch(''); setAccountFilter(''); setTypeFilter(''); setStatusFilter(''); }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {}}
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700"
              >
                Apply Filters
              </button>
            </div>
          </div>

          {/* Ledger Entries Table */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Ledger Entries</h2>
                <p className="text-xs text-slate-500">
                  {filtered.length} entr{filtered.length !== 1 ? 'ies' : 'y'} · click any row to inspect detail
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-250">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date &amp; Time</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Reference</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Account</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Description</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Debit (₦)</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Credit (₦)</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Balance (₦)</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center text-sm text-slate-400">
                        No ledger entries match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((entry) => {
                      const status = STATUS_CONFIG[entry.transactionStatus] || { label: entry.transactionStatus, tone: 'bg-slate-50 text-slate-600', dot: '#64748b' };
                      return (
                        <tr key={entry.transactionId + '-' + entry.lineNumber} className="hover:bg-slate-50 transition-colors">

                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {entry.date ? new Date(entry.date).toLocaleString('en-NG', {
                              day: 'numeric', month: 'short', year: 'numeric',
                              hour: '2-digit', minute: '2-digit',
                            }) : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700 font-mono text-xs font-medium whitespace-nowrap">
                            {entry.reference}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                              entry.debit > 0 ? 'bg-blue-50 text-blue-600' : 'bg-green-50 text-green-600'
                            }`}>
                              {entry.debit > 0 ? 'Debit' : 'Credit'}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="text-slate-700 font-medium">{entry.accountCode}</div>
                            <div className="text-xs text-slate-500">{entry.accountName}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">
                            {entry.memo || entry.description || '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-medium whitespace-nowrap">
                            {entry.debit > 0 ? formatNaira(entry.debit) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-medium whitespace-nowrap">
                            {entry.credit > 0 ? formatNaira(entry.credit) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-medium whitespace-nowrap">
                            {formatNaira(entry.balance)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: status.dot }} />
                              {status.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <EntryActionMenu entry={entry} onOpenDetail={openEntryDetail} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filtered.length > 0 && (
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <td colSpan={5} className="px-4 py-3 text-right pr-6">Total</td>
                      <td className="px-4 py-3 text-right">{formatNaira(totalDebits)}</td>
                      <td className="px-4 py-3 text-right">{formatNaira(totalCredits)}</td>
                      <td className="px-4 py-3 text-right">{formatNaira(netBalance)}</td>
                      <td colSpan={2} className="px-4 py-3"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Ledger Summary */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Ledger Summary</h2>
            <div className="space-y-2.5">
              {[
                { label: 'Opening Balance', value: formatNaira(0) },
                { label: 'Total Debits', value: formatNaira(totalDebits) },
                { label: 'Total Credits', value: formatNaira(totalCredits) },
                { label: 'Closing Balance', value: formatNaira(netBalance) },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">{row.label}</span>
                  <span className="font-medium text-slate-900">{row.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Account Balances */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">Account Balances</h2>
              <Link href="/finance/ledger" className="text-xs text-violet-600 hover:underline">View all →</Link>
            </div>
            <div className="space-y-2.5">
              {trialBalance.slice(0, 6).map((row) => (
                <div key={row.code} className="flex items-center justify-between text-sm">
                  <div>
                    <span className="text-slate-700 font-medium">{row.code}</span>
                    <span className="ml-2 text-xs text-slate-500">{row.name}</span>
                  </div>
                  <span className="font-medium text-slate-900">
                    {formatNaira(Math.abs(toNumber(row.balance)))}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Ledger Balanced indicator */}
          <div className={`rounded-xl border p-4 shadow-sm ${balanced ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
            <div className="flex items-center gap-2">
              {balanced ? (
                <CheckCircle size={18} className="text-green-600" />
              ) : (
                <AlertTriangle size={18} className="text-red-600" />
              )}
              <div>
                <p className={`text-sm font-bold ${balanced ? 'text-green-700' : 'text-red-700'}`}>
                  Ledger {balanced ? 'Balanced' : 'Unbalanced'}
                </p>
                <p className="text-xs text-slate-500">
                  Total debits equal total credits
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Detail modal */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={closeDetail}
          />
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Ledger Entry Detail</h3>
                <p className="text-xs text-slate-500 font-mono">{selectedEntry.reference}</p>
              </div>
              <button
                onClick={closeDetail}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              {detailLoading ? (
                <div className="py-8 text-center text-sm text-slate-400">Loading…</div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Account</p>
                      <p className="mt-1 text-sm font-medium text-slate-700">{selectedEntry.accountCode}</p>
                      <p className="text-xs text-slate-500">{selectedEntry.accountName}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Type</p>
                      <p className="mt-1 text-sm font-medium text-slate-700 capitalize">
                        {selectedEntry.debit > 0 ? 'Debit' : 'Credit'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Amount</p>
                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {formatNaira(selectedEntry.debit || selectedEntry.credit)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Line #</p>
                      <p className="mt-1 text-sm font-medium text-slate-700">{selectedEntry.lineNumber}</p>
                    </div>
                  </div>

                  {selectedEntry.memo && (
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Memo</p>
                      <p className="mt-1 text-sm text-slate-700">{selectedEntry.memo}</p>
                    </div>
                  )}

                  {selectedTx && (
                    <div>
                      <h4 className="mb-2 text-sm font-bold text-slate-900">Linked Debit / Credit Entries</h4>
                      <p className="text-xs text-slate-500 mb-2">
                        All entries generated by transaction {selectedTx.reference}
                      </p>
                      <table className="w-full text-sm border-collapse">
                        <thead>
                          <tr className="border-b border-slate-100 bg-slate-50 text-left">
                            <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">#</th>
                            <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">Account</th>
                            <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">Memo</th>
                            <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Debit</th>
                            <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Credit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedTx.ledgerEntries.map((entry) => (
                            <tr key={entry.lineNumber} className="hover:bg-slate-50">
                              <td className="px-3 py-2 text-slate-400">{entry.lineNumber}</td>
                              <td className="px-3 py-2">
                                <div className="text-slate-700 font-medium">{entry.accountCode}</div>
                                <div className="text-xs text-slate-500">{entry.accountName}</div>
                              </td>
                              <td className="px-3 py-2 text-slate-500 text-xs">{entry.memo || '—'}</td>
                              <td className="px-3 py-2 text-right text-slate-700 font-medium">
                                {toNumber(entry.debit) > 0 ? formatNaira(toNumber(entry.debit)) : '—'}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-700 font-medium">
                                {toNumber(entry.credit) > 0 ? formatNaira(toNumber(entry.credit)) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                            <td colSpan={3} className="px-3 py-2 text-right pr-6">Total</td>
                            <td className="px-3 py-2 text-right">
                              {formatNaira(selectedTx.ledgerEntries.reduce((s, e) => s + toNumber(e.debit), 0))}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {formatNaira(selectedTx.ledgerEntries.reduce((s, e) => s + toNumber(e.credit), 0))}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4">
              <button
                onClick={closeDetail}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audit history modal */}
      {auditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setAuditOpen(false)}
          />
          <div className="relative w-full max-w-3xl max-h-[80vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Audit History</h3>
                <p className="text-xs text-slate-500 font-mono">{selectedEntry?.reference ?? '—'}</p>
              </div>
              <button
                onClick={() => setAuditOpen(false)}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-5 py-4">
              {auditLogs.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">No audit records found.</p>
              ) : (
                <table className="w-full text-sm border-collapse divide-y divide-slate-100">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left">
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase">Action</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase">Actor</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase">Timestamp</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((log, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="px-3 py-2 text-slate-700">{log.action ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-500">{log.actor ?? 'system'}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{log.createdAt ?? '—'}</td>
                        <td className="px-3 py-2 text-right">
                          <pre className="text-xs text-slate-500 wrap-break-word">{JSON.stringify(log.details ?? {}, null, 2)}</pre>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4">
              <button
                onClick={() => setAuditOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discrepancy reporting dialog */}
      {discrepancyEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setDiscrepancyEntry(null)}
          />
          <div className="relative w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="p-5">
              <h3 className="text-base font-bold text-slate-900">Report Accounting Discrepancy</h3>
              <p className="mt-1 text-sm text-slate-500">
                Entry {discrepancyEntry.reference} — {discrepancyEntry.accountCode}
              </p>
              <textarea
                className="mt-3 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-violet-200 focus:outline-none"
                rows={4}
                placeholder="Describe the discrepancy…"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                onClick={() => setDiscrepancyEntry(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Submit report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Action dropdown component
function EntryActionMenu({
  entry,
  onOpenDetail,
}: {
  entry: LedgerEntryRow;
  onOpenDetail: (entry: LedgerEntryRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<Array<{ action?: string; actor?: string; createdAt?: string; details?: Record<string, unknown> }>>([]);
  const [auditOpen, setAuditOpen] = useState(false);
  const [discrepancyEntry, setDiscrepancyEntry] = useState<LedgerEntryRow | null>(null);

  const actions = [
    { label: 'View entry details', icon: Eye, onClick: () => { onOpenDetail(entry); setOpen(false); } },
    { label: 'View related transaction', icon: FileText, href: `/finance/transactions/${entry.transactionId}` },
    { label: 'View account details', icon: Landmark, href: `/finance/ledger?account=${entry.accountCode}` },
    { label: 'View linked debit/credit entries', icon: Scale, onClick: () => { onOpenDetail(entry); setOpen(false); } },
    { label: 'View audit history', icon: FileBarChart, onClick: async () => {
        setOpen(false);
        const at = useAuthStore.getState().accessToken;
        const logs = await listAuditLogs({ entityType: 'LedgerEntry', entityId: entry.transactionId, limit: 50 }, at);
        setAuditLogs(logs.data ?? []);
        setAuditOpen(true);
      } },
    { label: 'Export ledger entry', icon: Download, onClick: () => {
        setOpen(false);
        const csv = [
          ['Field','Value'].join(','),
          ['Transaction ID',entry.transactionId].join(','),
          ['Account Code',entry.accountCode].join(','),
          ['Account Name',entry.accountName].join(','),
          ['Debit',(entry.debit ?? 0).toString()].join(','),
          ['Credit',(entry.credit ?? 0).toString()].join(','),
          ['Balance',(entry.balance ?? 0).toString()].join(','),
          ['Date',entry.date].join(','),
          ['Reference',entry.reference].join(','),
          ['Memo',entry.memo ?? ''].join(','),
        ].join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `ledger-entry-${entry.transactionId}.csv`; a.click();
        URL.revokeObjectURL(url);
      } },
    { label: 'Report accounting discrepancy', icon: AlertTriangle, onClick: () => {
        setOpen(false);
        setDiscrepancyEntry(entry);
      } },
  ];

  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen(!open)}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-violet-50 hover:text-violet-600"
        aria-label="Entry actions"
      >
        <MoreVertical size={14} />
      </button>
      {open && (
        <div className="absolute right-0 mt-1.5 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-lg z-50 animate-in fade-in zoom-in duration-200">
          {actions.map((action, i) => (
            <div key={i}>
              {'href' in action && action.href ? (
                <Link
                  href={action.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 transition"
                >
                  <action.icon size={16} />
                  {action.label}
                </Link>
              ) : (
                <button
                  onClick={action.onClick}
                  className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 transition"
                >
                  <action.icon size={16} />
                  {action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Audit history modal */}
      {auditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setAuditOpen(false)}
          />
          <div className="relative w-full max-w-3xl max-h-[80vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Audit History</h3>
                <p className="text-xs text-slate-500 font-mono">{entry.reference}</p>
              </div>
              <button
                onClick={() => setAuditOpen(false)}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-5 py-4">
              {auditLogs.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">No audit records found.</p>
              ) : (
                <table className="w-full text-sm border-collapse divide-y divide-slate-100">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left">
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase">Action</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase">Actor</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase">Timestamp</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((log, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="px-3 py-2 text-slate-700">{log.action ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-500">{log.actor ?? 'system'}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{log.createdAt ?? '—'}</td>
                        <td className="px-3 py-2 text-right">
                          <pre className="text-xs text-slate-500 wrap-break-word">{JSON.stringify(log.details ?? {}, null, 2)}</pre>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4">
              <button
                onClick={() => setAuditOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discrepancy reporting dialog */}
      {discrepancyEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setDiscrepancyEntry(null)}
          />
          <div className="relative w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="p-5">
              <h3 className="text-base font-bold text-slate-900">Report Accounting Discrepancy</h3>
              <p className="mt-1 text-sm text-slate-500">
                Entry {discrepancyEntry.reference} — {discrepancyEntry.accountCode}
              </p>
              <textarea
                className="mt-3 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-violet-200 focus:outline-none"
                rows={4}
                placeholder="Describe the discrepancy…"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                onClick={() => setDiscrepancyEntry(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Submit report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}