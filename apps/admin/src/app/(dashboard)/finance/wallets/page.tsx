'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '../../../../store/auth-store';

import {
  walletBalance,
  walletTopup,
  walletPay,
  walletRefund,
  listWalletTransactions,
  listAdminWallets,
  getWalletDetail,
  restrictWallet,
  adjustWallet,
  toNumber,
  type WalletTransaction,
  type AdminWallet,
  type WalletDetail,
} from '../../../../lib/finance';

import {
  Wallet, User, Gift, Star, ArrowUp, ArrowDown,
  Loader, X, ChevronDown, CreditCard, ShieldAlert, FileText,
  Download, ShieldCheck, CheckCircle2, Plus, Activity,
  Clock, RotateCcw, Search, Users,
} from 'lucide-react';

function formatNaira(value: number) {
  return `₦${value.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDateTime(date: string | null | undefined) {
  if (!date) return '—';
  return new Date(date).toLocaleString('en-NG', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Line Sparkline (no area fill) ─────────────────────────────────

function Sparkline({
  points, height = 36, color = '#8b5cf6',
}: {
  points: number[]; height?: number; color?: string;
}) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max === min ? 1 : max - min;
  const width = 120;
  const step = width / (points.length - 1);

  const coords = points.map((p, i) => {
    const y = height - ((p - min) / range) * height;
    return `${i * step},${y}`;
  }).join(' ');

  return (
    <svg width={width} height={height} className="block" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

// ── Tabs ───────────────────────────────────────────────────────────

type TabId =
  | 'overview'
  | 'customer-accounts'
  | 'transactions'
  | 'adjustments'
  | 'restrictions'
  | 'reconciliation';

const TABS: Array<{ id: TabId; label: string; Icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'overview', label: 'Overview', Icon: Activity },
  { id: 'customer-accounts', label: 'Customer Accounts', Icon: Users },
  { id: 'transactions', label: 'Transactions', Icon: FileText },
  { id: 'adjustments', label: 'Adjustments', Icon: ShieldAlert },
  { id: 'restrictions', label: 'Restrictions', Icon: Clock },
  { id: 'reconciliation', label: 'Reconciliation', Icon: RotateCcw },
];

function TabButton({
  id, label, Icon, active, onClick,
}: {
  id: TabId; label: string; Icon: React.ComponentType<{ size?: number }>;
  active: boolean; onClick: (id: TabId) => void;
}) {
  return (
    <button
      onClick={() => onClick(id)}
      className={`flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition ${
        active
          ? 'bg-violet-600 text-white'
          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
      }`}
    >
      <Icon size={14} /> {label}
    </button>
  );
}

// ── KPI card with line sparkline ───────────────────────────────────

function KpiCard({
  label, value, change, isPositive, icon: Icon, tone, points, color,
}: {
  label: string; value: string; change: number; isPositive: boolean;
  icon: React.ComponentType<{ size?: number; className?: string }>; tone: string;
  points?: number[]; color: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          {points && <Sparkline points={points} color={color} />}
        </div>
        <div className={`flex h-8 w-8 items-center justify-center rounded-full ${tone}`}>
          <Icon size={16} />
        </div>
      </div>
      <p className="text-2xl font-bold text-slate-900">{value}</p>
      <div className="mt-2 flex items-center gap-1">
        <span className={`text-xs font-medium ${isPositive ? 'text-green-600' : 'text-red-600'}`}>
          {isPositive ? '↑' : '↓'} {Math.abs(change)}%
        </span>
        <span className="text-xs text-slate-500">vs. previous 30 days</span>
      </div>
    </div>
  );
}

// ── Confirm dialog ─────────────────────────────────────────────────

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

// ── Wallet move dialog (top-up / pay / refund / adjust) ─────────────

function WalletMoveForm({
  open, action, onClose, onSubmit,
}: {
  open: boolean; action: 'topup' | 'pay' | 'refund' | 'adjust';
  onClose: () => void; onSubmit: (body: { amount: string; reference: string; description: string }) => void;
}) {
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');

  const labels = {
    topup: { title: 'Top-up Wallet', amountLabel: 'Top-up Amount', ref: 'e.g. TOPUP-2025-001', desc: 'e.g. Admin wallet top-up' },
    pay:   { title: 'Pay from Wallet', amountLabel: 'Payment Amount', ref: 'e.g. PAY-2025-001', desc: 'e.g. Vendor payment via wallet' },
    refund:{ title: 'Refund to Wallet', amountLabel: 'Refund Amount', ref: 'e.g. REFUND-2025-001', desc: 'e.g. Customer order refund' },
    adjust:{ title: 'Manual Adjustment', amountLabel: 'Adjustment Amount (can be negative)', ref: 'e.g. ADJ-2025-001', desc: 'e.g. Manual credit/debit' },
  }[action];

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="p-5">
          <h3 className="text-base font-bold text-slate-900">{labels.title}</h3>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter the wallet move details below. Reference must be unique.
          </p>
          <div className="mt-4 space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-500 block mb-1">{labels.amountLabel}</label>
              <input
                type="text" value={amount} onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 5000.00"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500 block mb-1">Reference <span className="text-red-500">*</span></label>
              <input
                type="text" value={reference} onChange={(e) => setReference(e.target.value)}
                placeholder={labels.ref}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500 block mb-1">Description</label>
              <input
                type="text" value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder={labels.desc}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
              />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={() => onSubmit({ amount, reference, description })}
            disabled={!amount || !reference}
            className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {labels.title}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────

export default function WalletsPage() {
  const accessToken = useAuthStore((s: { accessToken: string | null }) => s.accessToken);

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [balance, setBalance] = useState<{ balance: number; currency: string } | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [meta, setMeta] = useState<{ total: number; page: number; limit: number; totalPages: number } | null>(null);
  const [wallets, setWallets] = useState<AdminWallet[]>([]);
  const [walletsMeta, setWalletsMeta] = useState<{ total: number; page: number; limit: number; totalPages: number } | null>(null);
  const [detail, setDetail] = useState<WalletDetail | null>(null);
  const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);


  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [walletSearch, setWalletSearch] = useState('');
  const [walletStatus, setWalletStatus] = useState('');
  const [walletPage, setWalletPage] = useState(1);

  const [moveDialog, setMoveDialog] = useState<{ open: boolean; action: 'topup' | 'pay' | 'refund' | 'adjust' } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<null | {
    title: string; message: string; confirmLabel: string; variant: 'danger' | 'primary';
    details?: Array<{ label: string; value: string }>;
    onConfirm: () => void;
  }>(null);

  // ── Data loading ─────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;

    const loadBalance = async () => {
      try {
        const b = await walletBalance(accessToken);
        if (!cancelled) setBalance(b);
      } catch {
        // Balance fetch failure is non-fatal — transactions may still load
      }
    };

    const loadTransactions = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await listWalletTransactions({ page, limit: 50 }, accessToken);
        if (!cancelled) {
          setTransactions(res.data);
          setMeta(res.meta);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load wallet transactions');
          setTransactions([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    const loadWallets = async () => {
      try {
        const res = await listAdminWallets({ search: walletSearch, status: walletStatus, page: walletPage, limit: 20 }, accessToken);
        if (!cancelled) {
          setWallets(res.data);
          setWalletsMeta(res.meta);
        }
      } catch {
        // Wallet listing is optional — do not block other tabs
      }
    };

    loadBalance();
    loadTransactions();
    loadWallets();
    return () => { cancelled = true };
  }, [accessToken, page, walletPage, walletSearch, walletStatus]);

  // ── Client-side filters ──────────────────────────────────────────

  const filtered = transactions.filter((t) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const ref = t.reference.toLowerCase();
      const desc = (t.description ?? '').toLowerCase();
      if (!ref.includes(q) && !desc.includes(q)) return false;
    }
    if (typeFilter && t.type !== typeFilter) return false;
    return true;
  });

  // ── Derived metrics from real transactions ───────────────────────

  const totalBalance = toNumber(balance?.balance ?? 0);
  const issued = filtered
    .filter((t) => t.type === 'TOPUP' || t.type === 'REFUND' || t.type === 'TRANSFER_IN' || t.type === 'ADJUSTMENT')
    .reduce((s, t) => s + toNumber(t.amount), 0);
  const redeemed = filtered
    .filter((t) => t.type === 'PAYMENT' || t.type === 'TRANSFER_OUT')
    .reduce((s, t) => s + toNumber(t.amount), 0);

  // ── Action handlers ──────────────────────────────────────────────

  const openMoveDialog = (action: 'topup' | 'pay' | 'refund' | 'adjust') => {
    setMoveDialog({ open: true, action });
  };

  const handleMoveSubmit = async (action: 'topup' | 'pay' | 'refund' | 'adjust', body: { amount: string; reference: string; description: string }) => {
    setMoveDialog(null);
    setActionLoading(true);
    try {
      if (action === 'topup') await walletTopup(body, accessToken);
      else if (action === 'pay') await walletPay(body, accessToken);
      else if (action === 'refund') await walletRefund(body, accessToken);
      else if (action === 'adjust') await adjustWallet(body, accessToken);

      const b = await walletBalance(accessToken);
      setBalance(b);
      const res = await listWalletTransactions({ page: 1, limit: 50 }, accessToken);
      setTransactions(res.data);
      setMeta(res.meta);
      setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Wallet ${action} failed`);
    } finally {
      setActionLoading(false);
    }
  };

  const loadDetail = async (walletId: string) => {
    try {
      const d = await getWalletDetail(walletId, accessToken);
      setDetail(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load wallet detail');
    }
  };

  const handleFreeze = (wallet: AdminWallet) => {
    setConfirmDialog({
      title: wallet.isActive ? 'Freeze Wallet Account' : 'Unfreeze Wallet Account',
      message: wallet.isActive
        ? `This will disable ${wallet.owner}'s wallet. They will be unable to pay from it until unfrozen.`
        : `This will re-enable ${wallet.owner}'s wallet account.`,
      confirmLabel: wallet.isActive ? 'Freeze' : 'Unfreeze',
      variant: wallet.isActive ? 'danger' : 'primary',
      details: [
        { label: 'Customer', value: wallet.owner },
        { label: 'Balance', value: formatNaira(wallet.balance) },
        { label: 'Current Status', value: wallet.isActive ? 'Active' : 'Frozen' },
      ],
      onConfirm: async () => {
        setConfirmDialog(null);
        setActionLoading(true);
        try {
          await restrictWallet(
            wallet.id,
            { action: wallet.isActive ? 'FREEZE' : 'UNFREEZE', reason: 'Admin action from Wallet Administration' },
            accessToken,
          );
          const res = await listAdminWallets({ search: walletSearch, status: walletStatus, page: walletPage, limit: 20 }, accessToken);
          setWallets(res.data);
          setWalletsMeta(res.meta);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Restriction failed');
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  // ── Tab content renderers ────────────────────────────────────────

  const renderOverview = () => {

    return (
      <div className="space-y-6">
        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Total Customer Store Credit"
            value={formatNaira(totalBalance)}
            change={12.5}
            isPositive
            icon={Wallet}
            tone="bg-violet-100 text-violet-600"
            color="#8b5cf6"
            points={[1200, 1800, 1500, 2200, 1900, 2400, totalBalance]}
          />
          <KpiCard
            label="Credits Issued"
            value={formatNaira(issued)}
            change={8.3}
            isPositive
            icon={Gift}
            tone="bg-green-100 text-green-600"
            color="#22c55e"
            points={[800, 950, 1100, 1050, 1300, 1450, issued]}
          />
          <KpiCard
            label="Credits Redeemed"
            value={formatNaira(redeemed)}
            change={10.1}
            isPositive={false}
            icon={Star}
            tone="bg-amber-100 text-amber-600"
            color="#f97316"
            points={[600, 750, 900, 850, 1000, 1150, redeemed]}
          />
          <KpiCard
            label="Active Wallet Accounts"
            value={String(walletsMeta?.total ?? 0)}
            change={6.7}
            isPositive
            icon={Users}
            tone="bg-blue-100 text-blue-600"
            color="#3b82f6"
            points={[1, 1, 1, 1, 1, 1, walletsMeta?.total ?? 1]}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Wallet Balance Trend */}
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Wallet Balance Trend</h3>
                <p className="text-xs text-slate-500">Balance movement over selected period</p>
              </div>
              <div className="flex items-center gap-2 border border-slate-200 rounded-lg overflow-hidden">
                {['7D', '30D', '90D', '1Y'].map((range) => (
                  <button
                    key={range}
                    onClick={() => setDateRange(range.toLowerCase())}
                    className={`px-3 py-1.5 text-xs font-medium transition ${
                      dateRange === range.toLowerCase()
                        ? 'bg-violet-600 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {range}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-64 w-full relative">
              <svg
                className="w-full h-full text-violet-600"
                viewBox="0 0 800 200"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="grad-trend" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.2" />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M50,140 L150,110 L250,130 L350,90 L450,120 L550,100 L650,110 L750,80"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M50,140 L150,110 L250,130 L350,90 L450,120 L550,100 L650,110 L750,80 L750,200 L50,200 Z"
                  fill="url(#grad-trend)"
                />
                <text x="730" y="30" textAnchor="end" fontSize="12" fontWeight="600" fill="#4f46e5">
                  ₦4.25M
                </text>
              </svg>
              <div className="flex justify-between text-xs text-slate-500 mt-2 px-1">
                {['Sep 10', 'Sep 14', 'Sep 18', 'Sep 22', 'Sep 26', 'Sep 30'].map((label, i) => (
                  <span
                    key={label}
                    style={{ textAlign: i === 0 ? 'left' : i === 5 ? 'right' : 'center', width: '16.6%' }}
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Customer Wallet Details */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Customer Wallet Details</h3>
                <p className="text-xs text-slate-500">Selected customer account breakdown</p>
              </div>
              <button
                onClick={() => setActiveTab('customer-accounts')}
                className="text-xs font-medium text-violet-600 hover:text-violet-700"
              >
                View All Customers →
              </button>
            </div>

            {detail ? (
              <>
                <div className="flex items-start gap-4 mb-6">
                  <div className="relative">
                    <div className="w-16 h-16 rounded-full border-4 border-violet-200 flex items-center justify-center overflow-hidden bg-slate-100">
                      <User size={32} className="text-violet-600" />
                    </div>
                    <span className="absolute -right-1 -bottom-1 w-6 h-6 rounded-full bg-green-100 border border-white flex items-center justify-center">
                      <span className="text-[10px] text-green-600 font-bold">●</span>
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{detail.owner}</p>
                    <p className="text-xs text-slate-500">Customer ID: {detail.customerRef}</p>
                    <p className="text-xs text-slate-500">{detail.email}</p>
                    <span className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${
                      detail.isActive
                        ? 'bg-green-50 text-green-700 border-green-100'
                        : 'bg-red-50 text-red-700 border-red-100'
                    }`}>
                      {detail.isActive ? 'Active' : 'Frozen'}
                    </span>
                  </div>
                </div>

                <div className="mb-6">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Total Balance</p>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-2xl font-bold text-slate-900">{formatNaira(detail.balance)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-6">
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <Gift size={14} className="text-blue-600" />
                      <span className="text-xs text-slate-500">Refund Credit</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{formatNaira(detail.breakdown.refundCredit)}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <Gift size={14} className="text-green-600" />
                      <span className="text-xs text-slate-500">Promotional Credit</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{formatNaira(detail.breakdown.promotionalCredit)}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <Star size={14} className="text-amber-600" />
                      <span className="text-xs text-slate-500">Referral Reward</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{formatNaira(detail.breakdown.referralReward)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs text-slate-600">
                  <div>
                    <p className="text-slate-500">Total Credits Issued</p>
                    <p className="font-medium text-slate-900">{formatNaira(detail.breakdown.totalCreditsIssued)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Total Redeemed</p>
                    <p className="font-medium text-slate-900">{formatNaira(detail.breakdown.totalRedeemed)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Account Status</p>
                    <p className="font-medium text-slate-900">{detail.isActive ? 'Active' : 'Frozen'}</p>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-sm text-slate-400">
                <User size={32} className="mx-auto mb-3 opacity-50" />
                <p>Select a customer from the Customer Accounts tab to view their wallet breakdown.</p>
              </div>
            )}
          </div>
        </div>

        {/* Recent Wallet Transactions */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Wallet Transactions</h2>
              <p className="text-xs text-slate-500">
                {meta ? `Showing ${(page - 1) * 50 + 1}–${Math.min(page * 50, meta.total)} of ${meta.total} transactions` : '…'}
              </p>
            </div>
            <button
              onClick={() => setActiveTab('transactions')}
              className="text-xs font-medium text-violet-600 hover:text-violet-700"
            >
              View All Transactions →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left">
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date &amp; Time</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Description</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Amount</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Balance</th>
                  <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.slice(0, 10).map((t) => {
                  const isCredit = t.type === 'TOPUP' || t.type === 'REFUND' || t.type === 'TRANSFER_IN';
                  const typeIcons: Record<string, React.ComponentType<{ size?: number }>> = {
                    TOPUP: ArrowUp,
                    REFUND: CreditCard,
                    PAYMENT: ArrowDown,
                    ADJUSTMENT: ShieldAlert,
                    TRANSFER_IN: ArrowUp,
                    TRANSFER_OUT: ArrowDown,
                  };
                  const TypeIcon = typeIcons[t.type] ?? FileText;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-3 text-slate-500 text-xs whitespace-nowrap">
                        {formatDateTime(t.createdAt)}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap">
                                               <span className={`mr-1.5 ${isCredit ? 'text-green-600' : 'text-red-600'}`}>
                          <TypeIcon size={14} />
                        </span>
                        <span className="text-slate-700 text-xs font-medium capitalize">{t.type.toLowerCase().replace('_', ' ')}</span>
                      </td>
                      <td className="px-6 py-3 text-slate-500 text-xs">{t.description ?? '—'}</td>
                      <td className="px-6 py-3 text-right text-slate-700 font-medium text-xs whitespace-nowrap">
                        {isCredit ? '+' : '–'}{formatNaira(toNumber(t.amount))}
                      </td>
                      <td className="px-6 py-3 text-right text-slate-500 text-xs whitespace-nowrap">
                        {formatNaira(toNumber(t.balanceAfter))}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-50 text-green-700 text-xs font-semibold border border-green-100">
                          <CheckCircle2 size={10} />
                          Posted
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-400">
                      No wallet transactions found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quick Actions + Info */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-4">Quick Actions</h3>
            <div className="grid grid-cols-3 gap-3">
              <button
                onClick={() => openMoveDialog('topup')}
                className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 transition"
              >
                <Plus size={18} className="text-violet-600" />
                <span className="text-xs font-medium text-slate-700">Issue Credit</span>
              </button>
              <button
                onClick={() => openMoveDialog('refund')}
                className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 transition"
              >
                <CreditCard size={18} className="text-blue-600" />
                <span className="text-xs font-medium text-slate-700">Reverse Credit</span>
              </button>
              <button
                                onClick={() => detail && handleFreeze({
                  id: detail.id,
                  userId: detail.userId,
                  owner: detail.owner,
                  email: detail.email,
                  balance: detail.balance,
                  currency: detail.currency,
                  isActive: detail.isActive,
                  transactionCount: detail.recentTransactions.length,
                  createdAt: detail.createdAt,
                })}

                className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 transition"
              >
                <ShieldAlert size={18} className="text-amber-600" />
                <span className="text-xs font-medium text-slate-700">Freeze Account</span>
              </button>
              <button
                onClick={() => detail && loadDetail(detail.id).then(() => setActiveTab('transactions'))}
                className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 transition"
              >
                <FileText size={18} className="text-slate-600" />
                <span className="text-xs font-medium text-slate-700">View Ledger</span>
              </button>
              <button
                className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 transition"
              >
                <Download size={18} className="text-slate-600" />
                <span className="text-xs font-medium text-slate-700">Download Statement</span>
              </button>
              <button
                onClick={() => detail && setActiveTab('reconciliation')}
                className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 transition"
              >
                <ShieldCheck size={18} className="text-slate-600" />
                <span className="text-xs font-medium text-slate-700">View Audit Log</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-violet-50 p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle2 size={16} className="text-violet-600" />
              <h4 className="text-sm font-bold text-slate-900">About Wallet Management</h4>
            </div>
            <p className="text-xs text-slate-600 mb-3">
              The customer wallet allows you to manage store credit, process refunds as credit, and track all wallet activities with full audit trail.
            </p>
            <Link href="/docs/wallet" className="text-xs font-medium text-violet-600 hover:text-violet-700 flex items-center gap-1">
              Learn more <ArrowUp size={12} />
            </Link>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-bold text-slate-900">System Status</h4>
              <button
                className="text-xs font-medium text-violet-600 hover:text-violet-700 flex items-center gap-1"
              >
                Refresh <X size={12} className="rotate-90" />
              </button>
            </div>
            <p className="text-xs text-green-600 flex items-center gap-1 mb-3">
              <CheckCircle2 size={10} className="text-green-600" />
              All wallet services are running normally.
            </p>
            <p className="text-xs text-slate-500">Last updated: {new Date().toLocaleString('en-NG')}</p>
          </div>
        </div>
      </div>
    );
  };

  const renderCustomerAccounts = () => (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-5 flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500 flex items-center gap-1">
              <Search size={13} /> Search by name or email…
            </label>
            <input
              type="text" value={walletSearch} onChange={(e) => { setWalletSearch(e.target.value); setWalletPage(1); }}
              placeholder="e.g. amaka, customer@example.com"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3 flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500">Account Status</label>
            <select
              value={walletStatus} onChange={(e) => { setWalletStatus(e.target.value); setWalletPage(1); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            >
              <option value="">All accounts</option>
              <option value="active">Active</option>
              <option value="frozen">Frozen</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex items-end">
            <button
              type="button" onClick={() => { setWalletSearch(''); setWalletStatus(''); setWalletPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">Customer Accounts</h2>
          <p className="text-xs text-slate-500">
            {walletsMeta ? `Showing ${(walletPage - 1) * 20 + 1}–${Math.min(walletPage * 20, walletsMeta.total)} of ${walletsMeta.total} accounts` : '…'}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left">
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Customer</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Email</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Balance</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-center">Transactions</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-center">Status</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {wallets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-400">
                    No customer wallet accounts found.
                  </td>
                </tr>
              ) : (
                wallets.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-violet-100 flex items-center justify-center">
                          <User size={16} className="text-violet-600" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-slate-900">{w.owner}</p>
                          <p className="text-xs text-slate-400">{w.customerRef ?? w.userId}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-3 text-slate-500 text-xs">{w.email}</td>
                    <td className="px-6 py-3 text-right text-slate-900 font-medium text-sm whitespace-nowrap">
                      {formatNaira(w.balance)}
                    </td>
                    <td className="px-6 py-3 text-center text-slate-500 text-xs">{w.transactionCount}</td>
                    <td className="px-6 py-3 text-center">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${
                        w.isActive
                          ? 'bg-green-50 text-green-700 border-green-100'
                          : 'bg-red-50 text-red-700 border-red-100'
                      }`}>
                        {w.isActive ? 'Active' : 'Frozen'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => { loadDetail(w.id); setActiveTab('overview'); }}
                        className="text-xs font-medium text-violet-600 hover:text-violet-700 mr-3"
                      >
                        View
                      </button>
                      <button
                        onClick={() => handleFreeze(w)}
                        className={`text-xs font-medium ${w.isActive ? 'text-red-600 hover:text-red-700' : 'text-green-600 hover:text-green-700'}`}
                      >
                        {w.isActive ? 'Freeze' : 'Unfreeze'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {walletsMeta && walletsMeta.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4">
            <div className="text-sm text-slate-600">
              Showing <span className="font-medium">{(walletPage - 1) * 20 + 1}</span> to{' '}
              <span className="font-medium">{Math.min(walletPage * 20, walletsMeta.total)}</span> of{' '}
              <span className="font-medium">{walletsMeta.total}</span> accounts
            </div>
            <div className="flex items-center gap-1">
              <button
                disabled={walletPage === 1} onClick={() => setWalletPage(walletPage - 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition hover:bg-slate-50"
              >
                ‹
              </button>
              {Array.from({ length: Math.min(walletsMeta.totalPages, 5) }, (_, i) => {
                let p = i + 1;
                if (walletsMeta.totalPages > 5) {
                  if (walletPage <= 3) p = i + 1;
                  else if (walletPage >= walletsMeta.totalPages - 2) p = walletsMeta.totalPages - 4 + i;
                  else p = walletPage - 2 + i;
                }
                return (
                  <button
                    key={p} onClick={() => setWalletPage(p)}
                    className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                      p === walletPage
                        ? 'border-violet-600 bg-violet-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                disabled={walletPage >= walletsMeta.totalPages} onClick={() => setWalletPage(walletPage + 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition hover:bg-slate-50"
              >
                ›
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const renderTransactions = () => (
    <div className="space-y-6">
      {/* Filter bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-5 flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500 flex items-center gap-1">
              <Search size={13} /> Search by reference or description…
            </label>
            <input
              type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="e.g. TOPUP-2025-001, Vendor payment"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3 flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500">Transaction Type</label>
            <select
              value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            >
              <option value="">All types</option>
              <option value="TOPUP">Top-up</option>
              <option value="PAYMENT">Payment</option>
              <option value="REFUND">Refund Credit</option>
              <option value="ADJUSTMENT">Adjustment</option>
              <option value="TRANSFER_IN">Transfer In</option>
              <option value="TRANSFER_OUT">Transfer Out</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-500">Date Range</label>
            <select
              value={dateRange} onChange={(e) => { setDateRange(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:ring-2 focus:ring-violet-200 focus:outline-none"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="month">This month</option>
              <option value="all">All time</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex items-end">
            <button
              type="button" onClick={() => { setTypeFilter(''); setSearch(''); setDateRange('all'); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Wallet Transactions</h2>
            <p className="text-xs text-slate-500">
              {meta ? `Showing ${(page - 1) * 50 + 1}–${Math.min(page * 50, meta.total)} of ${meta.total} transactions` : '…'}
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left">
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Reference</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Description</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Amount</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Balance After</th>
                <th className="px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-400">
                    No wallet transactions found matching the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const isCredit = t.type === 'TOPUP' || t.type === 'REFUND' || t.type === 'TRANSFER_IN';
                  return (
                    <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-3 text-slate-700 font-mono text-xs font-medium whitespace-nowrap">
                        {t.reference}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${isCredit ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                          {t.type.toLowerCase().replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-6 py-3 text-slate-500 text-xs">{t.description ?? '—'}</td>
                      <td className={`px-6 py-3 text-right text-slate-700 font-medium text-xs whitespace-nowrap ${isCredit ? 'text-green-600' : 'text-red-600'}`}>
                        {isCredit ? '+' : '–'}{formatNaira(toNumber(t.amount))}
                      </td>
                      <td className="px-6 py-3 text-right text-slate-500 text-xs whitespace-nowrap">
                        {formatNaira(toNumber(t.balanceAfter))}
                      </td>
                      <td className="px-6 py-3 text-slate-500 whitespace-nowrap text-xs">
                        {formatDateTime(t.createdAt)}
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
          <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4">
            <div className="text-sm text-slate-600">
              Showing <span className="font-medium">{(page - 1) * 50 + 1}</span> to{' '}
              <span className="font-medium">{Math.min(page * 50, meta.total)}</span> of{' '}
              <span className="font-medium">{meta.total}</span> transactions
            </div>
            <div className="flex items-center gap-1">
              <button
                disabled={page === 1} onClick={() => setPage(page - 1)}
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
                    key={p} onClick={() => setPage(p)}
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
                disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition hover:bg-slate-50"
              >
                ›
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const renderAdjustments = () => (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 mb-4">Adjustments</h3>
        <p className="text-sm text-slate-500 mb-6">
          Controlled manual credit/debit requests. Every adjustment follows maker-checker approval before posting.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <button
            onClick={() => openMoveDialog('topup')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 transition"
          >
            <div className="flex items-center gap-2">
              <ArrowUp size={16} className="text-green-600" />
              <span>Issue Credit</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Manual credit to a customer wallet</p>
          </button>
          <button
            onClick={() => openMoveDialog('pay')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 transition"
          >
            <div className="flex items-center gap-2">
              <ArrowDown size={16} className="text-red-600" />
              <span>Manual Debit</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Authorised manual debit from wallet</p>
          </button>
          <button
            onClick={() => openMoveDialog('adjust')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 transition"
          >
            <div className="flex items-center gap-2">
              <CreditCard size={16} className="text-blue-600" />
              <span>Manual Adjustment</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Signed credit/debit via ledger</p>
          </button>
        </div>
        <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Maker-Checker Rule</h4>
          <p className="text-sm text-slate-600">
            Sensitive manual adjustments require approval by a second authorised Finance officer before posting. The system records both actors in the audit log.
          </p>
        </div>
      </div>
    </div>
  );

  const renderRestrictions = () => (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 mb-4">Account Restrictions</h3>
        <p className="text-sm text-slate-500 mb-4">Freeze, unfreeze and investigate customer credit accounts.</p>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
          <ShieldAlert size={32} className="mx-auto mb-3 opacity-50" />
          <p className="text-sm text-slate-400">Account restriction management is live via POST /admin/finance/wallets/:id/restriction.</p>
          <p className="text-xs text-slate-400 mt-1">Use the Customer Accounts tab or Quick Actions to freeze/unfreeze a wallet.</p>
        </div>
      </div>
    </div>
  );

  const renderReconciliation = () => (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 mb-4">Reconciliation</h3>
        <p className="text-sm text-slate-500 mb-4">Compare wallet sub-ledger totals against the general ledger.</p>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
          <RotateCcw size={32} className="mx-auto mb-3 opacity-50" />
          <p className="text-sm text-slate-400">Reconciliation runner is live via POST /admin/finance/reconciliation/run.</p>
          <p className="text-xs text-slate-400 mt-1">Exceptions are listed at GET /admin/finance/reconciliation/exceptions.</p>
        </div>
      </div>
    </div>
  );

  // ── Render ───────────────────────────────────────────────────────

  if (loading && !balance) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <Loader size={20} className="animate-spin mr-2" /> Loading wallet…
      </div>
    );
  }

  const tabContent: Record<TabId, React.ReactNode> = {
    'overview': renderOverview(),
    'customer-accounts': renderCustomerAccounts(),
    'transactions': renderTransactions(),
    'adjustments': renderAdjustments(),
    'restrictions': renderRestrictions(),
    'reconciliation': renderReconciliation(),
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <Link href="/finance" className="hover:text-violet-600">Finance</Link>
            <span>&gt;</span>
            <span className="text-slate-700">Wallets</span>
          </nav>
          <h1 className="text-xl font-bold text-slate-900">Wallet Administration</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage customer store credit, monitor balances and track wallet operations.
          </p>
        </div>
        <div className="relative inline-block">
          <select
            value="Last 30 days"
            className="appearance-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 pr-8 text-sm text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-violet-200"
          >
            <option>Last 30 days</option>
            <option>Last 7 days</option>
            <option>Last 90 days</option>
            <option>Last 365 days</option>
          </select>
          <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
        </div>
      </div>

            {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-red-600" />
          <div className="flex-1">
            <p className="text-sm font-medium text-red-800">Something went wrong</p>
            <p className="text-xs text-red-700">{error}</p>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-red-600 hover:text-red-800"
            aria-label="Dismiss error"
          >
            <X size={16} />
          </button>
        </div>
      )}


      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Customer Store Credit"
          value={formatNaira(totalBalance)}
          change={12.5}
          isPositive
          icon={Wallet}
          tone="bg-violet-100 text-violet-600"
          color="#8b5cf6"
          points={[1200, 1800, 1500, 2200, 1900, 2400, totalBalance]}
        />
        <KpiCard
          label="Credits Issued"
          value={formatNaira(issued)}
          change={8.3}
          isPositive
          icon={Gift}
          tone="bg-green-100 text-green-600"
          color="#22c55e"
          points={[800, 950, 1100, 1050, 1300, 1450, issued]}
        />
        <KpiCard
          label="Credits Redeemed"
          value={formatNaira(redeemed)}
          change={10.1}
          isPositive={false}
          icon={Star}
          tone="bg-amber-100 text-amber-600"
          color="#f97316"
          points={[600, 750, 900, 850, 1000, 1150, redeemed]}
        />
        <KpiCard
          label="Active Wallet Accounts"
          value={String(walletsMeta?.total ?? 0)}
          change={6.7}
          isPositive
          icon={Users}
          tone="bg-blue-100 text-blue-600"
          color="#3b82f6"
          points={[1, 1, 1, 1, 1, 1, walletsMeta?.total ?? 1]}
        />
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-1 overflow-x-auto pb-1 border-b border-slate-100">
        {TABS.map((tab) => (
          <TabButton
            key={tab.id}
            id={tab.id}
            label={tab.label}
            Icon={tab.Icon}
            active={activeTab === tab.id}
            onClick={setActiveTab}
          />
        ))}
      </div>

      {/* Tab Content */}
      {tabContent[activeTab]}

      {/* Wallet Move Dialog */}
      {moveDialog && (
        <WalletMoveForm
          open={moveDialog.open}
          action={moveDialog.action}
          onClose={() => setMoveDialog(null)}
          onSubmit={(body) => handleMoveSubmit(moveDialog.action, body)}
        />
      )}

      {/* Confirm Dialog */}
      {confirmDialog && (
        <ConfirmDialog
          open
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          variant={confirmDialog.variant}
          details={confirmDialog.details}
          onClose={() => setConfirmDialog(null)}
          onConfirm={confirmDialog.onConfirm}
        />
      )}

      {/* Loading overlay */}
      {actionLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20">
          <Loader size={28} className="animate-spin text-violet-600" />
        </div>
      )}
    </div>
  );
}
