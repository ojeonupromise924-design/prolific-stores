import { api } from './api';

export interface PaginatedMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginatedMeta;
}


export interface FinanceDashboard {
  grossMerchandiseValue: number;
  revenue: {
    commission: number;
    shipping: number;
    productSales: number;
    total: number;
  };
  expenses: {
    paymentProcessing: number;
  };
  sellerPayable: number;
  customerLiability: number;
  cashPosition: number;
  settlementPipeline: {
    pending: number;
    eligible: number;
    approvedAwaitingPayout: number;
  };
  refunds: {
    open: number;
    completedValue: number;
  };
}

export interface FinanceTransaction {
  id: string;
  reference: string;
  type: string;
  status: string;
  description?: string;
  postedAt?: string;
  createdAt: string;
  ledgerEntries: Array<{
    lineNumber: number;
    accountCode: string;
    accountName: string;
    memo?: string;
    debit?: number;
    credit?: number;
    financialAccount: { code: string; name: string; type: string };
  }>;
  order?: {
    id: string;
    total: number;
    status: string;
    user?: { firstName: string; lastName: string } | null;
    items?: Array<{
      sellerId: string | null;
      productName: string;
      seller: { businessName: string } | null;
    }>;
  } | null;
}



export interface FinanceTransactionsResponse {
  data: FinanceTransaction[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface SellerBalanceInfo {
  seller: {
    id: string;
    businessName: string;
    businessEmail: string;
    commissionRate: number;
    settlementCycle: string;
    isActive: boolean;
  };
  balance: {
    pending: number;
    available: number;
    paid: number;
  };
  settlements: { pending: number; eligible: number };
  payoutsApproved: number;
}

export interface SellerSettlement {
  id: string;
  sellerId: string;
  orderId?: string;
  grossAmount: number;
  commission: number;
  netAmount: number;
  status: string;
  eligibleAt?: string;
  settledAt?: string;
  createdAt: string;
  order?: { id: string; total: number; status: string } | null;
}

export interface SettlementWithSeller extends SellerSettlement {
  seller?: { id: string; businessName: string } | null;
}

export interface SettlementsResponse {
  data: SettlementWithSeller[];
  summary: {
    totalGross: number;
    totalPaid: number;
    totalPending: number;
    activeSellers: number;
  };
  meta: PaginatedMeta;
}


export interface Refund {
  id: string;
  reference: string;
  orderId: string;
  amount: number;
  status: string;
  reason: string;
  requestedAt: string;
  completedAt?: string;
}

export interface WalletTransaction {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  reference: string;
  description?: string;
  createdAt: string;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: string;
  balance: number;
}

export function toNumber(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val == null) return 0;
  if (typeof val === 'string') return Number(val) || 0;
  if (typeof (val as { toNumber?: () => number }).toNumber === 'function') {
    return (val as { toNumber: () => number }).toNumber();
  }
  return Number(val) || 0;
}


export function getFinanceDashboard(accessToken: string | null) {
  return api.get<FinanceDashboard>('/admin/finance/dashboard', accessToken);
}

export function listFinanceTransactions(
  params: {
    type?: string;
    orderId?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.type) query.set('type', params.type);
  if (params.orderId) query.set('orderId', params.orderId);
  if (params.startDate) query.set('startDate', params.startDate);
  if (params.endDate) query.set('endDate', params.endDate);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<FinanceTransactionsResponse>(
    `/admin/finance/transactions?${query}`,
    accessToken,
  );
}


export function getFinanceTransaction(id: string, accessToken: string | null) {
  return api.get<FinanceTransaction>(`/admin/finance/transactions/${id}`, accessToken);
}

export function getSellerBalance(sellerId: string, accessToken: string | null) {
  return api.get<SellerBalanceInfo>(`/admin/finance/sellers/${sellerId}/balance`, accessToken);
}

export function getSellerSettlements(
  sellerId: string,
  params: { status?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<PaginatedResponse<SellerSettlement>>(
    `/admin/finance/sellers/${sellerId}/settlements?${query}`,
    accessToken,
  );
}

export function listSettlements(
  params: { status?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<SettlementsResponse>(
    `/admin/finance/settlements?${query}`,
    accessToken,
  );
}

export function approveSettlement(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/settlements/${id}/approve`, undefined, accessToken);
}

export function placeSettlementOnHold(
  id: string,
  body: { reason: string },
  accessToken: string | null,
) {
  return api.post(`/admin/finance/settlements/${id}/hold`, body, accessToken);
}

export function releaseSettlementHold(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/settlements/${id}/release`, undefined, accessToken);
}

export function returnSettlementToEligible(
  id: string,
  body: { reason: string },
  accessToken: string | null,
) {
  return api.post(
    `/admin/finance/settlements/${id}/return-to-eligible`,
    body,
    accessToken,
  );
}


export function getSellerPayouts(sellerId: string, accessToken: string | null) {
  return api.get<PaginatedResponse<Record<string, unknown>>>(
    `/admin/finance/sellers/${sellerId}/payouts`,
    accessToken
  );
}

export function listRefunds(
  params: { status?: string; orderId?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.orderId) query.set('orderId', params.orderId);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<RefundsResponse>(
    `/admin/finance/refunds?${query}`,
    accessToken,
  );
}

export function requestRefund(
  body: { orderId: string; amount: string; reason: string },
  accessToken: string | null,
) {
  return api.post<{ id: string }>('/admin/finance/refunds', body, accessToken);
}

export interface RefundRow {
  id: string;
  reference: string;
  orderId: string;
  amount: number;
  reason: string;
  status: string;
  requestedAt: string;
  approvedAt?: string | null;
  completedAt?: string | null;
  failureReason?: string | null;
  providerReference?: string | null;
  order?: {
    id: string;
    total: number;
    status: string;
    user?: { id: string; firstName: string; lastName: string } | null;
  } | null;
  payment?: {
    id: string;
    amount: number;
    status: string;
    paystackRef: string | null;
  } | null;
  financialTransaction?: {
    id: string;
    ledgerEntries: Array<{
      lineNumber: number;
      accountCode: string;
      accountName: string;
      debit?: number;
      credit?: number;
      memo?: string;
    }>;
  } | null;
}

export interface RefundsResponse {
  data: RefundRow[];
  meta: PaginatedMeta;
}

export function getRefund(id: string, accessToken: string | null) {
  return api.get<RefundRow>(`/admin/finance/refunds/${id}`, accessToken);
}

export function rejectRefund(
  id: string,
  body: { reason: string },
  accessToken: string | null,
) {
  return api.post(`/admin/finance/refunds/${id}/reject`, body, accessToken);
}

export function executeRefund(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/refunds/${id}/execute`, undefined, accessToken);
}

export function retryRefund(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/refunds/${id}/retry`, undefined, accessToken);
}

export function approveRefund(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/refunds/${id}/approve`, undefined, accessToken);
}


export function listPayouts(
  params: { status?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<PaginatedResponse<Record<string, unknown>>>(
    `/admin/finance/payouts?${query}`,
    accessToken,
  );
}

export interface SellerPayoutRow {
  id: string;
  reference: string;
  amount: number;
  status: string;
  provider?: string | null;
  providerReference?: string | null;
  failureReason?: string | null;
  requestedAt?: string | null;
  processedAt?: string | null;
  createdAt: string;
  seller: { id: string; businessName: string; bankName?: string | null; accountName?: string | null } | null;
  batch: { id: string; reference: string; status: string } | null;
  settlements: Array<{
    settlementId: string;
    amount: number;
    settlement: { id: string; orderId: string | null; netAmount: number; status: string } | null;
  }>;
  attempts: Array<{
    id: string;
    provider: string;
    paystackRef: string | null;
    amount: number;
    status: string;
    failureMessage: string | null;
    createdAt: string;
  }>;
}

export interface SellerPayoutsResponse {
  data: SellerPayoutRow[];
  summary: {
    totalAmount: number;
    completedAmount: number;
    pendingAmount: number;
    sellersPaid: number;
  };
  meta: PaginatedMeta;
}

export function listSellerPayouts(
  params: { status?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<SellerPayoutsResponse>(
    `/admin/finance/payouts/list?${query}`,
    accessToken,
  );
}

export function approvePayout(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/payouts/${id}/approve`, undefined, accessToken);
}

export function approveSinglePayout(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/payouts/${id}/approve-single`, undefined, accessToken);
}


export function processPayout(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/payouts/${id}/process`, undefined, accessToken);
}

export function cancelPayout(id: string, body: { reason: string }, accessToken: string | null) {
  return api.post(`/admin/finance/payouts/${id}/cancel`, body, accessToken);
}

export function retryPayout(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/payouts/${id}/retry`, undefined, accessToken);
}


export function buildPayoutBatch(accessToken: string | null) {
  return api.post<{ id: string }>('/admin/finance/payouts', {}, accessToken);
}

export function approvePayoutBatch(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/payouts/${id}/approve`, undefined, accessToken);
}

export function processPayoutBatch(id: string, accessToken: string | null) {
  return api.post(`/admin/finance/payouts/${id}/process`, undefined, accessToken);
}

export function getTrialBalance(accessToken: string | null) {
  return api.get<TrialBalanceRow[]>('/admin/finance/trial-balance', accessToken);
}

export function listAuditLogs(
  params: { entityType?: string; entityId?: string; action?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.entityType) query.set('entityType', params.entityType);
  if (params.entityId) query.set('entityId', params.entityId);
  if (params.action) query.set('action', params.action);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<PaginatedResponse<Record<string, unknown>>>(
    `/admin/finance/audit?${query}`,
    accessToken,
  );
}

export function runReconciliation(accessToken: string | null) {
  return api.post<{ id: string }>('/admin/finance/reconciliation/run', undefined, accessToken);
}

export function listReconciliationExceptions(
  params: { page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<PaginatedResponse<Record<string, unknown>>>(
    `/admin/finance/reconciliation/exceptions?${query}`,
    accessToken,
  );
}

export interface ReconciliationLatest {
  id: string;
  provider: string;
  reconciliationDate: string;
  totalSystemAmount: number;
  totalProviderAmount: number;
  matchedCount: number;
  unmatchedCount: number;
  status: string;
  items: Array<{
    id: string;
    internalReference: string;
    providerReference: string;
    systemAmount: number;
    providerAmount: number;
    difference: number;
    status: string;
    notes?: string | null;
    createdAt: string;
  }>;
}

export function getReconciliationLatest(accessToken: string | null) {
  return api.get<ReconciliationLatest>('/admin/finance/reconciliation', accessToken);
}

export interface ReconciliationRecord {
  id: string;
  reconciliationId: string;
  internalReference: string | null;
  providerReference: string | null;
  bankReference: string | null;
  source: string | null;
  transactionType: string | null;
  expectedAmount: number | null;
  actualAmount: number | null;
  difference: number | null;
  exceptionType: string | null;
  age: string | null;
  assignedTo: string | null;
  assignedBy: string | null;
  assignedAt: string | null;
  status: string;
  skipReason: string | null;
  resolutionCategory: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  escalationReason: string | null;
  escalatedBy: string | null;
  escalatedAt: string | null;
  createdAt: string;
  updatedAt: string;
    notes?: Array<{
    id: string;
    note: string;
    authorId: string | null;
    attachmentUrl?: string | null;
    createdAt: string;
  }>;
  matches?: Array<{
    id: string;
    method: string;
    internalReference?: string | null;
    providerReference?: string | null;
    bankReference?: string | null;
    matchedBy?: string | null;
    matchedAt: string;
    reason: string | null;
  }>;
}

export interface ReconciliationRecordsResponse {
  data: ReconciliationRecord[];
  meta: PaginatedMeta;
}

export interface ReconciliationRunRow {
  id: string;
  provider: string;
  reconciliationDate: string;
  totalSystemAmount: number;
  totalProviderAmount: number;
  matchedCount: number;
  unmatchedCount: number;
  status: string;
  createdAt: string;
}

export interface StatementImportRow {
  id: string;
  source: string;
  provider: string | null;
  fileName: string;
  recordCount: number;
  importedCount: number;
  duplicateCount: number;
  errorCount: number;
  status: string;
  createdAt: string;
}

export interface ReconciliationMatchRow {
  id: string;
  method: string;
  matchedAt: string;
  reason: string | null;
}

export interface ReconciliationAuditRow {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export interface ReconciliationCompare {
  internal: { reference: string | null; amount: number | null; source: string; status: string };
  provider: { reference: string | null; amount: number | null; source: string; status: string };
  bank: { reference: string | null; amount: number | null; source: string; status: string };
  comparison: {
    expectedAmount: number | null;
    actualAmount: number | null;
    difference: number | null;
    exceptionType: string | null;
    notes: string | null;
  };
}

export interface FinanceStaffRow {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
}


export function listReconciliationRecords(
  params: {
    status?: string;
    source?: string;
    exceptionType?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
  },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.source) query.set('source', params.source);
  if (params.exceptionType) query.set('exceptionType', params.exceptionType);
  if (params.search) query.set('search', params.search);
  if (params.startDate) query.set('startDate', params.startDate);
  if (params.endDate) query.set('endDate', params.endDate);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  if (params.sortBy) query.set('sortBy', params.sortBy);
  if (params.sortDir) query.set('sortDir', params.sortDir);
  return api.get<ReconciliationRecordsResponse>(
    `/admin/finance/reconciliation/records?${query}`,
    accessToken,
  );
}

export function getReconciliationRecord(id: string, accessToken: string | null) {
  return api.get<ReconciliationRecord>(`/admin/finance/reconciliation/records/${id}`, accessToken);
}

export function compareReconciliationRecord(id: string, accessToken: string | null) {
  return api.get<ReconciliationCompare>(
    `/admin/finance/reconciliation/records/${id}/compare`,
    accessToken,
  );
}

export function listMatchingHistory(id: string, accessToken: string | null) {
  return api.get<ReconciliationMatchRow[]>(
    `/admin/finance/reconciliation/records/${id}/history`,
    accessToken,
  );
}
export function matchRecordManually(
  id: string,
  body: { internalReference?: string; providerReference?: string; bankReference?: string; reason: string },
  accessToken: string | null,
) {
  return api.post(`/admin/finance/reconciliation/records/${id}/match`, body, accessToken);
}

export function assignReconciliationRecord(
  id: string,
  body: { assignTo: string; reason?: string },
  accessToken: string | null,
) {
  return api.post(`/admin/finance/reconciliation/records/${id}/assign`, body, accessToken);
}

export function addReconciliationNote(
  id: string,
  body: { note: string; attachmentUrl?: string },
  accessToken: string | null,
) {
  return api.post(`/admin/finance/reconciliation/records/${id}/notes`, body, accessToken);
}

export function resolveReconciliationRecord(
  id: string,
  body: { category: string; explanation: string; evidence?: string },
  accessToken: string | null,
) {
  return api.post(`/admin/finance/reconciliation/records/${id}/resolve`, body, accessToken);
}

export function escalateReconciliationRecord(
  id: string,
  body: { reason: string; escalateTo?: string },
  accessToken: string | null,
) {
  return api.post(`/admin/finance/reconciliation/records/${id}/escalate`, body, accessToken);
}

export function importStatement(
  body: { source: string; provider?: string; periodStart?: string; periodEnd?: string; fileName: string; recordCount: number },
  accessToken: string | null,
) {
  return api.post('/admin/finance/reconciliation/import', body, accessToken);
}
export function listStatementImports(accessToken: string | null) {
  return api.get<StatementImportRow[]>('/admin/finance/reconciliation/imports', accessToken);
}

export function listReconciliationRuns(accessToken: string | null) {
  return api.get<ReconciliationRunRow[]>('/admin/finance/reconciliation/runs', accessToken);
}

export function getReconciliationAuditLogs(id: string, accessToken: string | null) {
  return api.get<ReconciliationAuditRow[]>(
    `/admin/finance/reconciliation/records/${id}/audit`,
    accessToken,
  );
}

export function listFinanceStaff(accessToken: string | null) {
  return api.get<FinanceStaffRow[]>('/admin/finance/reconciliation/staff', accessToken);
}

export interface ReconciliationReportRow {
  fileName: string;
  content: string;
}

export function downloadReconciliationReport(id: string, accessToken: string | null) {
  return api.get<ReconciliationReportRow>(
    `/admin/finance/reconciliation/records/${id}/report`,
    accessToken,
  );
}

export function walletBalance(accessToken: string | null) {
  return api.get<{ balance: number; currency: string }>('/wallet/balance', accessToken);
}

export function walletTopup(
  body: { amount: string; reference: string; description?: string },
  accessToken: string | null,
) {
  return api.post<{ id: string }>('/wallet/topup', body, accessToken);
}

export function walletPay(
  body: { amount: string; reference: string; description?: string },
  accessToken: string | null,
) {
  return api.post<{ id: string }>('/wallet/pay', body, accessToken);
}

export function walletRefund(
  body: { amount: string; reference: string; description?: string },
  accessToken: string | null,
) {
  return api.post<{ id: string }>('/wallet/refund', body, accessToken);
}

export function listWalletTransactions(
  params: { page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<PaginatedResponse<WalletTransaction>>(
    `/wallet/transactions?${query}`,
    accessToken,
  );
}

export interface AdminWallet {
  id: string;
  userId: string;
  owner: string;
  email: string;
  balance: number;
  currency: string;
  isActive: boolean;
  transactionCount: number;
  createdAt: string;
  customerRef?: string;
}

export interface WalletBreakdown {
  refundCredit: number;
  promotionalCredit: number;
  referralReward: number;
  totalCreditsIssued: number;
  totalRedeemed: number;
}

export interface WalletDetail {
  id: string;
  userId: string;
  owner: string;
  email: string;
  customerRef: string;
  balance: number;
  currency: string;
  isActive: boolean;
  createdAt: string;
  breakdown: WalletBreakdown;
  recentTransactions: WalletTransaction[];
}

export interface AdminWalletsResponse {
  data: AdminWallet[];
  meta: PaginatedMeta;
}

export function listAdminWallets(
  params: { search?: string; status?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.search) query.set('search', params.search);
  if (params.status) query.set('status', params.status);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<AdminWalletsResponse>(
    `/admin/finance/wallets?${query}`,
    accessToken,
  );
}

export function getWalletDetail(id: string, accessToken: string | null) {
  return api.get<WalletDetail>(`/admin/finance/wallets/${id}`, accessToken);
}

export interface RestrictWalletResult {
  id: string;
  isActive: boolean;
  action: string;
  reason: string;
  createdAt: string;
}

export function restrictWallet(
  id: string,
  body: { action: 'FREEZE' | 'UNFREEZE' | 'INVESTIGATE'; reason: string; notes?: string },
  accessToken: string | null,
) {
  return api.post<RestrictWalletResult>(
    `/admin/finance/wallets/${id}/restriction`,
    body,
    accessToken,
  );
}

export interface AdjustWalletResult {
  wallet: { id: string; balance: number };
  balance: number;
}

export function adjustWallet(
  body: { amount: string; reference: string; description?: string },
  accessToken: string | null,
) {
  return api.post<AdjustWalletResult>('/admin/finance/wallets/adjust', body, accessToken);
}

export function getWalletLedger(
  id: string,
  params: { page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<PaginatedResponse<Record<string, unknown>>>(
    `/admin/finance/wallets/${id}/ledger?${query}`,
    accessToken,
  );
}

export function getWalletAudit(
  id: string,
  params: { page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<PaginatedResponse<Record<string, unknown>>>(
    `/admin/finance/wallets/${id}/audit?${query}`,
    accessToken,
  );
}


export function postManualTransaction(
  body: {
    reference: string;
    type: 'TRANSFER' | 'ADJUSTMENT';
    description?: string;
    lines: Array<{ accountCode: string; debit?: string; credit?: string; memo?: string }>;
  },
  accessToken: string | null,
) {
  return api.post<{ id: string }>('/admin/finance/transactions/manual', body, accessToken);
}

export interface FinanceTimeseriesRow {
  date: string;
  revenue: number;
  payouts: number;
  refunds: number;
}

export function getFinanceTimeseries(days: number, accessToken: string | null) {
  return api.get<{ data: FinanceTimeseriesRow[] }>(
    `/admin/finance/timeseries?days=${days}`,
    accessToken,
  );
}

// ── Reports ────────────────────────────────────────────────────────

export interface ReportDashboard {
  period: { start: string; end: string; label: string };
  kpis: {
    totalRevenue: number;
    revenueChange: number;
    totalOrders: number;
    ordersChange: number;
    totalPayouts: number;
    payoutsChange: number;
    activeCustomers: number;
    customersChange: number;
  };
  revenueByChannel: Array<{ channel: string; amount: number; percentage: number }>;
  insights: {
    revenueGrowth: number;
    reconciliationRate: number;
    avgPayoutTimeHours: number;
    refunds: number;
    refundsChange: number;
  };
  timeseries: Array<{ date: string; revenue: number; payouts: number; refunds: number }>;
  popularReports: Array<{ type: string; title: string; description: string }>;
}

export interface GeneratedReportRow {
  id: string;
  reportType: string;
  title: string;
  status: string;
  sensitivity: string;
  format: string;
  periodStart: string | null;
  periodEnd: string | null;
  summary: Record<string, unknown> | null;
  rowCount: number;
  errorMessage: string | null;
  generatedBy: string | null;
  generatedAt: string | null;
  shareToken: string | null;
  version: number;
  rootId: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface GeneratedReportsResponse {
  data: GeneratedReportRow[];
  meta: PaginatedMeta;
}

export interface ReportHistoryRow {
  id: string;
  version: number;
  status: string;
  rowCount: number;
  errorMessage: string | null;
  generatedBy: string | null;
  generatedAt: string | null;
  createdAt: string;
}

export interface ReportFile {
  fileName: string;
  mime: string;
  content: string;
}

export interface ShareReportResult {
  id: string;
  shareToken: string;
  shareUrl: string;
}

export function getReportDashboard(days: number, accessToken: string | null) {
  return api.get<ReportDashboard>(`/admin/finance/reports/dashboard?days=${days}`, accessToken);
}

export function listGeneratedReports(
  params: { status?: string; reportType?: string; search?: string; page?: number; limit?: number },
  accessToken: string | null,
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.reportType) query.set('reportType', params.reportType);
  if (params.search) query.set('search', params.search);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  return api.get<GeneratedReportsResponse>(`/admin/finance/reports?${query}`, accessToken);
}

export function getGeneratedReport(id: string, accessToken: string | null) {
  return api.get<GeneratedReportRow>(`/admin/finance/reports/${id}`, accessToken);
}

export function generateReport(
  body: { reportType: string; periodStart?: string; periodEnd?: string },
  accessToken: string | null,
) {
  return api.post<GeneratedReportRow>('/admin/finance/reports/generate', body, accessToken);
}

export function regenerateReport(id: string, accessToken: string | null) {
  return api.post<GeneratedReportRow>(`/admin/finance/reports/${id}/regenerate`, undefined, accessToken);
}

export function cancelReportGeneration(id: string, accessToken: string | null) {
  return api.post<GeneratedReportRow>(`/admin/finance/reports/${id}/cancel`, undefined, accessToken);
}

export function archiveReport(id: string, accessToken: string | null) {
  return api.post<GeneratedReportRow>(`/admin/finance/reports/${id}/archive`, undefined, accessToken);
}

export function restoreReport(id: string, accessToken: string | null) {
  return api.post<GeneratedReportRow>(`/admin/finance/reports/${id}/restore`, undefined, accessToken);
}

export function deleteReport(id: string, accessToken: string | null) {
  return api.post<{ id: string; deleted: boolean }>(`/admin/finance/reports/${id}/delete`, undefined, accessToken);
}

export function shareReport(id: string, accessToken: string | null) {
  return api.post<ShareReportResult>(`/admin/finance/reports/${id}/share`, undefined, accessToken);
}

export function revokeReportShare(id: string, accessToken: string | null) {
  return api.post<{ id: string; revoked: boolean }>(`/admin/finance/reports/${id}/revoke-share`, undefined, accessToken);
}

export function downloadGeneratedReport(id: string, accessToken: string | null) {
  return api.get<ReportFile>(`/admin/finance/reports/${id}/download`, accessToken);
}

export function getReportHistory(id: string, accessToken: string | null) {
  return api.get<ReportHistoryRow[]>(`/admin/finance/reports/${id}/history`, accessToken);
}

export function exportAllReports(accessToken: string | null) {
  return api.get<ReportFile>('/admin/finance/reports/export-all', accessToken);
}