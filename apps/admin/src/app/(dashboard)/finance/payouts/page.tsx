'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../store/auth-store';
import { useRouter } from 'next/navigation';


import {
  listSellerPayouts,
  approvePayout,
  processPayout,
  cancelPayout,
  retryPayout,
  toNumber,
  type SellerPayoutRow,
  type SellerPayoutsResponse,
} from '../../../../lib/finance';

import {
  Search, Download, MoreVertical, Eye, User, Calculator,
  ShoppingBag, FileText, FileDown, CheckCircle2,
  AlertTriangle, Clock, Ban, RotateCcw, Loader, X, ChevronDown,
  Landmark, Flag, Wallet,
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
  PENDING:     { label: 'Pending',     tone: 'bg-amber-50 text-amber-600',   dot: '#f59e0b', bg: 'bg-amber-50' },
  APPROVED:    { label: 'Approved',    tone: 'bg-violet-50 text-violet-600', dot: '#8b5cf6', bg: 'bg-violet-50' },
  PROCESSING:  { label: 'Processing',  tone: 'bg-blue-50 text-blue-600',     dot: '#3b82f6', bg: 'bg-blue-50' },
  COMPLETED:   { label: 'Completed',   tone: 'bg-green-50 text-green-600',   dot: '#22c55e', bg: 'bg-green-50' },
  FAILED:      { label: 'Failed',      tone: 'bg-red-50 text-red-600',       dot: '#ef4444', bg: 'bg-red-50' },
  CANCELLED:   { label: 'Cancelled',   tone: 'bg-slate-100 text-slate-600',  dot: '#94a3b8', bg: 'bg-slate-100' },
  REVERSED:    { label: 'Reversed',    tone: 'bg-slate-100 text-slate-600',  dot: '#94a3b8', bg: 'bg-slate-100' },
};

const STATUS_OPTIONS = [
  { label: 'All statuses', value: '' },
  { label: 'Pending', value: 'PENDING' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Processing', value: 'PROCESSING' },
  { label: 'Completed', value: 'COMPLETED' },
  { label: 'Failed', value: 'FAILED' },
  { label: 'Cancelled', value: 'CANCELLED' },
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

function CancelDialog({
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
          <h3 className="text-base font-bold text-slate-900">Cancel Payout</h3>
          <p className="mt-1.5 text-sm text-slate-500">
            This will return the funds to the seller&apos;s available balance.
          </p>
          <label className="mt-3 block text-xs font-medium text-slate-500">
            Reason <span className="text-red-500">*</span>
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Duplicate payout — batch already processed"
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
            Cancel Payout
          </button>
        </div>
      </div>
    </div>
  );
}

function ActionMenu({
  payout,
  onAction,
}: {
  payout: SellerPayoutRow;
  onAction: (action: string, payout: SellerPayoutRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const status = payout.status;

  // Base actions available for every payout
  const baseActions: Array<{ label: string; icon: React.ComponentType<{ size?: number }>; action: string }> = [
    { label: 'View payout details', icon: Eye, action: 'view_details' },
    { label: 'View seller profile', icon: User, action: 'view_seller' },
    { label: 'View settlement breakdown', icon: Calculator, action: 'view_settlements' },
    { label: 'View associated orders', icon: ShoppingBag, action: 'view_orders' },
    { label: 'View ledger entries', icon: Landmark, action: 'view_ledger' },
    { label: 'Download payout receipt', icon: FileDown, action: 'download_receipt' },
    { label: 'Track bank transfer', icon: Wallet, action: 'track_transfer' },
    { label: 'Download statement', icon: FileDown, action: 'download_statement' },
    { label: 'Flag for investigation', icon: Flag, action: 'flag_investigation' },
  ];

  // Status-dependent actions
  const statusActions: typeof baseActions = [];

  if (status === 'PENDING') {
    statusActions.push(
      { label: 'Approve payout', icon: CheckCircle2, action: 'approve' },
      { label: 'Cancel payout', icon: Ban, action: 'cancel' },
    );
  } else if (status === 'APPROVED') {
    statusActions.push(
      { label: 'Process payout', icon: Wallet, action: 'process' },
    );
  } else if (status === 'PROCESSING') {
    statusActions.push(
      { label: 'Track transfer', icon: Clock, action: 'track_transfer' },
      { label: 'View provider reference', icon: FileText, action: 'view_provider_ref' },
    );
  } else if (status === 'COMPLETED') {
    statusActions.push(
      { label: 'View details', icon: Eye, action: 'view_details' },
      { label: 'Download receipt', icon: FileDown, action: 'download_receipt' },
      { label: 'View ledger entries', icon: Landmark, action: 'view_ledger' },
    );
  } else if (status === 'FAILED') {
    statusActions.push(
      { label: 'View failure reason', icon: AlertTriangle, action: 'view_failure' },
      { label: 'Retry payout', icon: RotateCcw, action: 'retry' },
      { label: 'Flag for investigation', icon: Flag, action: 'flag_investigation' },
    );
  } else if (status === 'REVERSED') {
    statusActions.push(
      { label: 'View reversal details', icon: RotateCcw, action: 'view_reversal' },
      { label: 'View ledger entries', icon: Landmark, action: 'view_ledger' },
    );
  }

  const allActions = [...baseActions, ...statusActions];

  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen(!open)}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-violet-50 hover:text-violet-600"
        aria-label="Payout actions"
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
                onAction(action.action, payout);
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

// ── Payout Detail Drawer ───────────────────────────────────────────

function PayoutDetailDrawer({
  payout, onClose, onAction,
}: {
  payout: SellerPayoutRow | null;
  onClose: () => void;
  onAction: (action: string, payout: SellerPayoutRow) => void;
}) {
  if (!payout) return null;

  const status = STATUS_CONFIG[payout.status] || {
    label: payout.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b', bg: 'bg-slate-50',
  };
  const amount = toNumber(payout.amount);
  const seller = payout.seller;
  const batch = payout.batch;
  const latestAttempt = payout.attempts?.[0];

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
            <h3 className="text-base font-bold text-slate-900">Payout Details</h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">{payout.reference}</p>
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
            {payout.status === 'COMPLETED' && payout.processedAt && (
              <p className="mt-1 text-xs text-slate-500">
                Paid at {formatDateTime(payout.processedAt)}
              </p>
            )}
            {payout.status === 'PROCESSING' && (
              <p className="mt-1 text-xs text-slate-500">
                Transfer is in progress with the payment provider.
              </p>
            )}
            {payout.status === 'FAILED' && payout.failureReason && (
              <p className="mt-1 text-xs text-red-600">
                Reason: {payout.failureReason}
              </p>
            )}
            {payout.status === 'PENDING' && (
              <p className="mt-1 text-xs text-slate-500">
                Awaiting approval before the transfer can be sent.
              </p>
            )}
            {payout.status === 'APPROVED' && (
              <p className="mt-1 text-xs text-slate-500">
                Approved and ready for bank transfer.
              </p>
            )}
          </div>

          {/* Payout info */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              Payout Information
            </h4>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Payout ID</span>
                <span className="text-sm font-medium text-slate-900 font-mono">{payout.reference}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Seller</span>
                <span className="text-sm font-medium text-slate-900">
                  {seller?.businessName || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Amount</span>
                <span className="text-sm font-bold text-slate-900">{formatNaira(amount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Payment Method</span>
                <span className="text-sm font-medium text-slate-900">Bank Transfer</span>
              </div>
              {batch && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Batch</span>
                  <span className="text-sm font-medium text-slate-900 font-mono">{batch.reference}</span>
                </div>
              )}
              {payout.providerReference && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Provider Reference</span>
                  <span className="text-sm font-medium text-slate-900 font-mono">{payout.providerReference}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Requested</span>
                <span className="text-sm font-medium text-slate-900">
                  {formatDateTime(payout.requestedAt || payout.createdAt)}
                </span>
              </div>
            </div>
          </div>

          {/* Bank details (from seller) */}
          {seller && (seller.bankName || seller.accountName) && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Bank Details
              </h4>
              <div className="space-y-3">
                {seller.bankName && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-500">Bank</span>
                    <span className="text-sm font-medium text-slate-900">{seller.bankName}</span>
                  </div>
                )}
                {seller.accountName && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-500">Account Name</span>
                    <span className="text-sm font-medium text-slate-900">{seller.accountName}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Settlements covered */}
          {payout.settlements && payout.settlements.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Settlements Covered ({payout.settlements.length})
              </h4>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left">
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">Settlement ID</th>
                      <th className="px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payout.settlements.map((s) => (
                      <tr key={s.settlementId}>
                        <td className="px-3 py-2 text-slate-700 font-mono text-xs">
                          {s.settlement?.id || s.settlementId}
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-slate-900">
                          {formatNaira(toNumber(s.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Latest attempt */}
          {latestAttempt && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Latest Payment Attempt
              </h4>
              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">Provider</span>
                  <span className="text-sm font-medium text-slate-900 capitalize">{latestAttempt.provider}</span>
                </div>
                {latestAttempt.paystackRef && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500">Paystack Ref</span>
                    <span className="text-sm font-medium text-slate-900 font-mono">{latestAttempt.paystackRef}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">Status</span>
                  <span className={`text-sm font-medium ${
                    latestAttempt.status === 'SUCCESS' ? 'text-green-600' : 'text-red-600'
                  }`}>
                    {latestAttempt.status}
                  </span>
                </div>
                {latestAttempt.failureMessage && (
                  <p className="text-xs text-red-600 pt-1 border-t border-slate-100">
                    {latestAttempt.failureMessage}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="border-t border-slate-100 px-5 py-4 space-y-2">
          {payout.status === 'PENDING' && (
            <div className="flex gap-2">
              <button
                onClick={() => onAction('approve', payout)}
                className="flex-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-green-700"
              >
                Approve Payout
              </button>
              <button
                onClick={() => onAction('cancel', payout)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          )}
          {payout.status === 'APPROVED' && (
            <button
              onClick={() => onAction('process', payout)}
              className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-violet-700"
            >
              Process Payout
            </button>
          )}
          {payout.status === 'FAILED' && (
            <button
              onClick={() => onAction('retry', payout)}
              className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-violet-700"
            >
              Retry Payout
            </button>
          )}
          <button
            onClick={() => onAction('view_seller', payout)}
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

export default function PayoutsPage() {
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);
  const router = useRouter();

  const [response, setResponse] = useState<SellerPayoutsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [page, setPage] = useState(1);

  const [drawerPayout, setDrawerPayout] = useState<SellerPayoutRow | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean; title: string; message: string; confirmLabel: string;
    variant: 'danger' | 'primary';
    details: Array<{ label: string; value: string }>;
    onConfirm: () => void;
  } | null>(null);
  const [cancelPayoutTarget, setCancelPayoutTarget] = useState<SellerPayoutRow | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // ── Data loading ─────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await listSellerPayouts(
          { status: statusFilter || undefined, page, limit: 50 },
          accessToken,
        );
        if (!cancelled) setResponse(res);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load payouts');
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

  const payouts = response?.data ?? [];
  const filtered = payouts.filter((p) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const sellerName = (p.seller?.businessName ?? '').toLowerCase();
      const ref = p.reference.toLowerCase();
      const batchRef = (p.batch?.reference ?? '').toLowerCase();
      if (!sellerName.includes(q) && !ref.includes(q) && !batchRef.includes(q)) return false;
    }
    return true;
  });

  // ── KPI data ─────────────────────────────────────────────────────

  const summary = response?.summary;
  const kpiCards = summary ? [
    {
      label: 'Total Payouts',
      value: formatNairaWhole(summary.totalAmount),
      change: 12.5, isPositive: true, icon: Wallet,
      tone: 'bg-violet-100 text-violet-600',
    },
    {
      label: 'Successful Payouts',
      value: formatNairaWhole(summary.completedAmount),
      change: 11.8, isPositive: true, icon: CheckCircle2,
      tone: 'bg-green-100 text-green-600',
    },
    {
      label: 'Pending Payouts',
      value: formatNairaWhole(summary.pendingAmount),
      change: 8.3, isPositive: false, icon: Clock,
      tone: 'bg-amber-100 text-amber-600',
    },
    {
      label: 'Sellers Paid',
      value: String(summary.sellersPaid),
      change: 2.1, isPositive: true, icon: User,
      tone: 'bg-blue-100 text-blue-600',
    },
  ] : [];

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
    const res = await listSellerPayouts(
      { status: statusFilter || undefined, page, limit: 50 },
      accessToken,
    );
    setResponse(res);
  };

  const handleAction = async (action: string, payout: SellerPayoutRow) => {
    if (action === 'view_details') {
      setDrawerPayout(payout);
      return;
    }
    if (action === 'view_seller') {
      router.push(`/sellers/${payout.seller?.id}`);
      return;
    }
    if (action === 'view_settlements') {
      router.push(`/finance/settlements`);
      return;
    }
    if (action === 'view_orders') {
      // Navigate to the first settlement's order if available
      const firstSettlement = payout.settlements?.[0]?.settlement;
      if (firstSettlement?.orderId) {
        router.push(`/orders/${firstSettlement.orderId}`);
      } else {
        router.push('/orders');
      }
      return;
    }
    if (action === 'view_ledger') {
      router.push(`/finance/ledger`);
      return;
    }
    if (action === 'download_receipt') {
      alert('Payout receipt download coming soon.');
      return;
    }
    if (action === 'track_transfer') {
      router.push(`/finance/payouts`);
      return;
    }
    if (action === 'download_statement') {
      alert('Statement download coming soon.');
      return;
    }
    if (action === 'flag_investigation') {
      router.push(`/finance/audit?entityType=SellerPayout&entityId=${payout.id}&action=PAYOUT_*`);
      return;
    }
    if (action === 'view_provider_ref') {
      setDrawerPayout(payout);
      return;
    }
    if (action === 'view_failure') {
      setDrawerPayout(payout);
      return;
    }
    if (action === 'view_reversal') {
      setDrawerPayout(payout);
      return;
    }

    // Server-mutating actions
    if (action === 'approve') {
      openConfirm({
        title: 'Approve Payout',
        message: `Are you sure you want to approve payout ${payout.reference}? It will become eligible for bank transfer.`,
        confirmLabel: 'Approve',
        variant: 'primary',
        details: [
          { label: 'Seller', value: payout.seller?.businessName || '—' },
          { label: 'Amount', value: formatNaira(toNumber(payout.amount)) },
          { label: 'Payout Ref', value: payout.reference },
        ],
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await approvePayout(payout.id, accessToken);
            await reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to approve payout');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
    if (action === 'process') {
      openConfirm({
        title: 'Confirm and Process Payout',
        message: `Requires approval — this will send the transfer to the payment provider.`,
        confirmLabel: 'Confirm and Process',
        variant: 'primary',
        details: [
          { label: 'Bank', value: payout.seller?.bankName || '—' },
          { label: 'Account Name', value: payout.seller?.accountName || '—' },
          { label: 'Amount', value: formatNaira(toNumber(payout.amount)) },
          { label: 'Seller', value: payout.seller?.businessName || '—' },
          { label: 'Payout Reference', value: payout.reference },
        ],
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await processPayout(payout.id, accessToken);
            await reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to process payout');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
    if (action === 'cancel') {
      setCancelPayoutTarget(payout);
      return;
    }
    if (action === 'retry') {
      openConfirm({
        title: 'Retry Payout',
        message: `This will re-submit payout ${payout.reference} to the payment provider. The system checks idempotency to prevent duplicate transfers.`,
        confirmLabel: 'Retry',
        variant: 'primary',
        details: [
          { label: 'Seller', value: payout.seller?.businessName || '—' },
          { label: 'Amount', value: formatNaira(toNumber(payout.amount)) },
          { label: 'Payout Ref', value: payout.reference },
        ],
        onConfirm: async () => {
          setConfirmDialog(null);
          setActionLoading(true);
          try {
            await retryPayout(payout.id, accessToken);
            await reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to retry payout');
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }
  };

  const handleCancelConfirm = async (reason: string) => {
    if (!cancelPayoutTarget) return;
    setCancelPayoutTarget(null);
    setActionLoading(true);
    try {
      await cancelPayout(cancelPayoutTarget.id, { reason }, accessToken);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel payout');
    } finally {
      setActionLoading(false);
    }
  };

  // ── Render ───────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <Loader size={20} className="animate-spin mr-2" /> Loading payouts…
      </div>
    );
  }

  if (error && !response) {
    return (
      <div className="space-y-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Payouts</h1>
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
            <span className="text-slate-700">Payouts</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900">Payouts</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage seller payouts and track disbursements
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
            <Download size={16} /> Export Payouts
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
                  <Search size={13} /> Search by seller name, payout batch…
                </label>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="e.g. BeautyHub NG, PYT-2025-0917-001"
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
                <h2 className="text-sm font-bold text-slate-900">Payouts</h2>
                <p className="text-xs text-slate-500">
                  {meta ? `Showing ${(page - 1) * 50 + 1}–${Math.min(page * 50, meta.total)} of ${meta.total} payouts` : '…'}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-250">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-left">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Payout ID</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Batch</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Seller</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Amount</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Payment Method</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Processed At</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-400">
                        No payouts found matching the current filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((p) => {
                      const status = STATUS_CONFIG[p.status] || {
                        label: p.status, tone: 'bg-slate-50 text-slate-600', dot: '#64748b', bg: 'bg-slate-50',
                      };
                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-slate-50 transition-colors cursor-pointer"
                          onClick={() => setDrawerPayout(p)}
                        >
                          <td className="px-4 py-3 text-slate-700 font-mono text-xs font-medium whitespace-nowrap">
                            {p.reference}
                          </td>
                          <td className="px-4 py-3 text-slate-500 font-mono text-xs whitespace-nowrap">
                            {p.batch?.reference || '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {p.seller?.businessName || '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 font-semibold whitespace-nowrap">
                            {formatNaira(toNumber(p.amount))}
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                            Bank Transfer
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: status.dot }} />
                              {status.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap text-xs">
                            {formatDateTime(p.processedAt || p.requestedAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <ActionMenu payout={p} onAction={handleAction} />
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
                  <span className="font-medium">{meta.total}</span> payouts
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
            <h2 className="text-sm font-bold text-slate-900 mb-2">Payout Batch Details</h2>
            <p className="text-xs text-slate-500">
              Select a payout to view its full breakdown, bank details, and available actions.
            </p>
          </div>
        </div>
      </div>

      {/* Detail Drawer */}
      <PayoutDetailDrawer
        payout={drawerPayout}
        onClose={() => setDrawerPayout(null)}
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

      {/* Cancel Dialog */}
      {cancelPayoutTarget && (
        <CancelDialog
          open={!!cancelPayoutTarget}
          onClose={() => setCancelPayoutTarget(null)}
          onConfirm={handleCancelConfirm}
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
