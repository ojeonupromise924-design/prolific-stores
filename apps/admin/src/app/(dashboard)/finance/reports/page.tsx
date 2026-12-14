'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '../../../../store/auth-store';
import {
  getReportDashboard,
  listGeneratedReports,
  generateReport,
  regenerateReport,
  cancelReportGeneration,
  archiveReport,
  restoreReport,
  deleteReport,
  shareReport,
  downloadGeneratedReport,
  getReportHistory,
  getGeneratedReport,
  exportAllReports,
  type ReportDashboard,
  type GeneratedReportRow,
  type ReportHistoryRow,
} from '../../../../lib/finance';

import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  MoreVertical,
  PieChart,
  RefreshCw,
  RotateCcw,
  ShoppingCart,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';

// ── formatting ─────────────────────────────────────────────────────
const naira = (v: number) =>
  `₦${v.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

const compactNaira = (v: number) =>
  v >= 1_000_000
    ? `₦${(v / 1_000_000).toFixed(1)}M`
    : v >= 1_000
      ? `₦${(v / 1_000).toFixed(0)}K`
      : `₦${v.toFixed(0)}`;

const dateTime = (v: string | null) =>
  v ? new Date(v).toLocaleString('en-NG', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const pctLabel = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

// ── period presets ────────────────────────────────────────────────
const PERIODS = [
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'Last 90 days', days: 90 },
  { label: 'All time', days: null },
];

// ── Sparkline ─────────────────────────────────────────────────────
function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <div className="h-10" />;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 36 - ((v - min) / span) * 32;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="w-full h-10">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.6" />
    </svg>
  );
}

// ── KPI card ──────────────────────────────────────────────────────
function KpiCard({
  label,
  value,
  change,
  color,
  bg,
  values,
  icon,
}: {
  label: string;
  value: string;
  change: number;
  color: string;
  bg: string;
  values: number[];
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${bg}`}>{icon}</div>
        <span className={`text-xs font-semibold ${change >= 0 ? 'text-green-600' : 'text-red-600'}`}>
          {change >= 0 ? '↑' : '↓'} {pctLabel(change)}
        </span>
      </div>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-xl font-bold text-gray-900 mt-0.5">{value}</p>
      <div className="mt-2">
        <Sparkline values={values} color={color} />
      </div>
    </div>
  );
}

// ── Action menu ───────────────────────────────────────────────────
type ReportAction =
  | 'view'
  | 'download'
  | 'details'
  | 'regenerate'
  | 'share'
  | 'history'
  | 'archive'
  | 'restore'
  | 'delete'
  | 'retry'
  | 'error'
  | 'cancel';

function actionsForStatus(status: string): Array<{ key: ReportAction; label: string; danger?: boolean }> {
  switch (status) {
    case 'READY':
      return [
        { key: 'view', label: 'View Report' },
        { key: 'download', label: 'Download Report' },
        { key: 'details', label: 'View Report Details' },
        { key: 'regenerate', label: 'Regenerate Report' },
        { key: 'share', label: 'Share Report' },
        { key: 'history', label: 'View Generation History' },
        { key: 'archive', label: 'Archive Report' },
        { key: 'delete', label: 'Delete Report', danger: true },
      ];
    case 'PROCESSING':
      return [
        { key: 'details', label: 'View Report Details' },
        { key: 'history', label: 'Track Generation' },
        { key: 'cancel', label: 'Cancel Generation', danger: true },
      ];
    case 'FAILED':
      return [
        { key: 'error', label: 'View Error' },
        { key: 'details', label: 'View Report Details' },
        { key: 'retry', label: 'Retry Generation' },
        { key: 'delete', label: 'Delete Report', danger: true },
      ];
    case 'ARCHIVED':
      return [
        { key: 'view', label: 'View Report' },
        { key: 'download', label: 'Download Report' },
        { key: 'restore', label: 'Restore Report' },
      ];
    default:
      return [{ key: 'details', label: 'View Report Details' }];
  }
}

function ActionMenu({
  report,
  onAction,
}: {
  report: GeneratedReportRow;
  onAction: (action: ReportAction, report: GeneratedReportRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const actions = actionsForStatus(report.status);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="p-1.5 text-gray-400 hover:text-purple-600 transition-colors"
        aria-label="Report actions"
      >
        <MoreVertical size={16} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1 w-60 bg-white border border-gray-200 rounded-lg shadow-xl z-20 py-2">
            <div className="px-4 py-2 border-b border-gray-100">
              <p className="text-xs font-medium text-gray-900 truncate">{report.title}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">{dateTime(report.generatedAt)}</p>
            </div>
            {actions.map((a) => (
              <button
                key={a.key}
                onClick={() => {
                  setOpen(false);
                  onAction(a.key, report);
                }}
                className={`w-full text-left px-4 py-2 text-sm transition-colors ${
                  a.danger
                    ? 'text-red-600 hover:bg-red-50'
                    : 'text-gray-700 hover:bg-purple-50 hover:text-purple-700'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ── status pill ───────────────────────────────────────────────────
function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    READY: 'bg-green-50 text-green-700 border-green-100',
    PROCESSING: 'bg-blue-50 text-blue-700 border-blue-100',
    FAILED: 'bg-red-50 text-red-700 border-red-100',
    ARCHIVED: 'bg-gray-100 text-gray-600 border-gray-200',
  };
  return (
    <span className={`px-2 py-0.5 rounded text-[11px] font-medium border ${map[status] ?? map.READY}`}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

// ── modal ─────────────────────────────────────────────────────────
function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className={`bg-white rounded-xl shadow-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto`}>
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

// ── report type icon ──────────────────────────────────────────────
function typeIcon(type: string) {
  switch (type) {
    case 'SALES':
      return <BarChart3 size={18} />;
    case 'PAYOUT':
      return <Wallet size={18} />;
    case 'REFUND':
      return <RotateCcw size={18} />;
    case 'WALLET':
      return <Wallet size={18} />;
    case 'RECONCILIATION':
      return <RefreshCw size={18} />;
    case 'LEDGER':
      return <BookOpen size={18} />;
    default:
      return <FileText size={18} />;
  }
}

// ── page ──────────────────────────────────────────────────────────
export default function ReportsPage() {
  const store = useAuthStore();
  const accessToken = store?.accessToken ?? null;

  const [dashboard, setDashboard] = useState<ReportDashboard | null>(null);
  const [reports, setReports] = useState<GeneratedReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [modal, setModal] = useState<{
    type: 'view' | 'details' | 'history' | 'share' | 'error' | 'confirm-delete' | 'confirm-archive';
    report: GeneratedReportRow;
    history?: ReportHistoryRow[];
    shareUrl?: string;
    detail?: GeneratedReportRow;
  } | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const [dash, list] = await Promise.all([
        getReportDashboard(days, accessToken),
        listGeneratedReports({ page: 1, limit: 20 }, accessToken),
      ]);
      setDashboard(dash);
      setReports(list.data);
    } catch {
      setMessage('Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, [accessToken, days]);

    useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const kpiSeries = useMemo(() => {
    const ts = dashboard?.timeseries ?? [];
    if (ts.length === 0) return { rev: [] as number[], pay: [] as number[], ref: [] as number[] };
    return {
      rev: ts.map((t) => t.revenue),
      pay: ts.map((t) => t.payouts),
      ref: ts.map((t) => t.refunds),
    };
  }, [dashboard]);

  const notify = (msg: string) => {
    setMessage(msg);
    window.setTimeout(() => setMessage(null), 4000);
  };

  const downloadFile = (fileName: string, content: string, mime = 'text/csv') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (reportType: string) => {
    if (!accessToken) return;
    setBusy(true);
    try {
      const end = new Date();
      const start = new Date(end.getTime() - (days - 1) * 86_400_000);
      await generateReport(
        { reportType, periodStart: start.toISOString(), periodEnd: end.toISOString() },
        accessToken,
      );
      notify(`${reportType} report generated`);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (action: ReportAction, report: GeneratedReportRow) => {
    if (!accessToken) return;
    try {
      switch (action) {
        case 'view':
          setModal({ type: 'view', report });
          break;
        case 'download': {
          const file = await downloadGeneratedReport(report.id, accessToken);
          downloadFile(file.fileName, file.content, file.mime);
          notify('Report downloaded');
          break;
        }
        case 'details': {
          const detail = await getGeneratedReport(report.id, accessToken);
          setModal({ type: 'details', report, detail });
          break;
        }
        case 'regenerate':
          setBusy(true);
          await regenerateReport(report.id, accessToken);
          notify('Report regenerated');
          await load();
          break;
        case 'share': {
          const res = await shareReport(report.id, accessToken);
          setModal({ type: 'share', report, shareUrl: res.shareUrl });
          break;
        }
        case 'history': {
          const history = await getReportHistory(report.id, accessToken);
          setModal({ type: 'history', report, history });
          break;
        }
        case 'archive':
          setModal({ type: 'confirm-archive', report });
          break;
        case 'delete':
          setModal({ type: 'confirm-delete', report });
          break;
        case 'restore':
          setBusy(true);
          await restoreReport(report.id, accessToken);
          notify('Report restored');
          await load();
          break;
        case 'retry':
          setBusy(true);
          await regenerateReport(report.id, accessToken);
          notify('Retry started');
          await load();
          break;
        case 'error':
          setModal({ type: 'error', report });
          break;
        case 'cancel':
          setBusy(true);
          await cancelReportGeneration(report.id, accessToken);
          notify('Generation cancelled');
          await load();
          break;
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const confirmArchive = async () => {
    if (!modal) return;
    setBusy(true);
    try {
      await archiveReport(modal.report.id, accessToken);
      notify('Report archived');
      setModal(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Archive failed');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!modal) return;
    setBusy(true);
    try {
      await deleteReport(modal.report.id, accessToken);
      notify('Report deleted');
      setModal(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const handleExportAll = async () => {
    if (!accessToken) return;
    try {
      const file = await exportAllReports(accessToken);
      downloadFile(file.fileName, file.content, file.mime);
      notify('All reports exported');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed');
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-gray-500">
        Loading reports…
      </div>
    );
  }

  const k = dashboard?.kpis;

  return (
    <div className="p-6 space-y-6">
      {/* header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center">
            <BarChart3 size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
            <p className="text-sm text-gray-500">
              Get powerful insights into your store&apos;s financial performance.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="appearance-none bg-white border border-gray-200 rounded-lg pl-3 pr-9 py-2 text-sm text-gray-700 outline-none focus:ring-2 focus:ring-purple-500"
            >
              {PERIODS.map((p) => (
                <option key={p.label} value={p.days ?? 'all'}>
                  {p.label}
                </option>
              ))}
            </select>
            <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          <button
            onClick={handleExportAll}
            className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Download size={15} />
            Export All Reports
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg text-sm text-purple-800 flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-purple-600">
            <X size={15} />
          </button>
        </div>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Total Revenue"
          value={naira(k?.totalRevenue ?? 0)}
          change={k?.revenueChange ?? 0}
          color="#8b5cf6"
          bg="bg-purple-50 text-purple-600"
          values={kpiSeries.rev}
          icon={<BarChart3 size={18} />}
        />
        <KpiCard
          label="Total Orders"
          value={(k?.totalOrders ?? 0).toLocaleString()}
          change={k?.ordersChange ?? 0}
          color="#22c55e"
          bg="bg-green-50 text-green-600"
          values={kpiSeries.rev}
          icon={<ShoppingCart size={18} />}
        />
        <KpiCard
          label="Total Payouts"
          value={naira(k?.totalPayouts ?? 0)}
          change={k?.payoutsChange ?? 0}
          color="#f59e0b"
          bg="bg-amber-50 text-amber-600"
          values={kpiSeries.pay}
          icon={<Wallet size={18} />}
        />
        <KpiCard
          label="Active Customers"
          value={(k?.activeCustomers ?? 0).toLocaleString()}
          change={k?.customersChange ?? 0}
          color="#3b82f6"
          bg="bg-blue-50 text-blue-600"
          values={kpiSeries.rev}
          icon={<Users size={18} />}
        />
      </div>

      {/* charts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
              <BarChart3 size={16} className="text-purple-600" />
              Financial Performance Overview
            </h2>
            <div className="flex items-center gap-4 text-[11px] text-gray-600">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-600" />Revenue</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" />Payouts</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" />Refunds</span>
            </div>
          </div>
          <PerformanceChart data={dashboard?.timeseries ?? []} />
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2 mb-4">
            <PieChart size={16} className="text-purple-600" />
            Revenue by Channel
          </h2>
          <ChannelDonut
            data={dashboard?.revenueByChannel ?? []}
            total={k?.totalRevenue ?? 0}
          />
        </div>
      </div>

      {/* popular reports + history */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-purple-600" />
              Popular Reports
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(dashboard?.popularReports ?? []).map((r) => (
              <div key={r.type} className="border border-gray-200 rounded-lg p-4 hover:border-purple-300 transition-colors">
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                    {typeIcon(r.type)}
                  </span>
                  <p className="text-sm font-medium text-gray-900">{r.title}</p>
                </div>
                <p className="text-xs text-gray-500 mb-3">{r.description}</p>
                <button
                  onClick={() => void handleGenerate(r.type)}
                  disabled={busy}
                  className="flex items-center gap-1 text-xs font-medium text-purple-600 hover:text-purple-700 disabled:opacity-50"
                >
                  Generate <ArrowRight size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
              <Clock size={16} className="text-purple-600" />
              Report History
            </h2>
          </div>
          <div className="space-y-1">
            {reports.length === 0 && (
              <p className="text-sm text-gray-500 py-6 text-center">No reports generated yet.</p>
            )}
            {reports.slice(0, 8).map((r) => (
              <div key={r.id} className="flex items-center gap-2 py-2 border-b border-gray-50 last:border-0">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-gray-900 truncate">{r.title}</p>
                  <p className="text-[11px] text-gray-500">{dateTime(r.generatedAt ?? r.createdAt)}</p>
                </div>
                <StatusPill status={r.status} />
                {r.status === 'READY' && (
                  <button
                    onClick={() => void handleAction('download', r)}
                    className="p-1 text-gray-400 hover:text-purple-600"
                    aria-label="Download"
                  >
                    <Download size={14} />
                  </button>
                )}
                <ActionMenu report={r} onAction={(a, rep) => void handleAction(a, rep)} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* insights */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <BarChart3 size={16} className="text-purple-600" />
            Key Insights
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <InsightBox
              icon={<BarChart3 size={18} />}
              color="text-purple-600 bg-purple-50"
              value={pctLabel(dashboard?.insights.revenueGrowth ?? 0)}
              label="Revenue Growth"
              sub="vs previous period"
            />
            <InsightBox
              icon={<CheckCircle2 size={18} />}
              color="text-green-600 bg-green-50"
              value={`${(dashboard?.insights.reconciliationRate ?? 0).toFixed(1)}%`}
              label="Reconciliation Rate"
              sub="latest run"
            />
            <InsightBox
              icon={<Clock size={18} />}
              color="text-amber-600 bg-amber-50"
              value={`${(dashboard?.insights.avgPayoutTimeHours ?? 0).toFixed(1)}h`}
              label="Avg. Payout Time"
              sub="completed payouts"
            />
          </div>
        </div>

        <div className="bg-purple-50 border border-purple-100 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-gray-900">Need a custom report?</h3>
          <p className="text-xs text-gray-600 mt-1">
            Every report is generated from live ledger data for the selected period.
            Use Generate on any report above to produce a fresh CSV.
          </p>
          <button
            onClick={() => void handleGenerate('LEDGER')}
            disabled={busy}
            className="mt-4 flex items-center gap-1 text-xs font-medium text-purple-700 disabled:opacity-50"
          >
            Generate a Ledger Report <ArrowRight size={13} />
          </button>
        </div>
      </div>

      {/* ── modals ── */}
      {modal?.type === 'view' && (
        <Modal title={modal.report.title} onClose={() => setModal(null)} wide>
          <ReportSummary summary={modal.report.summary} />
        </Modal>
      )}

      {modal?.type === 'details' && (
        <Modal title="Report Details" onClose={() => setModal(null)}>
          <dl className="space-y-3 text-sm">
            <Detail k="Report" v={modal.detail?.title ?? modal.report.title} />
            <Detail k="Type" v={modal.report.reportType} />
            <Detail k="Status" v={<StatusPill status={modal.report.status} />} />
            <Detail k="Version" v={`v${modal.report.version}`} />
            <Detail k="Sensitivity" v={modal.report.sensitivity} />
            <Detail k="Period Start" v={dateTime(modal.report.periodStart)} />
            <Detail k="Period End" v={dateTime(modal.report.periodEnd)} />
            <Detail k="Rows" v={String(modal.report.rowCount)} />
            <Detail k="Generated By" v={modal.report.generatedBy ?? '—'} />
            <Detail k="Generated On" v={dateTime(modal.report.generatedAt)} />
            <Detail k="Data Sources" v="Ledger · Paystack · Settlements" />
          </dl>
        </Modal>
      )}

      {modal?.type === 'history' && (
        <Modal title="Generation History" onClose={() => setModal(null)} wide>
          <div className="space-y-2">
            {(modal.history ?? []).map((h) => (
              <div key={h.id} className="flex items-center justify-between border border-gray-200 rounded-lg p-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">Version {h.version}</p>
                  <p className="text-xs text-gray-500">{dateTime(h.generatedAt ?? h.createdAt)} · {h.rowCount} rows</p>
                  {h.errorMessage && <p className="text-xs text-red-600 mt-1">{h.errorMessage}</p>}
                </div>
                <StatusPill status={h.status} />
              </div>
            ))}
            {(modal.history ?? []).length === 0 && (
              <p className="text-sm text-gray-500">No history recorded.</p>
            )}
          </div>
        </Modal>
      )}

      {modal?.type === 'share' && (
        <Modal title="Share Report" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600 mb-3">Secure share link:</p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={`${typeof window !== 'undefined' ? window.location.origin : ''}${modal.shareUrl ?? ''}`}
              className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-xs text-gray-700"
            />
            <button
              onClick={() => {
                if (modal.shareUrl) {
                  void navigator.clipboard.writeText(
                    `${window.location.origin}${modal.shareUrl}`,
                  );
                  notify('Link copied');
                }
              }}
              className="px-3 py-2 bg-purple-600 text-white rounded-lg text-xs font-medium"
            >
              Copy
            </button>
          </div>
        </Modal>
      )}

      {modal?.type === 'error' && (
        <Modal title="Generation Error" onClose={() => setModal(null)}>
          <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg p-3">
            {modal.report.errorMessage ?? 'Unknown error'}
          </p>
        </Modal>
      )}

      {modal?.type === 'confirm-archive' && (
        <Modal title="Archive Report" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">
            Archive <span className="font-medium">{modal.report.title}</span>? It moves out of
            the active history but is not deleted.
          </p>
          <div className="flex gap-2 mt-5">
            <button onClick={() => setModal(null)} className="flex-1 border border-gray-200 rounded-lg py-2 text-sm">
              Cancel
            </button>
            <button
              onClick={() => void confirmArchive()}
              disabled={busy}
              className="flex-1 bg-purple-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50"
            >
              Archive
            </button>
          </div>
        </Modal>
      )}

      {modal?.type === 'confirm-delete' && (
        <Modal title="Delete Report" onClose={() => setModal(null)}>
          <p className="text-sm text-gray-600">
            Delete <span className="font-medium">{modal.report.title}</span>? This removes the
            report file only — underlying financial records are never deleted.
          </p>
          <div className="flex gap-2 mt-5">
            <button onClick={() => setModal(null)} className="flex-1 border border-gray-200 rounded-lg py-2 text-sm">
              Cancel
            </button>
            <button
              onClick={() => void confirmDelete()}
              disabled={busy}
              className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-1"
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── sub-components ────────────────────────────────────────────────
function Detail({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-gray-500">{k}</dt>
      <dd className="text-gray-900 font-medium text-right">{v}</dd>
    </div>
  );
}

function InsightBox({
  icon,
  color,
  value,
  label,
  sub,
}: {
  icon: React.ReactNode;
  color: string;
  value: string;
  label: string;
  sub: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${color}`}>{icon}</div>
      <div>
        <p className="text-lg font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-700">{label}</p>
        <p className="text-[11px] text-gray-500">{sub}</p>
      </div>
    </div>
  );
}

function ReportSummary({ summary }: { summary: Record<string, unknown> | null }) {
  if (!summary) return <p className="text-sm text-gray-500">No summary available.</p>;
  return (
    <div className="space-y-3">
      {Object.entries(summary).map(([key, value]) => (
        <div key={key} className="flex items-start justify-between border-b border-gray-100 pb-2">
          <span className="text-sm text-gray-500 capitalize">
            {key.replace(/([A-Z])/g, ' $1').trim()}
          </span>
          <span className="text-sm font-medium text-gray-900 text-right max-w-[60%] wrap-break-word">
            {typeof value === 'object' && value !== null
              ? JSON.stringify(value)
              : String(value ?? '—')}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── SVG line chart ────────────────────────────────────────────────
function PerformanceChart({
  data,
}: {
  data: Array<{ date: string; revenue: number; payouts: number; refunds: number }>;
}) {
  if (data.length === 0) {
    return <div className="h-64 flex items-center justify-center text-sm text-gray-400">No data for this period.</div>;
  }
  const W = 620;
  const H = 240;
  const pad = 36;
  const max = Math.max(...data.map((d) => Math.max(d.revenue, d.payouts, d.refunds)), 1);
  const px = (i: number) => pad + (i / Math.max(data.length - 1, 1)) * (W - pad * 2);
  const py = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const line = (key: 'revenue' | 'payouts' | 'refunds') =>
    data.map((d, i) => `${px(i).toFixed(1)},${py(d[key]).toFixed(1)}`).join(' ');
  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-64">
      {gridLines.map((g) => {
        const y = py(max * g);
        return (
          <g key={g}>
            <line x1={pad} y1={y} x2={W - pad} y2={y} stroke="#f1f5f9" strokeWidth="1" />
            <text x={4} y={y + 3} fontSize="9" fill="#94a3b8">
              {compactNaira(max * g)}
            </text>
          </g>
        );
      })}
      <polyline points={line('revenue')} fill="none" stroke="#8b5cf6" strokeWidth="2.5" />
      <polyline points={line('payouts')} fill="none" stroke="#3b82f6" strokeWidth="2" />
      <polyline points={line('refunds')} fill="none" stroke="#22c55e" strokeWidth="2" />
      {data.map((d, i) =>
        i % Math.ceil(data.length / 6) === 0 ? (
          <text key={d.date} x={px(i)} y={H - 12} fontSize="9" fill="#94a3b8" textAnchor="middle">
            {d.date.slice(5)}
          </text>
        ) : null,
      )}
    </svg>
  );
}

// ── donut ─────────────────────────────────────────────────────────
function ChannelDonut({
  data,
  total,
}: {
  data: Array<{ channel: string; amount: number; percentage: number }>;
  total: number;
}) {
 const colors = ['#8b5cf6', '#3b82f6', '#f59e0b'];
  const size = 170;
  const stroke = 26;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const segmentLengths = data.map((d) => (d.percentage / 100) * c);
  const segmentOffsets = segmentLengths.reduce<number[]>((acc, len, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + segmentLengths[i - 1]);
    return acc;
  }, []);

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
        {data.map((d, i) => {
          const len = segmentLengths[i];
          const dash = `${len} ${c - len}`;
          return (
            <circle
              key={d.channel}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={colors[i % colors.length]}
              strokeWidth={stroke}
              strokeDasharray={dash}
              strokeDashoffset={-segmentOffsets[i]}
            />
          );
        })}
      </svg>
      <div className="-mt-28 mb-14 text-center">
        <p className="text-xl font-bold text-gray-900">{compactNaira(total)}</p>
        <p className="text-[11px] text-gray-500">Total Revenue</p>
      </div>
      <div className="w-full space-y-2 mt-3">
        {data.map((d, i) => (
          <div key={d.channel} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-gray-600">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: colors[i % colors.length] }} />
              {d.channel}
            </span>
            <span className="font-medium text-gray-900">{d.percentage.toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}