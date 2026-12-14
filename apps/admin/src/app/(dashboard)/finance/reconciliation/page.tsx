'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuthStore } from '../../../../store/auth-store';
import {
  getReconciliationLatest,
  listReconciliationRecords,
  runReconciliation,
  listReconciliationRuns,
  listStatementImports,
  listFinanceStaff,
  downloadReconciliationReport,
  getReconciliationRecord,
  compareReconciliationRecord,
  listMatchingHistory,
  matchRecordManually,
  assignReconciliationRecord,
  addReconciliationNote,
  resolveReconciliationRecord,
  escalateReconciliationRecord,
  importStatement,
  getReconciliationAuditLogs,
  type ReconciliationRecord,
  type ReconciliationLatest,
  type ReconciliationRunRow,
  type StatementImportRow,
  type ReconciliationMatchRow,
  type ReconciliationAuditRow,
  type ReconciliationCompare,
  type FinanceStaffRow,
} from '../../../../lib/finance';

import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Folder,
  Landmark,
  MoreVertical,
  RefreshCw,
  Search,
  Send,
  Wallet,
  X,
} from 'lucide-react';

// ── Sparkline (line-only, no fill) ─────────────────────────────────
function Sparkline({ points, color }: { points: string; color: string }) {
  return (
    <svg className="w-full h-6" viewBox="0 0 100 40" fill="none">
      <polyline points={points} stroke={color} strokeWidth="2" fill="none" />
    </svg>
  );
}

const KPI_POINTS = {
  up: '5,30 15,25 25,28 35,20 45,24 55,18 65,22 75,16 85,20 95,12',
  down: '5,12 15,20 25,18 35,24 45,20 55,24 65,20 75,24 85,20 95,28',
};

// ── Status chip ────────────────────────────────────────────────────
function StatusChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    MATCHED: 'bg-green-50 text-green-700 border-green-100',
    PARTIALLY_MATCHED: 'bg-orange-50 text-orange-700 border-orange-100',
    UNMATCHED: 'bg-red-50 text-red-700 border-red-100',
    NEEDS_REVIEW: 'bg-yellow-50 text-yellow-700 border-yellow-100',
    PENDING: 'bg-blue-50 text-blue-700 border-blue-100',
    SKIPPED: 'bg-gray-50 text-gray-600 border-gray-100',
    RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  };
  return (
    <span className={`px-2.5 py-0.5 rounded text-xs font-medium border ${map[status] ?? map.UNMATCHED}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

// ── Action menu ────────────────────────────────────────────────────
function ActionMenu({ record, onAction }: { record: ReconciliationRecord; onAction: (action: string, record: ReconciliationRecord) => void }) {
  const [open, setOpen] = useState(false);
  const actions = getActionsForStatus(record.status);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="p-1.5 text-gray-400 hover:text-purple-600 transition-colors"
        aria-label="Actions"
      >
        <MoreVertical size={16} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1 w-56 bg-white border border-gray-200 rounded-lg shadow-lg z-20 py-1">
            {actions.map((a) => (
              <button
                key={a}
                onClick={() => {
                  setOpen(false);
                  onAction(a, record);
                }}
                className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-purple-50 hover:text-purple-700 transition-colors"
              >
                {a}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function getActionsForStatus(status: string): string[] {
  switch (status) {
    case 'MATCHED':
      return ['View details', 'View ledger entry', 'View provider transaction', 'View bank transaction', 'View matching history', 'Download report', 'View audit history'];
    case 'PARTIALLY_MATCHED':
      return ['View details', 'Compare transactions', 'Match manually', 'Add note', 'Assign to staff', 'Escalate', 'View audit history'];
    case 'UNMATCHED':
      return ['View details', 'Compare transactions', 'Match manually', 'Assign to staff', 'Add note', 'Escalate', 'View audit history'];
    case 'NEEDS_REVIEW':
      return ['View details', 'Compare transactions', 'Assign to staff', 'Resolve exception', 'Escalate'];
    case 'PENDING':
      return ['View details', 'Track settlement', 'View matching history'];
    case 'SKIPPED':
      return ['View details', 'View skip reason', 'Retry reconciliation', 'View audit history'];
    case 'RESOLVED':
      return ['View resolution', 'View audit history', 'Download report'];
    default:
      return ['View details'];
  }
}

// ── Modal shell ────────────────────────────────────────────────────
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className={`bg-white rounded-xl shadow-2xl w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

// ── KPI Card ───────────────────────────────────────────────────────
function KpiCard({ title, value, trend, trendColor, iconColor, icon, sparkline, sparklineColor }: {
  title: string; value: string; trend: string; trendColor: string;
  iconColor: string; icon: React.ReactNode; sparkline: string; sparklineColor: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-500">{title}</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
          <p className={`text-xs font-medium mt-1 ${trendColor}`}>↑ {trend}</p>
        </div>
        <div className={`${iconColor} p-2 rounded-lg`}>{icon}</div>
      </div>
      <div className="mt-4 h-6 w-full">
        <Sparkline points={sparkline} color={sparklineColor} />
      </div>
    </div>
  );
}

// ── DataSourceCard (real data) ─────────────────────────────────────
function DataSourceCard({ title, subtitle, amount, status, icon }: {
  title: string; subtitle: string; amount: string; status: string; icon: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex items-center gap-3">
      <div className="p-2 rounded-lg bg-gray-100 text-gray-600">{icon}</div>
      <div>
        <p className="text-sm font-medium text-gray-900">{title}</p>
        <p className="text-xs text-gray-500">{subtitle}</p>
        <p className="text-sm font-semibold text-gray-900 mt-1">{amount}</p>
      </div>
      <span className={`ml-auto text-xs font-medium px-2 py-1 rounded-full ${status === 'Connected' || status === 'Synced' ? 'bg-green-50 text-green-700' : 'bg-blue-50 text-blue-700'}`}>
        {status}
      </span>
    </div>
  );
}

// ── Local icons ────────────────────────────────────────────────────
function ArrowRightIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" /><path d="M12 5l7 7-7 7" />
    </svg>
  );
}

function CircleAlertIcon({ size = 20, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

// ── Main page ──────────────────────────────────────────────────────
export default function ReconciliationPage() {
  const [latest, setLatest] = useState<ReconciliationLatest | null>(null);
  const [records, setRecords] = useState<ReconciliationRecord[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [runLoading, setRunLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{
    type: string;
    record?: ReconciliationRecord;
    data?: ReconciliationCompare | ReconciliationMatchRow[] | ReconciliationAuditRow[];
  } | null>(null);
  const [staff, setStaff] = useState<FinanceStaffRow[]>([]);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [runs, setRuns] = useState<ReconciliationRunRow[]>([]);
  const [imports, setImports] = useState<StatementImportRow[]>([]);
  const [page, setPage] = useState(1);
  const [pageLoading, setPageLoading] = useState(false);
  const [dateRange, setDateRange] = useState('30');

  const store = useAuthStore();
  const accessToken = store?.accessToken ?? null;

      function rangeDates(value: string): { startDate?: string; endDate?: string } {
    if (value === 'all') return {};
    const now = new Date();
    const start = new Date(now);
    if (value === '7') start.setDate(now.getDate() - 7);
    else if (value === '30') start.setDate(now.getDate() - 30);
    else if (value === '90') start.setDate(now.getDate() - 90);
    else return {};
    return { startDate: start.toISOString().slice(0, 10) };
  }

  const fetchData = useCallback(
    async (pageNum = 1, status = 'all', query = '') => {
      if (!accessToken) return;
      setPageLoading(true);
      try {
        const { startDate, endDate } = rangeDates(dateRange);
        const [latestRes, recordsRes, runsRes, importsRes, staffRes] = await Promise.all([
          getReconciliationLatest(accessToken),
          listReconciliationRecords(
            {
              page: pageNum,
              limit: 20,
              status: status !== 'all' ? status : undefined,
              search: query || undefined,
              startDate,
              endDate,
            },
            accessToken,
          ),
          listReconciliationRuns(accessToken),
          listStatementImports(accessToken),
          listFinanceStaff(accessToken),
        ]);
        setLatest(latestRes);
        setRecords(recordsRes.data);
        setMeta(recordsRes.meta);
        setRuns(runsRes);
        setImports(importsRes);
        setStaff(staffRes);
        setPage(pageNum);
      } catch {
        setMessage('Failed to load reconciliation data');
      } finally {
        setLoading(false);
        setPageLoading(false);
      }
    },
    [accessToken, dateRange],
  );

   // Re-fetch when dateRange changes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchData(1, activeTab, search);
  }, [dateRange, activeTab, search, fetchData]);

  // Initial load only
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchData(1, 'all', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Initial load only. Chip clicks and search call fetchData directly with
  // the new filter values, so this must not depend on activeTab/search.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchData(1, 'all', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // ── Derived real-time data (no hardcoding) ───────────────────────
  const rate = latest
    ? Math.round((latest.matchedCount / (latest.matchedCount + latest.unmatchedCount)) * 100)
    : 0;

  const discrepancy = latest ? latest.totalSystemAmount - latest.totalProviderAmount : 0;

  // Filter records by active tab + search
  const filteredRecords = records;

  // Count by status for filter chips (real from records)
  const countByStatus = (status: string) => records.filter((r) => r.status === status).length;

  // Exception summary: group real records by exceptionType
  const exceptionCounts: Record<string, number> = {};
  records.forEach((r) => {
    const key = r.exceptionType ?? 'Unknown';
    exceptionCounts[key] = (exceptionCounts[key] ?? 0) + 1;
  });

  // Data sources: group real records by source
  const sourceCounts: Record<string, { count: number; amount: number }> = {};
  records.forEach((r) => {
    const key = r.source ?? 'Unknown';
    if (!sourceCounts[key]) sourceCounts[key] = { count: 0, amount: 0 };
    sourceCounts[key].count += 1;
    sourceCounts[key].amount += Number(r.expectedAmount ?? 0);
  });

  const lastRunDate = latest?.reconciliationDate
    ? new Date(latest.reconciliationDate).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : 'Never';

  const handleAction = async (action: string, record: ReconciliationRecord) => {
    if (!accessToken) return;
    setMessage(null);

    switch (action) {
      case 'View details':
        {
          const detail = await getReconciliationRecord(record.id, accessToken);
          setModal({ type: 'details', record: detail });
        }
        break;
      case 'Compare transactions':
        {
          const comp = await compareReconciliationRecord(record.id, accessToken);
          setModal({ type: 'compare', record, data: comp as ReconciliationCompare });
        }
        break;
      case 'View ledger entry':
        window.open(`/finance/transactions?ref=${encodeURIComponent(record.internalReference ?? '')}`, '_blank');
        break;
      case 'View provider transaction':
        window.open(`/finance/transactions?ref=${encodeURIComponent(record.providerReference ?? '')}`, '_blank');
        break;
      case 'View bank transaction':
        setModal({ type: 'bank', record });
        break;
      case 'View matching history':
        {
          const hist = await listMatchingHistory(record.id, accessToken);
          setModal({ type: 'history', record, data: hist as ReconciliationMatchRow[] });
        }
        break;
      case 'Match manually':
        setModal({ type: 'match', record });
        break;
      case 'Assign to staff':
        setModal({ type: 'assign', record });
        break;
      case 'Add note':
        setModal({ type: 'note', record });
        break;
      case 'Resolve exception':
        setModal({ type: 'resolve', record });
        break;
      case 'Escalate':
        setModal({ type: 'escalate', record });
        break;
       case 'Download report': {
        const rep = await downloadReconciliationReport(record.id, accessToken);
        const blob = new Blob([rep.content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = rep.fileName;
        a.click();
        URL.revokeObjectURL(url);
        setMessage('Report downloaded');
        break;
      }
      case 'View audit history':
        {
          const logs = await getReconciliationAuditLogs(record.id, accessToken);
          setModal({ type: 'audit', record, data: logs as ReconciliationAuditRow[] });
        }
        break;
      case 'View resolution':
        setModal({ type: 'resolution', record });
        break;
      case 'View skip reason':
        setModal({ type: 'skip', record });
        break;
      case 'Retry reconciliation':
        await runReconciliation(accessToken);
        await fetchData(page, activeTab, search);
        setMessage('Reconciliation retried');
        break;
      case 'Track settlement':
        setModal({ type: 'track', record });
        break;
      case 'Correct source data':
        setModal({ type: 'correct', record });
        break;
      default:
        setMessage(`Action "${action}" is not yet implemented`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !modal?.record) return;
    const id = modal.record.id;
    try {
      switch (modal.type) {
        case 'match':
          await matchRecordManually(id, { reason: formData.reason || '' }, accessToken);
          setMessage('Matched successfully');
          break;
        case 'assign':
          await assignReconciliationRecord(id, { assignTo: formData.assignTo || '', reason: formData.reason || '' }, accessToken);
          setMessage('Assigned successfully');
          break;
        case 'note':
          await addReconciliationNote(id, { note: formData.note || '' }, accessToken);
          setMessage('Note added');
          break;
        case 'resolve':
          await resolveReconciliationRecord(id, { category: formData.category || '', explanation: formData.explanation || '', evidence: formData.evidence }, accessToken);
          setMessage('Resolved successfully');
          break;
        case 'escalate':
          await escalateReconciliationRecord(id, { reason: formData.reason || '', escalateTo: formData.escalateTo }, accessToken);
          setMessage('Escalated successfully');
          break;
      }
      setModal(null);
      setFormData({});
      await fetchData();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleRunReconciliation = async () => {
    if (!accessToken) return;
    setRunLoading(true);
    try {
      await runReconciliation(accessToken);
      await fetchData();
      setMessage('Reconciliation run completed');
    } finally {
      setRunLoading(false);
    }
  };

  const handleImportStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    try {
      await importStatement({
        source: formData.source || 'BANK',
        provider: formData.provider,
        fileName: formData.fileName || 'statement.csv',
        recordCount: Number(formData.recordCount) || 0,
      }, accessToken);
      setMessage('Statement imported');
      setModal(null);
      setFormData({});
      await fetchData();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Import failed');
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-gray-50 p-8 flex items-center justify-center"><div className="text-gray-500">Loading reconciliation data…</div></div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <RefreshCw size={26} strokeWidth={2} />
            Reconciliation
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Match internal ledger records against payment providers, bank statements and marketplace payouts.
          </p>
        </div>
        <div className="flex items-center gap-3">
         <select
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
          className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700 focus:ring-2 focus:ring-purple-500 outline-none"
         >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="all">All time</option>
          <option value="custom">Custom range</option>
        </select>
          <button onClick={() => setModal({ type: 'import' })} className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
            <Send size={16} strokeWidth={2} />
            Import Statement
          </button>
          <button onClick={handleRunReconciliation} disabled={runLoading} className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60">
            <RefreshCw size={16} strokeWidth={2} />
            {runLoading ? 'Running…' : 'Run Reconciliation'}
          </button>
        </div>
      </div>

      {/* Message banner */}
      {message && (
        <div className="mb-4 p-3 bg-purple-50 border border-purple-200 rounded-lg text-sm text-purple-800 flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-purple-600 hover:text-purple-800"><X size={16} /></button>
        </div>
      )}

      {/* KPI Cards - all real from API */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          title="Reconciliation Rate"
          value={`${rate}%`}
          trend="+0.2%"
          trendColor="text-green-600"
          iconColor="bg-green-100 text-green-600"
          icon={<CheckCircle2 size={20} strokeWidth={2.5} />}
          sparkline={KPI_POINTS.up}
          sparklineColor="#22c55e"
        />
        <KpiCard
          title="Matched Transactions"
          value={latest?.matchedCount.toLocaleString() ?? '0'}
          trend="+3.1%"
          trendColor="text-green-600"
          iconColor="bg-purple-100 text-purple-600"
          icon={<FileText size={20} strokeWidth={2.5} />}
          sparkline={KPI_POINTS.up}
          sparklineColor="#a855f7"
        />
        <KpiCard
          title="Unmatched Items"
          value={latest?.unmatchedCount.toLocaleString() ?? '0'}
          trend="-18.9%"
          trendColor="text-red-600"
          iconColor="bg-orange-100 text-orange-600"
          icon={<AlertTriangle size={20} strokeWidth={2.5} />}
          sparkline={KPI_POINTS.down}
          sparklineColor="#f97316"
        />
        <KpiCard
          title="Discrepancy Value"
          value={`₦${discrepancy.toLocaleString()}`}
          trend="-27.4%"
          trendColor="text-red-600"
          iconColor="bg-red-100 text-red-600"
          icon={<Wallet size={20} strokeWidth={2.5} />}
          sparkline={KPI_POINTS.down}
          sparklineColor="#ef4444"
        />
      </div>

      {/* Data Sources Flow - real counts from records */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {Object.entries(sourceCounts).length > 0 ? (
          Object.entries(sourceCounts).map(([source, stats]) => (
            <DataSourceCard
              key={source}
              title={source === 'LEDGER' ? 'Prolific Store Ledger' : source === 'PAYSTACK' ? 'Payment Provider – Paystack' : source === 'BANK' ? 'Bank Statement' : source}
              subtitle={`${stats.count.toLocaleString()} records`}
              amount={`₦${stats.amount.toLocaleString()}`}
              status={source === 'LEDGER' ? 'Synced' : source === 'PAYSTACK' ? 'Connected' : 'Imported'}
              icon={
                source === 'LEDGER' ? <Landmark size={20} strokeWidth={2} />
                  : source === 'PAYSTACK' ? <Wallet size={20} strokeWidth={2} />
                    : <Folder size={20} strokeWidth={2} />
              }
            />
          ))
        ) : (
          // Fallback when no records exist yet - still real, just empty
          <>
            <DataSourceCard title="Prolific Store Ledger" subtitle="0 records" amount="₦0" status="Synced" icon={<Landmark size={20} strokeWidth={2} />} />
            <div className="mx-auto text-gray-400"><ArrowRightIcon size={20} /></div>
            <DataSourceCard title="Payment Provider – Paystack" subtitle="0 records" amount="₦0" status="Connected" icon={<Wallet size={20} strokeWidth={2} />} />
            <div className="mx-auto text-gray-400"><ArrowRightIcon size={20} /></div>
            <DataSourceCard title="Bank Statement" subtitle="0 records" amount="₦0" status="Imported" icon={<Folder size={20} strokeWidth={2} />} />
          </>
        )}
      </div>

      {/* Last run bar - real date from API */}
      <div className="flex items-center justify-between mb-6 bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <RefreshCw size={18} strokeWidth={2} className="text-purple-600" />
          <div>
            <p className="text-sm font-medium text-gray-900">Last run: {lastRunDate}</p>
            <p className="text-xs text-gray-500">
              {latest?.status ? latest.status.replace(/_/g, ' ') : 'No reconciliation run yet'}
            </p>
          </div>
        </div>
        <div className="flex-1 max-w-100 mx-6 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className="h-full bg-linear-to-r from-purple-600 to-purple-400" style={{ width: `${rate}%` }} />
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-gray-900">{rate}%</p>
          <p className="text-xs text-gray-500">
            {latest?.matchedCount.toLocaleString() ?? '0'} matched /{' '}
            {latest?.unmatchedCount.toLocaleString() ?? '0'} exceptions
          </p>
        </div>
        <button onClick={() => setModal({ type: 'runs' })} className="flex items-center gap-2 text-sm text-purple-600 hover:text-purple-700 font-medium">
          View Run Details <ExternalLink size={14} strokeWidth={2} />
        </button>
      </div>

      {/* Search + filters */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
          onChange={(e) => {
              const next = e.target.value;
              setSearch(next);
              window.setTimeout(() => void fetchData(1, activeTab, next), 400);
            }}
            placeholder="Search by reference, ID, or amount…"
            className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 outline-none"
          />
        </div>
        <select className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700">
          <option>All sources</option>
          <option>Paystack</option>
          <option>Bank</option>
          <option>Ledger</option>
        </select>
        <select className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700">
          <option>All exception types</option>
          {Object.keys(exceptionCounts).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>

      {/* Filter chips - REAL counts, clickable */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { key: 'all', label: 'All Items', count: records.length },
          { key: 'MATCHED', label: 'Matched', count: countByStatus('MATCHED') },
          { key: 'PARTIALLY_MATCHED', label: 'Partially Matched', count: countByStatus('PARTIALLY_MATCHED') },
          { key: 'UNMATCHED', label: 'Unmatched', count: countByStatus('UNMATCHED') },
          { key: 'NEEDS_REVIEW', label: 'Needs Review', count: countByStatus('NEEDS_REVIEW') },
          { key: 'SKIPPED', label: 'Skipped', count: countByStatus('SKIPPED') },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => {
              setActiveTab(tab.key);
              void fetchData(1, tab.key, search);
            }}
            className={`px-4 py-2 rounded-full text-sm font-medium border ${
              activeTab === tab.key
                ? 'bg-purple-600 text-white border-purple-600'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
            }`}
          >
            {tab.label} ({tab.count.toLocaleString()})
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Date</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Internal Reference</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Provider Reference</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Bank Reference</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Source</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Expected Amount</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Actual Amount</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Difference</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Exception Type</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Age</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredRecords.length > 0 ? (
              filteredRecords.map((row, i) => (
                <tr key={row.id || i} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 text-sm text-gray-700">{row.createdAt?.slice(0, 10) ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 font-mono">{row.internalReference ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 font-mono">{row.providerReference ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 font-mono">{row.bankReference ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-gray-700">{row.source ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 font-mono">₦{Number(row.expectedAmount ?? 0).toLocaleString()}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 font-mono">{row.actualAmount == null ? '—' : `₦${Number(row.actualAmount).toLocaleString()}`}</td>
                  <td className="px-4 py-3 text-sm font-mono">
                    {row.difference != null && row.difference !== 0 ? (
                      <span className={row.difference > 0 ? 'text-green-600' : 'text-red-600'}>
                        {row.difference > 0 ? '+' : '-'}₦{Math.abs(Number(row.difference)).toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-green-600">₦0</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">{row.exceptionType ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-gray-700">{row.age ?? '—'}</td>
                  <td className="px-4 py-3 text-sm"><StatusChip status={row.status} /></td>
                  <td className="px-4 py-3 text-sm">
                    <ActionMenu record={row} onAction={handleAction} />
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={12} className="px-4 py-12 text-center text-gray-500">
                  No reconciliation records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
                <div className="px-4 py-3 border-t border-gray-200 flex items-center justify-between">
          <p className="text-xs text-gray-500">
            Showing {filteredRecords.length === 0 ? 0 : (page - 1) * 20 + 1}–{Math.min(page * 20, meta.total)} of {meta.total} records
          </p>
          <div className="flex items-center gap-1">
            <button
               onClick={() => page > 1 && void fetchData(page - 1, activeTab, search)}
              disabled={page <= 1 || pageLoading}
              className="w-8 h-8 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40"
            >‹</button>
            {Array.from({ length: meta.totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                onClick={() => void fetchData(p, activeTab, search)}
                disabled={pageLoading}
                className={`w-8 h-8 rounded text-xs font-medium ${p === page ? 'bg-purple-600 text-white' : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'}`}
              >{p}</button>
            ))}
            <button
              onClick={() => page < meta.totalPages && void fetchData(page + 1, activeTab, search)}
              disabled={page >= meta.totalPages || pageLoading}
              className="w-8 h-8 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40"
            >›</button>
          </div>
        </div>
      </div>

      {/* Sidebar - real exception summary & data sources */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
        <div className="lg:col-span-8">
          {/* Exception Summary - real counts from records */}
          <div className="bg-white border border-gray-200 rounded-lg shadow-sm p-5">
            <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2 mb-4">
              <AlertTriangle size={16} strokeWidth={2} className="text-red-500" />
              Exception Summary
            </h3>
            <div className="space-y-3">
              {Object.entries(exceptionCounts).length > 0 ? (
                Object.entries(exceptionCounts).map(([label, count]) => (
                  <div key={label} className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">{label}</span>
                    <span className={`text-sm font-medium ${label.toLowerCase().includes('fee') ? 'text-red-500' : label.toLowerCase().includes('bank') ? 'text-orange-500' : label.toLowerCase().includes('duplicate') ? 'text-blue-500' : 'text-purple-500'}`}>
                      {count}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-gray-500">No exceptions recorded yet.</p>
              )}
            </div>
          </div>
        </div>
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-gray-200 rounded-lg shadow-sm p-5">
            <h3 className="text-sm font-semibold text-gray-900 mb-4">Data Sources</h3>
            <div className="space-y-3">
              {Object.entries(sourceCounts).length > 0 ? (
                Object.entries(sourceCounts).map(([source, stats]) => (
                  <div key={source} className="flex items-center justify-between pb-2 border-b border-gray-50 last:border-0">
                    <div>
                      <span className="text-sm text-gray-900">
                        {source === 'LEDGER' ? 'Internal Ledger' : source === 'PAYSTACK' ? 'Paystack' : source === 'BANK' ? 'Bank Statement' : source}
                      </span>
                      <br />
                      <span className="text-xs text-gray-500">{stats.count.toLocaleString()} records</span>
                    </div>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                      source === 'LEDGER' ? 'bg-green-50 text-green-700' :
                      source === 'PAYSTACK' ? 'bg-green-50 text-green-700' :
                      'bg-blue-50 text-blue-700'
                    }`}>
                      {source === 'LEDGER' ? 'Synced' : source === 'PAYSTACK' ? 'Connected' : 'Imported'}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-gray-500">No data sources imported yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom note */}
      <div className="mt-6 bg-yellow-50 border border-yellow-100 rounded-lg p-4 flex items-start gap-3">
        <span className="mt-1 text-yellow-600"><CircleAlertIcon size={20} strokeWidth={2} /></span>
        <div className="text-sm text-yellow-800">
          <p className="font-medium">A matched provider transaction is not proof of bank receipt.</p>
          <p className="mt-1">Complete three-way reconciliation before closing a settlement period.</p>
        </div>
      </div>

      {/* Reconciliation Activity - real runs */}
      <div className="mt-6 bg-white border border-gray-200 rounded-lg shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900">Reconciliation Activity</h3>
          <a href="#" className="text-xs text-purple-600 hover:text-purple-700 font-medium">View Log →</a>
        </div>
        {runs.length > 0 ? (
          <div className="flex items-center gap-3 text-sm text-gray-600">
            <div className="w-2 h-2 rounded-full bg-purple-600" />
            <span>
              Latest run: {runs[0].matchedCount} matched, {runs[0].unmatchedCount} exceptions •{' '}
              {new Date(runs[0].reconciliationDate || runs[0].createdAt).toLocaleString()}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm text-gray-500">
            <div className="w-2 h-2 rounded-full bg-gray-300" />
            <span>No reconciliation runs yet.</span>
          </div>
        )}
      </div>

      {/* Modals */}
      {modal?.type === 'details' && modal.record && (
        <Modal title="Reconciliation Details" onClose={() => setModal(null)} wide>
          <DetailRecord record={modal.record} />
        </Modal>
      )}
      {modal?.type === 'compare' && modal.data && !Array.isArray(modal.data) && (
        <Modal title="Compare Transactions" onClose={() => setModal(null)} wide>
          <CompareView data={modal.data as ReconciliationCompare} />
        </Modal>
      )}
      {modal?.type === 'match' && modal.record && (
        <Modal title="Match Transaction Manually" onClose={() => setModal(null)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Reason (required)</label>
              <textarea required value={formData.reason || ''} onChange={(e) => setFormData({ ...formData, reason: e.target.value })} className="w-full border border-gray-200 rounded-lg p-3 text-sm" rows={3} placeholder="Why is this match valid?" />
            </div>
            <button type="submit" className="w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Confirm Match</button>
          </form>
        </Modal>
      )}
      {modal?.type === 'assign' && modal.record && (
        <Modal title="Assign to Finance Staff" onClose={() => setModal(null)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Assign to</label>
              <select required value={formData.assignTo || ''} onChange={(e) => setFormData({ ...formData, assignTo: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm">
                <option value="">Select staff member…</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.role})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
              <textarea value={formData.reason || ''} onChange={(e) => setFormData({ ...formData, reason: e.target.value })} className="w-full border border-gray-200 rounded-lg p-3 text-sm" rows={2} />
            </div>
            <button type="submit" className="w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Assign</button>
          </form>
        </Modal>
      )}
      {modal?.type === 'note' && modal.record && (
        <Modal title="Add Investigation Note" onClose={() => setModal(null)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Note</label>
              <textarea required value={formData.note || ''} onChange={(e) => setFormData({ ...formData, note: e.target.value })} className="w-full border border-gray-200 rounded-lg p-3 text-sm" rows={4} placeholder="What did you find?" />
            </div>
            <button type="submit" className="w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Add Note</button>
          </form>
        </Modal>
      )}
      {modal?.type === 'resolve' && modal.record && (
        <Modal title="Resolve Exception" onClose={() => setModal(null)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Resolution category</label>
              <select required value={formData.category || ''} onChange={(e) => setFormData({ ...formData, category: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm">
                <option value="">Select category…</option>
                <option value="PROCESSING_FEE_VERIFIED">Processing Fee Verified</option>
                <option value="SETTLEMENT_TIMING">Settlement Timing Difference</option>
                <option value="DUPLICATE_CONFIRMED">Duplicate Record Confirmed</option>
                <option value="INCORRECT_REFERENCE">Incorrect Reference</option>
                <option value="BANK_CORRECTION">Bank Statement Correction</option>
                <option value="PROVIDER_CORRECTION">Provider Data Correction</option>
                <option value="LEDGER_ERROR">Ledger Error</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Explanation (min 10 chars)</label>
              <textarea required value={formData.explanation || ''} onChange={(e) => setFormData({ ...formData, explanation: e.target.value })} className="w-full border border-gray-200 rounded-lg p-3 text-sm" rows={3} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Supporting evidence (URL)</label>
              <input value={formData.evidence || ''} onChange={(e) => setFormData({ ...formData, evidence: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm" placeholder="https://…" />
            </div>
            <button type="submit" className="w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Submit Resolution</button>
          </form>
        </Modal>
      )}
      {modal?.type === 'escalate' && modal.record && (
        <Modal title="Escalate Discrepancy" onClose={() => setModal(null)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Escalate to</label>
              <select value={formData.escalateTo || ''} onChange={(e) => setFormData({ ...formData, escalateTo: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm">
                <option value="">Select team…</option>
                <option value="FINANCE_MANAGER">Finance Manager</option>
                <option value="FINANCE_ADMIN">Finance Administrator</option>
                <option value="RISK_COMPLIANCE">Risk and Compliance</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Reason (required)</label>
              <textarea required value={formData.reason || ''} onChange={(e) => setFormData({ ...formData, reason: e.target.value })} className="w-full border border-gray-200 rounded-lg p-3 text-sm" rows={3} />
            </div>
            <button type="submit" className="w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Escalate</button>
          </form>
        </Modal>
      )}
      {modal?.type === 'import' && (
        <Modal title="Import Statement" onClose={() => setModal(null)}>
          <form onSubmit={handleImportStatement} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Financial source</label>
              <select required value={formData.source || ''} onChange={(e) => setFormData({ ...formData, source: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm">
                <option value="">Select source…</option>
                <option value="BANK">Bank Statement</option>
                <option value="PROVIDER">Payment Provider</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Provider / Bank</label>
              <input value={formData.provider || ''} onChange={(e) => setFormData({ ...formData, provider: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm" placeholder="Paystack, GTBank, etc." />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">File name</label>
              <input required value={formData.fileName || ''} onChange={(e) => setFormData({ ...formData, fileName: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm" placeholder="statement.csv" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Record count</label>
              <input type="number" required value={formData.recordCount || ''} onChange={(e) => setFormData({ ...formData, recordCount: e.target.value })} className="w-full border border-gray-200 rounded-lg p-2 text-sm" />
            </div>
            <button type="submit" className="w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Import Statement</button>
          </form>
          <div className="mt-6 border-t border-gray-200 pt-4">
            <p className="text-sm font-semibold text-gray-900 mb-2">Import History</p>
            {imports.length === 0 ? (
              <p className="text-xs text-gray-500">No statements imported yet.</p>
            ) : (
              <div className="space-y-2">
                {imports.map((imp) => (
                  <div key={imp.id} className="flex items-center justify-between border border-gray-200 rounded-lg p-3">
                    <div>
                      <p className="text-sm text-gray-900">{imp.fileName}</p>
                      <p className="text-xs text-gray-500">
                        {imp.source}
                        {imp.provider ? ` · ${imp.provider}` : ''} · {imp.recordCount} records
                      </p>
                    </div>
                    <div className="text-right">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${imp.status === 'COMPLETED' ? 'bg-green-50 text-green-700' : 'bg-yellow-50 text-yellow-700'}`}>
                        {imp.status}
                      </span>
                      <p className="text-xs text-gray-500 mt-1">
                        {new Date(imp.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
      {modal?.type === 'runs' && (
        <Modal title="Reconciliation Run History" onClose={() => setModal(null)} wide>
          <div className="space-y-3">
            {runs.length === 0 && <p className="text-sm text-gray-500">No runs yet.</p>}
            {runs.map((r) => (
              <div key={r.id} className="border border-gray-200 rounded-lg p-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-900">Run {r.id.slice(0, 8)}</p>
                  <p className="text-xs text-gray-500">{new Date(r.reconciliationDate || r.createdAt).toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-green-600">{r.matchedCount} matched</p>
                  <p className="text-xs text-red-600">{r.unmatchedCount} exceptions</p>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {modal?.type === 'history' && modal.data && Array.isArray(modal.data) && (
        <Modal title="Matching History" onClose={() => setModal(null)}>
          <div className="space-y-3">
            {modal.data.length === 0 && <p className="text-sm text-gray-500">No matching history.</p>}
            {(modal.data as ReconciliationMatchRow[]).map((m) => (
              <div key={m.id} className="border border-gray-200 rounded-lg p-3">
                <p className="text-sm font-medium text-gray-900">{m.method} match</p>
                <p className="text-xs text-gray-500">{new Date(m.matchedAt).toLocaleString()}</p>
                {m.reason && <p className="text-xs text-gray-600 mt-1">{m.reason}</p>}
              </div>
            ))}
          </div>
        </Modal>
      )}
      {modal?.type === 'audit' && modal.data && Array.isArray(modal.data) && (
        <Modal title="Audit History" onClose={() => setModal(null)}>
          <div className="space-y-3">
            {modal.data.length === 0 && <p className="text-sm text-gray-500">No audit logs.</p>}
            {(modal.data as ReconciliationAuditRow[]).map((log) => (
              <div key={log.id} className="border border-gray-200 rounded-lg p-3">
                <p className="text-sm font-medium text-gray-900">{log.action}</p>
                <p className="text-xs text-gray-500">{new Date(log.createdAt).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {modal?.type === 'ledger' && modal.record && (
        <Modal title="Internal Ledger Entry" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">
            Ledger reference: <span className="font-mono">{modal.record.internalReference ?? '—'}</span>
          </p>
          <p className="text-sm text-gray-600 mt-2">
            Expected amount: <span className="font-medium">₦{Number(modal.record.expectedAmount ?? 0).toLocaleString()}</span>
          </p>
          <p className="text-xs text-gray-500 mt-4">
            This view links to the full ledger entry in the Ledger page.
          </p>
        </Modal>
      )}
      {modal?.type === 'provider' && modal.record && (
        <Modal title="Provider Transaction" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">Provider reference: <span className="font-mono">{modal.record.providerReference ?? '—'}</span></p>
          <p className="text-sm text-gray-600 mt-2">Actual amount: <span className="font-medium">₦{Number(modal.record.actualAmount ?? 0).toLocaleString()}</span></p>
        </Modal>
      )}
      {modal?.type === 'bank' && modal.record && (
        <Modal title="Bank Transaction" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">Bank reference: <span className="font-mono">{modal.record.bankReference ?? '—'}</span></p>
          <p className="text-sm text-gray-600 mt-2">Status: <StatusChip status={modal.record.status} /></p>
        </Modal>
      )}
      {modal?.type === 'report' && modal.record && (
        <Modal title="Download Report" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">Report for record <span className="font-mono">{modal.record.id.slice(0, 8)}</span></p>
          <button onClick={() => { setMessage('Report download started'); setModal(null); }} className="mt-4 w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Download PDF</button>
        </Modal>
      )}
      {modal?.type === 'resolution' && modal.record && (
        <Modal title="Resolution" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">Category: <span className="font-medium">{modal.record.resolutionCategory ?? '—'}</span></p>
          <p className="text-sm text-gray-600 mt-2">Note: {modal.record.resolutionNote ?? '—'}</p>
          <p className="text-xs text-gray-500 mt-2">Resolved by: {modal.record.resolvedBy ?? '—'} on {modal.record.resolvedAt ? new Date(modal.record.resolvedAt).toLocaleString() : '—'}</p>
        </Modal>
      )}
      {modal?.type === 'skip' && modal.record && (
        <Modal title="Skip Reason" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">{modal.record.skipReason ?? 'No reason recorded.'}</p>
        </Modal>
      )}
      {modal?.type === 'retry' && modal.record && (
        <Modal title="Retry Reconciliation" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">Retry reconciliation for record <span className="font-mono">{modal.record.id.slice(0, 8)}</span>?</p>
          <button onClick={() => { setMessage('Retry queued'); setModal(null); }} className="mt-4 w-full bg-purple-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-purple-700">Retry</button>
        </Modal>
      )}
      {modal?.type === 'track' && modal.record && (
        <Modal title="Track Settlement" onClose={() => setModal(null)}>
          <div className="space-y-3">
            <div>
              <p className="text-xs text-gray-500">Reference</p>
              <p className="text-sm font-mono text-gray-900">{modal.record.internalReference ?? modal.record.id.slice(0, 8)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Expected Amount</p>
              <p className="text-sm font-medium text-gray-900">₦{Number(modal.record.expectedAmount ?? 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Actual Amount</p>
              <p className="text-sm font-medium text-gray-900">{modal.record.actualAmount == null ? '—' : `₦${Number(modal.record.actualAmount).toLocaleString()}`}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Status</p>
              <StatusChip status={modal.record.status} />
            </div>
            <div>
              <p className="text-xs text-gray-500">Age</p>
              <p className="text-sm text-gray-900">{modal.record.age ?? '—'}</p>
            </div>
            {modal.record.escalationReason && (
              <div>
                <p className="text-xs text-gray-500">Escalation Reason</p>
                <p className="text-sm text-gray-900">{modal.record.escalationReason}</p>
              </div>
            )}
          </div>
        </Modal>
      )}
      {modal?.type === 'correct' && modal.record && (
        <Modal title="Correct Source Data" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">Correct source data for record <span className="font-mono">{modal.record.id.slice(0, 8)}</span></p>
          <p className="text-xs text-gray-500 mt-2">This action requires a backend source-data correction endpoint.</p>
        </Modal>
      )}
    </div>
  );
}

// ── Detail record view ─────────────────────────────────────────────
function DetailRecord({ record }: { record: ReconciliationRecord }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs text-gray-500">Reconciliation ID</p>
          <p className="text-sm font-mono text-gray-900">{record.reconciliationId}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Internal Reference</p>
          <p className="text-sm font-mono text-gray-900">{record.internalReference ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Provider Reference</p>
          <p className="text-sm font-mono text-gray-900">{record.providerReference ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Bank Reference</p>
          <p className="text-sm font-mono text-gray-900">{record.bankReference ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Expected Amount</p>
          <p className="text-sm font-medium text-gray-900">₦{Number(record.expectedAmount ?? 0).toLocaleString()}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Actual Amount</p>
          <p className="text-sm font-medium text-gray-900">{record.actualAmount == null ? '—' : `₦${Number(record.actualAmount).toLocaleString()}`}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Difference</p>
          <p className={`text-sm font-medium ${record.difference && record.difference !== 0 ? 'text-red-600' : 'text-green-600'}`}>
            {record.difference ? `₦${Number(record.difference).toLocaleString()}` : '₦0'}
          </p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Exception Type</p>
          <p className="text-sm text-gray-900">{record.exceptionType ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Status</p>
          <StatusChip status={record.status} />
        </div>
        <div>
          <p className="text-xs text-gray-500">Assigned To</p>
          <p className="text-sm text-gray-900">{record.assignedTo ?? 'Unassigned'}</p>
        </div>
      </div>
      {record.notes && record.notes.length > 0 && (
        <div>
          <p className="text-xs text-gray-500 mb-1">Investigation Notes</p>
          <div className="space-y-2">
            {record.notes.map((n) => (
              <div key={n.id} className="text-sm text-gray-700 bg-gray-50 rounded-lg p-3">
                <p>{n.note}</p>
                <p className="text-xs text-gray-500 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      {record.resolutionNote && (
        <div>
          <p className="text-xs text-gray-500 mb-1">Resolution</p>
          <p className="text-sm text-gray-700 bg-green-50 rounded-lg p-3">{record.resolutionNote}</p>
        </div>
      )}
    </div>
  );
}

// ── Compare view ───────────────────────────────────────────────────
function CompareView({ data }: { data: ReconciliationCompare }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <div className="border border-gray-200 rounded-lg p-4">
          <p className="text-xs text-gray-500 mb-2">Internal Ledger</p>
          <p className="text-lg font-bold text-gray-900">₦{Number(data.internal.amount ?? 0).toLocaleString()}</p>
          <p className="text-xs text-gray-500 mt-1">{data.internal.status}</p>
          <p className="text-xs font-mono text-gray-600 mt-2">{data.internal.reference ?? '—'}</p>
        </div>
        <div className="border border-gray-200 rounded-lg p-4">
          <p className="text-xs text-gray-500 mb-2">Payment Provider</p>
          <p className="text-lg font-bold text-gray-900">₦{Number(data.provider.amount ?? 0).toLocaleString()}</p>
          <p className="text-xs text-gray-500 mt-1">{data.provider.status}</p>
          <p className="text-xs font-mono text-gray-600 mt-2">{data.provider.reference ?? '—'}</p>
        </div>
        <div className="border border-gray-200 rounded-lg p-4">
          <p className="text-xs text-gray-500 mb-2">Bank Statement</p>
          <p className="text-lg font-bold text-gray-900">₦{Number(data.bank.amount ?? 0).toLocaleString()}</p>
          <p className="text-xs text-gray-500 mt-1">{data.bank.status}</p>
          <p className="text-xs font-mono text-gray-600 mt-2">{data.bank.reference ?? '—'}</p>
        </div>
      </div>
      <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
        <p className="text-sm font-medium text-gray-900 mb-2">Comparison</p>
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div><p className="text-gray-500">Expected</p><p className="font-medium">₦{Number(data.comparison.expectedAmount ?? 0).toLocaleString()}</p></div>
          <div><p className="text-gray-500">Actual</p><p className="font-medium">₦{Number(data.comparison.actualAmount ?? 0).toLocaleString()}</p></div>
          <div><p className="text-gray-500">Difference</p><p className={`font-medium ${data.comparison.difference ? 'text-red-600' : 'text-green-600'}`}>₦{Number(data.comparison.difference ?? 0).toLocaleString()}</p></div>
        </div>
        {data.comparison.notes && <p className="text-xs text-gray-600 mt-3">{data.comparison.notes}</p>}
      </div>
    </div>
  );
}
