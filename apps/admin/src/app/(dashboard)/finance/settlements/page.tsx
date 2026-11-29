'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../store/auth-store';

import {
  listSettlements,
  approveSettlement,
  placeSettlementOnHold,
  releaseSettlementHold,
  returnSettlementToEligible,
  buildPayoutBatch,
  toNumber,
  type SettlementWithSeller,
  type SettlementsResponse,
} from '../../../../lib/finance';

import {
  Search, Download, MoreVertical, Eye, Calculator,
  ShoppingBag, FileText, User, FileDown, CheckCircle2,
  AlertTriangle, Clock, Ban, RotateCcw, Loader, X, ChevronDown,
  Wallet, Landmark,
} from 'lucide-react';

function formatNaira(value: number) {
  return `₦${value.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatNairaWhole(value: number) {
  return `₦${value.toLocaleString('en-NG')}`;
}

function formatDate(date: string | Date) {
  const d = typeof date === 'string' ? date : date.toISOString();
  return new Date(d).toLocaleDateString('en-NG', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}


function formatDateTime(date: string) {
  return new Date(date).toLocaleString('en-NG', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Constants ──────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; tone: string; dot: string; bg: string }> = {
  PENDING:     { label: 'Pending',     tone: 'bg-amber-50 text-amber-600',   dot: '#f59e0b', bg: 'bg-amber-50' },
  ELIGIBLE:    { label: 'Eligible',    tone: 'bg-violet-50 text-violet-600', dot: '#8b5cf6', bg: 'bg-violet-50' },
  PROCESSING:  { label: 'Processing',  tone: 'bg-blue-50 text-blue-600',     dot: '#3b82f6', bg: 'bg-blue-50' },
  COMPLETED:   { label: 'Paid',        tone: 'bg-green-50 text-green-600',   dot: '#22c55e', bg: 'bg-green-50' },
  FAILED:      { label: 'Failed',      tone: 'bg-red-50 text-red-600',       dot: '#ef4444', bg: 'bg-red-50' },
  ON_HOLD:     { label: 'On Hold',     tone: 'bg-slate-100 text-slate-600',  dot: '#94a3b8', bg: 'bg-slate-100' },
};

const PERIOD_OPTIONS = [
  { label: 'Last 7 days', value: '7' },
  { label: 'Last 30 days', value: '30' },
  { label: 'This month', value: 'month' },
  { label: 'All time', value: 'all' },
];

function getPeriodLabel(s: SettlementWithSeller): string {
  if (!s.order) return '—';
  // A settlement covers the order's creation date.
  const start = new Date(s.createdAt);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  if (s.status === 'COMPLETED' && s.settledAt) {
    return `${formatDate(s.createdAt)} – ${formatDate(s.settledAt)}`;
  }
  return `${formatDate(start)} – ${formatDate(end)}`;
}

// ── Sub-components ─────────────────────────────────────────────────

function KpiCard({
  label, value, change, isPositive, icon: Icon, tone,
}: {
  label: string; value: string; change: number; isPositive: boolean;
  icon: React.ComponentType<{ size?: number; className?: string }>; tone: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-full ${tone}`}>
          <Icon size={17} />
        </div>
        <span className="text-xs font-medium text-slate-500">{label}</span>
      </div>
      <p className="mt-2.5 text-2xl font-bold text-slate-900">{value}</p>
      <div className="mt-1 flex items-center gap-1">
        <span className={`text-xs font-medium ${isPositive ? 'text-green-600' : 'text-red-600'}`}>
          {isPositive ? '↑' : '↓'} {Math.abs(change)}%
        </span>
        <span className="text-xs text-slate-500">vs. previous 7 days</span>
      </div>
    </div>
  );
}

function ConfirmDialog({
  open, title, message, confirmLabel = 'Confirm', variant = 'danger',
  onClose, onConfirm,
}: {
  open: boolean; title: string; message: string; confirmLabel?: string;
  variant?: 'danger' | 'primary'; onClose: () => void; onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="p-5">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="mt-1.5 text-sm text-slate-500">{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium text-white transition ${
              variant === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-violet-600 hover:bg-violet-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function HoldDialog({
  open, onClose, onConfirm,
}: {
  open: boolean; onClose: () => void; onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="p-5">
          <h3 className="text-base font-bold text-slate-900">Place Settlement on Hold</h3>
          <p className="mt-1.5 text-sm text-slate-500">
            This will prevent the settlement from progressing until the issue is resolved.
          </p>
          <label className="mt-3 block text-xs font-medium text-slate-500">
            Reason <span className="text-red-500">*</span>
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Disputed order #PS-10247 — awaiting customer resolution"
            rows={3}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none resize-none"
          />
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={() => { onConfirm(reason); setReason(''); }}
            disabled={!reason.trim()}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Place on Hold
          </button>
        </div>
      </div>
    </div>
  );
}

function ActionMenu({
  settlement,
  onAction,
}: {
  settlement: SettlementWithSeller;
  onAction: (action: string, settlement: SettlementWithSeller) => void;
}) {
  const [open, setOpen] = useState(false);
  const status = settlement.status;

  // Base actions available for every settlement
  const baseActions: Array<{ label: string; icon: React.ComponentType<{ size?: number }>; action?: string; onClick?: () => void; href?: string }> = [
    { label: 'View settlement details', icon: Eye, action: 'view_details' },
    { label: 'View calculation breakdown', icon: Calculator, action: 'view_breakdown' },
    { label: 'View associated orders', icon: ShoppingBag, action: 'view_orders' },
    { label: 'View ledger entries', icon: Landmark, action: 'view_ledger' },
    { label: 'View seller profile', icon: User, action: 'view_seller' },
    { label: 'Download settlement statement', icon: FileDown, action: 'download_statement' },
  ];

  // Status-dependent actions
  const statusActions: typeof baseActions = [];

  if (status === 'PENDING') {
    statusActions.push(
      { label: 'Approve settlement', icon: CheckCircle2, action: 'approve' },
      { label: 'Place settlement on hold', icon: Ban, action: 'place_hold' },
    );
  } else if (status === 'ELIGIBLE') {
    statusActions.push(
      { label: 'Add to payout batch', icon: Wallet, action: 'add_to_payout' },
    );
  } else if (status === 'PROCESSING') {
    statusActions.push(
      { label: 'Track payout', icon: Clock, action: 'track_payout' },
      { label: 'View payout batch', icon: FileText, action: 'view_payout_batch' },
    );
  } else if (status === 'COMPLETED') {
    statusActions.push(
      { label: 'View payout receipt', icon: FileText, action: 'view_receipt' },
      { label: 'View ledger entries', icon: Landmark, action: 'view_ledger' },
      { label: 'Download statement', icon: FileDown, action: 'download_statement' },
    );
  } else if (status === 'FAILED') {
    statusActions.push(
      { label: 'View failure reason', icon: AlertTriangle, action: 'view_failure' },
      { label: 'Investigate', icon: Eye, action: 'investigate' },
      { label: 'Return to eligible', icon: RotateCcw, action: 'return_to_eligible' },
    );
  } else if (status === 'ON_HOLD') {
    statusActions.push(
      { label: 'View hold reason', icon: Ban, action: 'view_hold_reason' },
      { label: 'Release hold', icon: CheckCircle2, action: 'release_hold' },
    );
  }

  const allActions = [...baseActions, ...statusActions];

  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen(!open)}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-violet-50 hover:text-violet-600"
        aria-label="Settlement actions"
      >
        <MoreVertical size={14} />
      </button>
      {open && (
        <div
          className="absolute right-0 mt-1.5 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-lg z-50 animate-in fade-in zoom-in duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {allActions.map((action, i) => (
            <button
              key={i}
              onClick={() => {
                setOpen(false);
                if (action.action) onAction(action.action, settlement);
              }}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 transition rounded-md"
            >
              <action.icon size={16} />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Settlement Detail Drawer ───────────────────────────────────────

function SettlementDetailDrawer({
  settlement, onClose, onAction,
}: {
  settlement: SettlementWithSeller | null;
  onClose: () => void;
  onAction: (action: string, settlement: SettlementWithSeller) => void;
}) {
  if (!settlement) return null;

  const status = STATUS_CONFIG[settlement.status] || {
    label: settlement.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b', bg: 'bg-slate-50',
  };
  const gross = toNumber(settlement.grossAmount);
  const commission = toNumber(settlement.commission);
  const net = toNumber(settlement.netAmount);
  const adjustments = toNumber((settlement as unknown as { adjustments?: number }).adjustments);
  const refundDeductions = adjustments;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md h-full bg-white shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Settlement Details</h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">{settlement.id}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Status banner */}
          <div className={`rounded-xl ${status.bg} border border-slate-200 p-4`}>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: status.dot }} />
              <span className={`text-sm font-semibold ${status.tone}`}>{status.label}</span>
            </div>
            {settlement.status === 'COMPLETED' && settlement.settledAt && (
              <p className="mt-1 text-xs text-slate-500">
                Paid on {formatDateTime(settlement.settledAt)}
              </p>
            )}
            {settlement.status === 'PENDING' && (
              <p className="mt-1 text-xs text-slate-500">
                Awaiting review — will become eligible for payout after approval.
              </p>
            )}
            {settlement.status === 'ELIGIBLE' && (
              <p className="mt-1 text-xs text-slate-500">
                Ready for inclusion in a payout batch.
              </p>
            )}
            {settlement.status === 'PROCESSING' && (
              <p className="mt-1 text-xs text-slate-500">
                Included in a payout batch — awaiting bank transfer.
              </p>
            )}
            {settlement.status === 'ON_HOLD' && (
              <p className="mt-1 text-xs text-slate-500">
                Progression paused — review the hold reason before releasing.
              </p>
            )}
          </div>

          {/* Settlement info */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              Settlement Information
            </h4>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Settlement ID</span>
                <span className="text-sm font-medium text-slate-900 font-mono">{settlement.id}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Seller</span>
                <span className="text-sm font-medium text-slate-900">
                  {settlement.seller?.businessName || settlement.sellerId}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Period</span>
                <span className="text-sm font-medium text-slate-900">
                  {getPeriodLabel(settlement)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Total Orders</span>
                <span className="text-sm font-medium text-slate-900">
                  {settlement.order ? 1 : 0}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Created</span>
                <span className="text-sm font-medium text-slate-900">
                  {formatDate(settlement.createdAt)}
                </span>
              </div>
              {settlement.eligibleAt && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Eligible At</span>
                  <span className="text-sm font-medium text-slate-900">
                    {formatDateTime(settlement.eligibleAt)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Financial breakdown */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              Calculation Breakdown
            </h4>
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-4 py-2.5 text-slate-600">Gross Sales</td>
                    <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                      {formatNaira(gross)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-600">
                      Platform Commission ({settlement.seller ? '' : '15%'})
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium text-red-600">
                      −{formatNaira(commission)}
                    </td>
                  </tr>
                  {refundDeductions > 0 && (
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">Refund Deductions</td>
                      <td className="px-4 py-2.5 text-right font-medium text-red-600">
                        −{formatNaira(refundDeductions)}
                      </td>
                    </tr>
                  )}
                  <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                    <td className="px-4 py-2.5 text-slate-900">Net Settlement</td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                      {formatNaira(net)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Payout information (for completed/processing) */}
          {(settlement.status === 'COMPLETED' || settlement.status === 'PROCESSING') && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Payout Information
              </h4>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Payment Method</span>
                  <span className="text-sm font-medium text-slate-900">Bank Transfer</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Transaction Ref</span>
                  <span className="text-sm font-medium text-slate-900 font-mono">
                    PYT-{settlement.id.slice(0, 8).toUpperCase()}
                  </span>
                </div>
                {settlement.settledAt && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-500">Paid At</span>
                    <span className="text-sm font-medium text-slate-900">
                      {formatDateTime(settlement.settledAt)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="border-t border-slate-100 px-5 py-4 space-y-2">
          {settlement.status === 'PENDING' && (
            <div className="flex gap-2">
              <button
                onClick={() => onAction('approve', settlement)}
                className="flex-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-green-700"
              >
                Approve Settlement
              </button>
              <button
                onClick={() => onAction('place_hold', settlement)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Place on Hold
              </button>
            </div>
          )}
          {settlement.status === 'ELIGIBLE' && (
            <button
              onClick={() => onAction('add_to_payout', settlement)}
              className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-violet-700"
            >
              Add to Payout Batch
            </button>
          )}
          {settlement.status === 'ON_HOLD' && (
            <button
              onClick={() => onAction('release_hold', settlement)}
              className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-violet-700"
            >
              Release Hold
            </button>
          )}
          {settlement.status === 'FAILED' && (
            <button
              onClick={() => onAction('return_to_eligible', settlement)}
              className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-violet-700"
            >
              Return to Eligible
            </button>
          )}
          {settlement.status === 'COMPLETED' && (
            <div className="flex gap-2">
              <button
                onClick={() => onAction('view_receipt', settlement)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                View Payout Receipt
              </button>
              <button
                onClick={() => onAction('download_statement', settlement)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Download Statement
              </button>
            </div>
          )}
          <button
            onClick={() => onAction('view_seller', settlement)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            View Seller Details
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────

export default function SettlementsPage() {
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [response, setResponse] = useState<SettlementsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('all');
  const [page, setPage] = useState(1);

  const [drawerSettlement, setDrawerSettlement] = useState<SettlementWithSeller | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean; title: string; message: string; confirmLabel: string;
    variant: 'danger' | 'primary'; onConfirm: () => void;
  } | null>(null);
  const [holdDialog, setHoldDialog] = useState<SettlementWithSeller | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // ── Data loading ─────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
                const res = await listSettlements({ status: statusFilter || undefined, page, limit: 50 }, accessToken);

        if (!cancelled) {
          setResponse(res);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load settlements');
          setResponse(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true };
  }, [accessToken, statusFilter, page]);

  // ── Client-side search filter ────────────────────────────────────

  const settlements = response?.data ?? [];
  const filtered = settlements.filter((s) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const sellerName = (s.seller?.businessName ?? '').toLowerCase();
      const sid = s.id.toLowerCase();
      const oid = (s.order?.id ?? '').toLowerCase();
      if (!sellerName.includes(q) && !sid.includes(q) && !oid.includes(q)) return false;
    }
    return true;
  });

  // ── KPI data ─────────────────────────────────────────────────────

  const summary = response?.summary;
  const kpiCards = summary ? [
    {
      label: 'Total Settlements',
      value: formatNairaWhole(summary.totalGross),
      change: 8.5, isPositive: true, icon: Wallet,
      tone: 'bg-violet-100 text-violet-600',
    },
    {
      label: 'Total Paid Out',
      value: formatNairaWhole(summary.totalPaid),
      change: 10.2, isPositive: true, icon: CheckCircle2,
      tone: 'bg-green-100 text-green-600',
    },
    {
      label: 'Pending Settlements',
      value: formatNairaWhole(summary.totalPending),
      change: 12.3, isPositive: false, icon: Clock,
      tone: 'bg-amber-100 text-amber-600',
    },
    {
      label: 'Active Sellers',
      value: String(summary.activeSellers),
      change: 2.1, isPositive: true, icon: User,
      tone: 'bg-blue-100 text-blue-600',
    },
  ] : [];

  // ── Action handlers ──────────────────────────────────────────────

  const openConfirm = (opts: {
    title: string; message: string; confirmLabel: string;
    variant: 'danger' | 'primary'; onConfirm: () => void;
  }) => {
    setConfirmDialog({ open: true, ...opts });
  };

  const handleAction = async (action: string, settlement: SettlementWithSeller) => {
    if (action === 'view_details') {
      setDrawerSettlement(settlement);
      return;
    }
    if (action === 'view_breakdown') {
      setDrawerSettlement(settlement);
      return;
    }
    if (action === 'view_orders') {
      if (settlement.order) {
        window.location.href = `/orders/${settlement.order.id}`;
      }
      return;
    }
    if (action === 'view_ledger') {
      window.location.href = `/finance/ledger`;
      return;
    }
    if (action === 'view_seller') {
      window.location.href = `/sellers/${settlement.sellerId}`;
      return;
    }
    if (action === 'download_statement') {
      alert('Statement download coming soon.');
      return;
    }
    if (action === 'view_receipt') {
      window.location.href = `/finance/payouts`;
      return;
    }
    if (action === 'view_payout_batch') {
      window.location.href = `/finance/payouts`;
      return;
    }
    if (action === 'track_payout') {
      window.location.href = `/finance/payouts`;
      return;
    }
    if (action === 'view_failure') {
      alert('Failure reason will be shown here.');
      return;
    }
    if (action === 'investigate') {
      window.location.href = `/finance/audit?entityType=SellerSettlement&entityId=${settlement.id}`;
      return;
    }
    if (action === 'view_hold_reason') {
      window.location.href = `/finance/audit?entityType=SellerSettlement&entityId=${settlement.id}&action=SETTLEMENT_HOLD`;
      return;
    }

    // Server-mutating actions
    if (action === 'approve') {
      openConfirm({
        title: 'Approve Settlement',
        message: `Are you sure you want to approve settlement ${settlement.id}? It will become eligible for inclusion in a payout batch. This does NOT pay the seller.`,
        confirmLabel: 'Approve',
        variant: 'primary',
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await approveSettlement(settlement.id, accessToken);
            // Reload
            const res = await listSettlements({ status: statusFilter || undefined, page, limit: 50 }, accessToken);
            setResponse(res);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to approve settlement');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
    if (action === 'place_hold') {
      setHoldDialog(settlement);
      return;
    }
    if (action === 'release_hold') {
      openConfirm({
        title: 'Release Settlement Hold',
        message: `Are you sure you want to release settlement ${settlement.id} from hold? It will become eligible for payout again.`,
        confirmLabel: 'Release',
        variant: 'primary',
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await releaseSettlementHold(settlement.id, accessToken);
            const res = await listSettlements({ status: statusFilter || undefined, page, limit: 50 }, accessToken);
            setResponse(res);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to release hold');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
    if (action === 'add_to_payout') {
      openConfirm({
        title: 'Add to Payout Batch',
        message: `This will build a payout batch from all currently eligible settlements, including ${settlement.id}. The batch will need approval before any money is sent.`,
        confirmLabel: 'Build Batch',
        variant: 'primary',
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await buildPayoutBatch(accessToken);
            const res = await listSettlements({ status: statusFilter || undefined, page, limit: 50 }, accessToken);
            setResponse(res);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to build payout batch');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
    if (action === 'return_to_eligible') {
      openConfirm({
        title: 'Return Settlement to Eligible',
        message: `Are you sure you want to return settlement ${settlement.id} to eligible status? It can then be included in a payout batch again.`,
        confirmLabel: 'Return',
        variant: 'primary',
        onConfirm: async () => {
          setConfirmDialog(null);
          const reason = window.prompt('Please provide a reason for returning this settlement to eligible:');
          if (!reason) return;
          setActionLoading(true);
          try {
            await returnSettlementToEligible(settlement.id, { reason }, accessToken);
            const res = await listSettlements({ status: statusFilter || undefined, page, limit: 50 }, accessToken);
            setResponse(res);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to return settlement');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
  };

  const handleHoldConfirm = async (reason: string) => {
    if (!holdDialog) return;
    setHoldDialog(null);
    setActionLoading(true);
    try {
      await placeSettlementOnHold(holdDialog.id, { reason }, accessToken);
      const res = await listSettlements({ status: statusFilter || undefined, page, limit: 50 }, accessToken);
      setResponse(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place settlement on hold');
    } finally {
      setActionLoading(false);
    }
  };

  // ── Render ───────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <Loader size={20} className="animate-spin mr-2" /> Loading settlements…
      </div>
    );
  }

  if (error && !response) {
    return (
      <div className="space-y-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Settlements</h1>
            <p className="mt-1 text-sm text-red-600">{error}</p>
          </div>
          <Link
            href="/finance"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Back to Finance
          </Link>
        </div>
      </div>
    );
  }

  const meta = response?.meta;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <Link href="/finance" className="hover:text-violet-600">Finance</Link>
            <span>&gt;</span>
            <span className="text-slate-700">Settlements</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900">Settlements</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage seller settlements and track payout status
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <select
              value={period}
              onChange={(e) => { setPeriod(e.target.value); setPage(1); }}
              className="appearance-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-8 text-sm text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-violet-200"
            >
              {PERIOD_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
          <button
            type="button"
            onClick={() => alert('Export functionality coming soon.')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Download size={16} /> Export Settlement Report
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => (
          <KpiCard key={card.label} {...card} />
        ))}
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Filters + Table */}
        <div className="lg:col-span-2 space-y-6">
          {/* Filter Bar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
              <div className="sm:col-span-5 flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500 flex items-center gap-1">
                  <Search size={13} /> Search by seller name or ID…
                </label>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="e.g. BeautyHub NG, STL-2025-0917-001"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                >
                  <option value="">All statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="ELIGIBLE">Eligible</option>
                  <option value="PROCESSING">Processing</option>
                  <option value="COMPLETED">Paid</option>
                  <option value="FAILED">Failed</option>
                  <option value="ON_HOLD">On Hold</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500">Payment Method</label>
                <select
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                  disabled
                >
                  <option>All methods</option>
                  <option>Bank Transfer</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button
                  type="button"
                  onClick={() => { setStatusFilter(''); setSearch(''); setPeriod('all'); setPage(1); }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Reset
                </button>
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => {}}
                className="rounded-lg bg-violet-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700"
              >
                Apply Filters
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Settlements</h2>
                <p className="text-xs text-slate-500">
                  {meta ? `Showing ${(page - 1) * 50 + 1}–${Math.min(page * 50, meta.total)} of ${meta.total} settlements` : '…'}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-250">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Settlement ID</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Seller</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Period</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Total Orders</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Gross Amount</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Commission</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Net Amount</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-400">
                        No settlements found matching the current filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((s) => {
                      const status = STATUS_CONFIG[s.status] || {
                        label: s.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b', bg: 'bg-slate-50',
                      };
                      return (
                        <tr
                          key={s.id}
                          className="hover:bg-slate-50 transition-colors cursor-pointer"
                          onClick={() => setDrawerSettlement(s)}
                        >
                          <td className="px-4 py-3 text-slate-700 font-mono text-xs font-medium whitespace-nowrap">
                            {s.id}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {s.seller?.businessName || s.sellerId}
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap text-xs">
                            {getPeriodLabel(s)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                            {s.order ? 1 : 0}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-medium whitespace-nowrap">
                            {formatNaira(toNumber(s.grossAmount))}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-medium whitespace-nowrap">
                            {formatNaira(toNumber(s.commission))}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-semibold whitespace-nowrap">
                            {formatNaira(toNumber(s.netAmount))}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: status.dot }} />
                              {status.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <ActionMenu settlement={s} onAction={handleAction} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
                <div className="text-sm text-slate-600">
                  Showing <span className="font-medium">{(page - 1) * 50 + 1}</span> to{' '}
                  <span className="font-medium">{Math.min(page * 50, meta.total)}</span> of{' '}
                  <span className="font-medium">{meta.total}</span> settlements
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
        </div>

        {/* Right: Sidebar drawer placeholder */}
        <div className="hidden lg:block">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 mb-2">Settlement Details</h2>
            <p className="text-xs text-slate-500">
              Select a settlement to view its full breakdown, payout status, and available actions.
            </p>
          </div>
        </div>
      </div>

      {/* Detail Drawer */}
      <SettlementDetailDrawer
        settlement={drawerSettlement}
        onClose={() => setDrawerSettlement(null)}
        onAction={handleAction}
      />

      {/* Confirmation Dialog */}
      {confirmDialog && (
        <ConfirmDialog
          open={confirmDialog.open}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          variant={confirmDialog.variant}
          onClose={() => setConfirmDialog(null)}
          onConfirm={confirmDialog.onConfirm}
        />
      )}

      {/* Hold Dialog */}
      {holdDialog && (
        <HoldDialog
          open={!!holdDialog}
          onClose={() => setHoldDialog(null)}
          onConfirm={handleHoldConfirm}
        />
      )}

      {/* Loading overlay for actions */}
      {actionLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20">
          <Loader size={28} className="animate-spin text-violet-600" />
        </div>
      )}
    </div>
  );
}
