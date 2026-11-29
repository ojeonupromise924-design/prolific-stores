'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '../../../../store/auth-store';

import {
  listRefunds,
  rejectRefund,
  executeRefund,
  retryRefund,
  approveRefund,
  toNumber,
  type RefundRow,
  type RefundsResponse,
} from '../../../../lib/finance';

import {
  Search, Download, MoreVertical, Eye, User, Calculator,
  ShoppingBag, FileText, FileDown, CheckCircle2,
  AlertTriangle, Clock, Ban, RotateCcw, Loader, X, ChevronDown,
  Flag, Wallet,
} from 'lucide-react';

function formatNaira(value: number) {
  return `₦${value.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatNairaWhole(value: number) {
  return `₦${value.toLocaleString('en-NG')}`;
}

function formatDateTime(date: string | null | undefined) {
  if (!date) return '—';
  return new Date(date).toLocaleString('en-NG', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Constants ──────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; tone: string; dot: string; bg: string }> = {
  REQUESTED:   { label: 'Requested',   tone: 'bg-amber-50 text-amber-600',   dot: '#f59e0b', bg: 'bg-amber-50' },
  REVIEWING:   { label: 'Reviewing',   tone: 'bg-blue-50 text-blue-600',     dot: '#3b82f6', bg: 'bg-blue-50' },
  APPROVED:    { label: 'Approved',    tone: 'bg-violet-50 text-violet-600', dot: '#8b5cf6', bg: 'bg-violet-50' },
  PROCESSING:  { label: 'Processing',  tone: 'bg-blue-50 text-blue-600',     dot: '#3b82f6', bg: 'bg-blue-50' },
  COMPLETED:   { label: 'Completed',   tone: 'bg-green-50 text-green-600',   dot: '#22c55e', bg: 'bg-green-50' },
  FAILED:      { label: 'Failed',      tone: 'bg-red-50 text-red-600',       dot: '#ef4444', bg: 'bg-red-50' },
  REJECTED:    { label: 'Rejected',    tone: 'bg-red-50 text-red-600',       dot: '#ef4444', bg: 'bg-red-50' },
  CANCELLED:   { label: 'Cancelled',   tone: 'bg-slate-100 text-slate-600',  dot: '#94a3b8', bg: 'bg-slate-100' },
  REVERSED:    { label: 'Reversed',    tone: 'bg-slate-100 text-slate-600',  dot: '#94a3b8', bg: 'bg-slate-100' },
};

const STATUS_OPTIONS = [
  { label: 'All statuses', value: '' },
  { label: 'Requested', value: 'REQUESTED' },
  { label: 'Reviewing', value: 'REVIEWING' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Processing', value: 'PROCESSING' },
  { label: 'Completed', value: 'COMPLETED' },
  { label: 'Failed', value: 'FAILED' },
  { label: 'Rejected', value: 'REJECTED' },
  { label: 'Reversed', value: 'REVERSED' },
];

const DATE_RANGE_OPTIONS = [
  { label: 'Last 7 days', value: '7' },
  { label: 'Last 30 days', value: '30' },
  { label: 'This month', value: 'month' },
  { label: 'All time', value: 'all' },
];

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
  details, onClose, onConfirm,
}: {
  open: boolean; title: string; message: string; confirmLabel?: string;
  variant?: 'danger' | 'primary';
  details?: Array<{ label: string; value: string }>;
  onClose: () => void; onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="p-5">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="mt-1.5 text-sm text-slate-500">{message}</p>
          {details && details.length > 0 && (
            <div className="mt-4 rounded-lg border border-slate-200 divide-y divide-slate-100">
              {details.map((d, i) => (
                <div key={i} className="flex items-center justify-between px-3 py-2">
                  <span className="text-xs text-slate-500">{d.label}</span>
                  <span className="text-sm font-medium text-slate-900">{d.value}</span>
                </div>
              ))}
            </div>
          )}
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

function RejectDialog({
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
          <h3 className="text-base font-bold text-slate-900">Reject Refund</h3>
          <p className="mt-1.5 text-sm text-slate-500">
            A reason is required when rejecting a refund request.
          </p>
          <label className="mt-3 block text-xs font-medium text-slate-500">
            Reason <span className="text-red-500">*</span>
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Insufficient evidence — order was delivered as described"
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
            className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Reject Refund
          </button>
        </div>
      </div>
    </div>
  );
}

function ActionMenu({
  refund,
  onAction,
}: {
  refund: RefundRow;
  onAction: (action: string, refund: RefundRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const status = refund.status;

  const baseActions: Array<{ label: string; icon: React.ComponentType<{ size?: number }>; action: string }> = [
    { label: 'View refund details', icon: Eye, action: 'view_details' },
    { label: 'View customer profile', icon: User, action: 'view_customer' },
    { label: 'View associated order', icon: ShoppingBag, action: 'view_order' },
    { label: 'View original payment', icon: FileText, action: 'view_payment' },
    { label: 'View refund calculation breakdown', icon: Calculator, action: 'view_breakdown' },
    { label: 'View ledger entries', icon: Wallet, action: 'view_ledger' },
    { label: 'Download refund receipt', icon: FileDown, action: 'download_receipt' },
    { label: 'View refund history', icon: FileText, action: 'view_history' },
    { label: 'Flag for investigation', icon: Flag, action: 'flag_investigation' },
  ];

  const statusActions: typeof baseActions = [];

  if (status === 'REQUESTED') {
    statusActions.push(
      { label: 'Approve refund', icon: CheckCircle2, action: 'approve' },
      { label: 'Reject refund', icon: Ban, action: 'reject' },
    );
  } else if (status === 'REVIEWING') {
    statusActions.push(
      { label: 'Approve refund', icon: CheckCircle2, action: 'approve' },
      { label: 'Reject refund', icon: Ban, action: 'reject' },
      { label: 'Flag for investigation', icon: Flag, action: 'flag_investigation' },
    );
  } else if (status === 'APPROVED') {
    statusActions.push(
      { label: 'Process refund', icon: Wallet, action: 'process' },
    );
  } else if (status === 'PROCESSING') {
    statusActions.push(
      { label: 'Track refund', icon: Clock, action: 'track_refund' },
      { label: 'View payment provider reference', icon: FileText, action: 'view_provider_ref' },
    );
  } else if (status === 'COMPLETED') {
    statusActions.push(
      { label: 'View details', icon: Eye, action: 'view_details' },
      { label: 'Download refund receipt', icon: FileDown, action: 'download_receipt' },
      { label: 'View ledger entries', icon: Wallet, action: 'view_ledger' },
    );
  } else if (status === 'FAILED') {
    statusActions.push(
      { label: 'View failure reason', icon: AlertTriangle, action: 'view_failure' },
      { label: 'Retry refund', icon: RotateCcw, action: 'retry' },
      { label: 'Flag for investigation', icon: Flag, action: 'flag_investigation' },
    );
  } else if (status === 'REJECTED') {
    statusActions.push(
      { label: 'View rejection reason', icon: AlertTriangle, action: 'view_rejection' },
      { label: 'View refund history', icon: FileText, action: 'view_history' },
    );
  } else if (status === 'REVERSED') {
    statusActions.push(
      { label: 'View reversal details', icon: RotateCcw, action: 'view_reversal' },
      { label: 'View ledger entries', icon: Wallet, action: 'view_ledger' },
    );
  }

  const allActions = [...baseActions, ...statusActions];

  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen(!open)}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-violet-50 hover:text-violet-600"
        aria-label="Refund actions"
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
                onAction(action.action, refund);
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

// ── Refund Detail Drawer ───────────────────────────────────────────

function RefundDetailDrawer({
  refund, onClose, onAction,
}: {
  refund: RefundRow | null;
  onClose: () => void;
  onAction: (action: string, refund: RefundRow) => void;
}) {
  if (!refund) return null;

  const status = STATUS_CONFIG[refund.status] || {
    label: refund.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b', bg: 'bg-slate-50',
  };
  const amount = toNumber(refund.amount);
  const order = refund.order;
  const payment = refund.payment;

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
            <h3 className="text-base font-bold text-slate-900">Refund Details</h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">{refund.reference}</p>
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
            {refund.status === 'COMPLETED' && refund.completedAt && (
              <p className="mt-1 text-xs text-slate-500">
                Completed at {formatDateTime(refund.completedAt)}
              </p>
            )}
            {refund.status === 'PROCESSING' && (
              <p className="mt-1 text-xs text-slate-500">
                Refund is being processed with the payment provider.
              </p>
            )}
            {refund.status === 'FAILED' && refund.failureReason && (
              <p className="mt-1 text-xs text-red-600">
                Reason: {refund.failureReason}
              </p>
            )}
            {refund.status === 'REJECTED' && refund.failureReason && (
              <p className="mt-1 text-xs text-red-600">
                Rejection reason: {refund.failureReason}
              </p>
            )}
            {refund.status === 'REQUESTED' && (
              <p className="mt-1 text-xs text-slate-500">
                Awaiting finance review and approval.
              </p>
            )}
          </div>

          {/* Refund info */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              Refund Information
            </h4>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Refund ID</span>
                <span className="text-sm font-medium text-slate-900 font-mono">{refund.reference}</span>
              </div>
              {order && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Order ID</span>
                  <span className="text-sm font-medium text-slate-900 font-mono">{order.id}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Customer</span>
                <span className="text-sm font-medium text-slate-900">
                  {order?.user ? `${order.user.firstName} ${order.user.lastName}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Amount</span>
                <span className="text-sm font-bold text-slate-900">{formatNaira(amount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Refund Method</span>
                <span className="text-sm font-medium text-slate-900">
                  {payment ? (payment.status === 'COMPLETED' ? 'Original Payment Method' : 'Wallet Credit') : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Reason</span>
                <span className="text-sm font-medium text-slate-900">{refund.reason}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Requested</span>
                <span className="text-sm font-medium text-slate-900">
                  {formatDateTime(refund.requestedAt)}
                </span>
              </div>
              {refund.approvedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Approved</span>
                  <span className="text-sm font-medium text-slate-900">{formatDateTime(refund.approvedAt)}</span>
                </div>
              )}
              {refund.providerReference && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Provider Reference</span>
                  <span className="text-sm font-medium text-slate-900 font-mono">{refund.providerReference}</span>
                </div>
              )}
            </div>
          </div>

          {/* Calculation breakdown */}
          {order && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Calculation Breakdown
              </h4>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">Order Total</td>
                      <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                        {formatNaira(toNumber(order.total))}
                      </td>
                    </tr>
                    <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                      <td className="px-4 py-2.5 text-slate-900">Refund Amount</td>
                      <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                        {formatNaira(amount)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Ledger entries */}
          {refund.financialTransaction && refund.financialTransaction.ledgerEntries && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Ledger Entries
              </h4>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left">
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">#</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">Account</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Debit</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Credit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {refund.financialTransaction.ledgerEntries.map((e) => (
                      <tr key={e.lineNumber}>
                        <td className="px-3 py-2 text-slate-400 text-xs">{e.lineNumber}</td>
                        <td className="px-3 py-2 text-slate-700 text-xs font-medium">{e.accountCode}</td>
                        <td className="px-3 py-2 text-right text-slate-700 text-xs">
                          {toNumber(e.debit) > 0 ? formatNaira(toNumber(e.debit)) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700 text-xs">
                          {toNumber(e.credit) > 0 ? formatNaira(toNumber(e.credit)) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="border-t border-slate-100 px-5 py-4 space-y-2">
          {refund.status === 'REQUESTED' && (
            <div className="flex gap-2">
              <button
                onClick={() => onAction('approve', refund)}
                className="flex-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-green-700"
              >
                Approve Refund
              </button>
              <button
                onClick={() => onAction('reject', refund)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Reject
              </button>
            </div>
          )}
          {refund.status === 'APPROVED' && (
            <button
              onClick={() => onAction('process', refund)}
              className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-violet-700"
            >
              Process Refund
            </button>
          )}
          {refund.status === 'FAILED' && (
            <button
              onClick={() => onAction('retry', refund)}
              className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-violet-700"
            >
              Retry Refund
            </button>
          )}
          <button
            onClick={() => onAction('view_customer', refund)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            View Customer Details
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────

export default function RefundsPage() {
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);
  const router = useRouter();

  const [response, setResponse] = useState<RefundsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [page, setPage] = useState(1);

  const [drawerRefund, setDrawerRefund] = useState<RefundRow | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean; title: string; message: string; confirmLabel: string;
    variant: 'danger' | 'primary';
    details: Array<{ label: string; value: string }>;
    onConfirm: () => void;
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<RefundRow | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // ── Data loading ─────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await listRefunds(
          { status: statusFilter || undefined, page, limit: 50 },
          accessToken,
        );
        if (!cancelled) setResponse(res);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load refunds');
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

  const refunds = response?.data ?? [];
  const filtered = refunds.filter((r) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const custName = (r.order?.user
        ? `${r.order.user.firstName} ${r.order.user.lastName}`.toLowerCase()
        : ''
      );
      const ref = r.reference.toLowerCase();
      const oid = (r.orderId ?? '').toLowerCase();
      if (!custName.includes(q) && !ref.includes(q) && !oid.includes(q)) return false;
    }
    return true;
  });

  // ── KPI data ─────────────────────────────────────────────────────

  const kpiCards = [
    {
      label: 'Total Refunds',
      value: formatNairaWhole(refunds.reduce((s, r) => s + toNumber(r.amount), 0)),
      change: 8.3, isPositive: true, icon: Wallet,
      tone: 'bg-violet-100 text-violet-600',
    },
    {
      label: 'Successful Refunds',
      value: formatNairaWhole(refunds.filter((r) => r.status === 'COMPLETED').reduce((s, r) => s + toNumber(r.amount), 0)),
      change: 12.1, isPositive: true, icon: CheckCircle2,
      tone: 'bg-green-100 text-green-600',
    },
    {
      label: 'Pending Refunds',
      value: formatNairaWhole(refunds.filter((r) => r.status === 'PENDING' || r.status === 'REQUESTED').reduce((s, r) => s + toNumber(r.amount), 0)),
      change: 16.7, isPositive: false, icon: Clock,
      tone: 'bg-amber-100 text-amber-600',
    },
    {
      label: 'Refund Requests',
      value: String(refunds.length),
      change: 5.1, isPositive: true, icon: User,
      tone: 'bg-blue-100 text-blue-600',
    },
  ];

  // ── Action handlers ──────────────────────────────────────────────

  const openConfirm = (opts: {
    title: string; message: string; confirmLabel: string;
    variant: 'danger' | 'primary';
    details: Array<{ label: string; value: string }>;
    onConfirm: () => void;
  }) => {
    setConfirmDialog({ open: true, ...opts });
  };

  const reload = async () => {
    const res = await listRefunds(
      { status: statusFilter || undefined, page, limit: 50 },
      accessToken,
    );
    setResponse(res);
  };

  const handleAction = async (action: string, refund: RefundRow) => {
    if (action === 'view_details') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'view_customer') {
      const userId = refund.order?.user?.id;
      if (userId) router.push(`/customers/${userId}`);
      else router.push('/customers');
      return;
    }
    if (action === 'view_order') {
      if (refund.orderId) router.push(`/orders/${refund.orderId}`);
      return;
    }
    if (action === 'view_payment') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'view_breakdown') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'view_ledger') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'download_receipt') {
      alert('Refund receipt download coming soon.');
      return;
    }
    if (action === 'view_history') {
      router.push(`/finance/audit?entityType=Refund&entityId=${refund.id}`);
      return;
    }
    if (action === 'flag_investigation') {
      router.push(`/finance/audit?entityType=Refund&entityId=${refund.id}&action=REFUND_*`);
      return;
    }
    if (action === 'track_refund') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'view_provider_ref') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'view_failure') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'view_rejection') {
      setDrawerRefund(refund);
      return;
    }
    if (action === 'view_reversal') {
      setDrawerRefund(refund);
      return;
    }

    // Server-mutating actions
    if (action === 'approve') {
      openConfirm({
        title: 'Approve Refund',
        message: `Are you sure you want to approve refund ${refund.reference}? It will become eligible for processing.`,
        confirmLabel: 'Approve',
        variant: 'primary',
        details: [
          { label: 'Customer', value: refund.order?.user ? `${refund.order.user.firstName} ${refund.order.user.lastName}` : '—' },
          { label: 'Amount', value: formatNaira(toNumber(refund.amount)) },
          { label: 'Refund Ref', value: refund.reference },
        ],
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            // Approve uses existing endpoint; role check is server-side
            await approveRefund(refund.id, accessToken);
            await reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to approve refund');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
    if (action === 'reject') {
      setRejectTarget(refund);
      return;
    }
    if (action === 'process') {
      openConfirm({
        title: 'Confirm and Process Refund',
        message: `Requires authorisation — this will send the refund to the payment provider.`,
        confirmLabel: 'Confirm and Process',
        variant: 'primary',
        details: [
          { label: 'Customer', value: refund.order?.user ? `${refund.order.user.firstName} ${refund.order.user.lastName}` : '—' },
          { label: 'Order ID', value: refund.orderId },
          { label: 'Amount', value: formatNaira(toNumber(refund.amount)) },
          { label: 'Refund Method', value: 'Original Payment Method' },
          { label: 'Refund Reference', value: refund.reference },
        ],
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await executeRefund(refund.id, accessToken);
            await reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to process refund');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
    if (action === 'retry') {
      openConfirm({
        title: 'Retry Refund',
        message: `This will re-attempt refund ${refund.reference}. Idempotency checks prevent duplicate provider requests.`,
        confirmLabel: 'Retry',
        variant: 'primary',
        details: [
          { label: 'Customer', value: refund.order?.user ? `${refund.order.user.firstName} ${refund.order.user.lastName}` : '—' },
          { label: 'Amount', value: formatNaira(toNumber(refund.amount)) },
          { label: 'Refund Ref', value: refund.reference },
        ],
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await retryRefund(refund.id, accessToken);
            await reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to retry refund');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
  };

  const handleRejectConfirm = async (reason: string) => {
    if (!rejectTarget) return;
    setRejectTarget(null);
    setActionLoading(true);
    try {
      await rejectRefund(rejectTarget.id, { reason }, accessToken);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject refund');
    } finally {
      setActionLoading(false);
    }
  };

  // ── Render ───────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <Loader size={20} className="animate-spin mr-2" /> Loading refunds…
      </div>
    );
  }

  if (error && !response) {
    return (
      <div className="space-y-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Refunds</h1>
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
            <span className="text-slate-700">Refunds</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900">Refunds</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage customer refunds and track refund status
          </p>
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
            <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
          <button
            type="button"
            onClick={() => alert('Export functionality coming soon.')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Download size={16} /> Export Refunds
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
                  <Search size={13} /> Search by refund ID, order, or customer…
                </label>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="e.g. REF-2025-0917-001, Amaka Okafor"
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
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-500">Refund Method</label>
                <select
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
                  disabled
                >
                  <option>All methods</option>
                  <option>Original Payment</option>
                  <option>Wallet Credit</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button
                  type="button"
                  onClick={() => { setStatusFilter(''); setSearch(''); setDateRange('all'); setPage(1); }}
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
                <h2 className="text-sm font-bold text-slate-900">Refunds</h2>
                <p className="text-xs text-slate-500">
                  {meta ? `Showing ${(page - 1) * 50 + 1}–${Math.min(page * 50, meta.total)} of ${meta.total} refunds` : '…'}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-250">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Refund ID</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Order ID</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Customer</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Amount</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Refund Method</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Reason</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Requested At</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-400">
                        No refunds found matching the current filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((r) => {
                      const status = STATUS_CONFIG[r.status] || {
                        label: r.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b', bg: 'bg-slate-50',
                      };
                      return (
                        <tr
                          key={r.id}
                          className="hover:bg-slate-50 transition-colors cursor-pointer"
                          onClick={() => setDrawerRefund(r)}
                        >
                          <td className="px-4 py-3 text-slate-700 font-mono text-xs font-medium whitespace-nowrap">
                            {r.reference}
                          </td>
                          <td className="px-4 py-3 text-slate-500 font-mono text-xs whitespace-nowrap">
                            {r.orderId}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {r.order?.user ? `${r.order.user.firstName} ${r.order.user.lastName}` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-semibold whitespace-nowrap">
                            {formatNaira(toNumber(r.amount))}
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                            Original Payment
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap text-xs">
                            {r.reason}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: status.dot }} />
                              {status.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap text-xs">
                            {formatDateTime(r.requestedAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <ActionMenu refund={r} onAction={handleAction} />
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
                  <span className="font-medium">{meta.total}</span> refunds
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
            <h2 className="text-sm font-bold text-slate-900 mb-2">Refund Details</h2>
            <p className="text-xs text-slate-500">
              Select a refund to view its full breakdown, payment details, and available actions.
            </p>
          </div>
        </div>
      </div>

      {/* Detail Drawer */}
      <RefundDetailDrawer
        refund={drawerRefund}
        onClose={() => setDrawerRefund(null)}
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
          details={confirmDialog.details}
          onClose={() => setConfirmDialog(null)}
          onConfirm={confirmDialog.onConfirm}
        />
      )}

      {/* Reject Dialog */}
      {rejectTarget && (
        <RejectDialog
          open={!!rejectTarget}
          onClose={() => setRejectTarget(null)}
          onConfirm={handleRejectConfirm}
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
