import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../prisma/prisma.service';
import { FinanceService } from '../finance.service';
import { AuditService } from '../audit/audit.service';
import { AccountCode } from '../constants/account-codes';
import { PaystackService } from '../../orders/paystack.service';

/** Differences at or below this are treated as rounding noise. */
const DEFAULT_TOLERANCE = new Decimal('0.01');

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
    private readonly audit: AuditService,
    private readonly paystack: PaystackService,
  ) {}

  /**
   * Compares what the system believes against what Paystack actually
   * settled, and records the differences.
   *
   * The point is to catch money leakage before it becomes invisible: a fee
   * we estimated wrongly, a payment Paystack never received, a refund we
   * recorded but Paystack did not.
   */
  async run(options: { days?: number; actorId?: string } = {}) {
    const days = options.days ?? 30;
    const since = new Date();
    since.setDate(since.getDate() - days);

    const payments = await this.prisma.payment.findMany({
      where: {
        status: 'SUCCESS',
        paidAt: { gte: since, not: null },
        order: { paystackRef: { not: null } },
      },
      include: {
        order: { select: { id: true, total: true, paystackRef: true } },
      },
      orderBy: { paidAt: 'asc' },
      take: 500,
    });

    const reconciliation = await this.prisma.reconciliation.create({
      data: {
        provider: 'paystack',
        reconciliationDate: new Date(),
        totalSystemAmount: new Decimal(0),
        totalProviderAmount: new Decimal(0),
        matchedCount: 0,
        unmatchedCount: 0,
        status: 'UNMATCHED',
      },
    });

    let totalSystem = new Decimal(0);
    let totalProvider = new Decimal(0);
    let matched = 0;
    let unmatched = 0;
    let exceptions = 0;

    for (const payment of payments) {
      const reference = payment.order?.paystackRef;
      if (!reference) continue;

      const systemAmount = new Decimal(payment.amount);
      totalSystem = totalSystem.plus(systemAmount);

      let providerAmount: Decimal | null = null;
      let providerStatus: string | null = null;
      let providerFees: Decimal | null = null;

      try {
        const timeline = await this.paystack.transactionTimeline(reference);
        providerAmount = new Decimal(timeline.net_amount ?? timeline.amount);
        providerStatus = timeline.status;
        providerFees = new Decimal(timeline.fees ?? 0);
        totalProvider = totalProvider.plus(providerAmount);
      } catch (error) {
        this.logger.warn(
          `Could not fetch timeline for ${reference}: ${error instanceof Error ? error.message : String(error)}`,
        );
        unmatched++;
        exceptions++;

        await this.prisma.reconciliationItem.create({
          data: {
            reconciliationId: reconciliation.id,
            internalReference: reference,
            providerReference: reference,
            systemAmount,
            providerAmount: new Decimal(0),
            difference: systemAmount,
            status: 'EXCEPTION',
            notes:
              'Provider timeline unavailable — transaction could not be verified.',
          },
        });

        continue;
      }

      const difference = systemAmount.minus(providerAmount);
      const withinTolerance = difference
        .abs()
        .lessThanOrEqualTo(DEFAULT_TOLERANCE);

      if (withinTolerance && providerStatus === 'success') {
        matched++;
      } else {
        unmatched++;
        exceptions++;

        await this.prisma.reconciliationItem.create({
          data: {
            reconciliationId: reconciliation.id,
            internalReference: reference,
            providerReference: reference,
            systemAmount,
            providerAmount,
            difference,
            status: 'EXCEPTION',
            notes: this.explainDifference(
              systemAmount,
              providerAmount,
              providerStatus,
              providerFees,
            ),
          },
        });
      }
    }

    const status =
      exceptions === 0 ? 'RESOLVED' : unmatched > 0 ? 'EXCEPTION' : 'MATCHED';

    const updated = await this.prisma.reconciliation.update({
      where: { id: reconciliation.id },
      data: {
        totalSystemAmount: totalSystem,
        totalProviderAmount: totalProvider,
        matchedCount: matched,
        unmatchedCount: unmatched,
        status,
      },
    });

    await this.audit.log({
      actorId: options.actorId,
      action: 'RECONCILIATION_RUN',
      entityType: 'Reconciliation',
      entityId: updated.id,
      after: {
        status,
        matched,
        unmatched,
        exceptions,
        totalSystem: totalSystem.toString(),
        totalProvider: totalProvider.toString(),
      },
    });

    return {
      id: updated.id,
      status: updated.status,
      matchedCount: matched,
      unmatchedCount: unmatched,
      exceptions,
      totalSystemAmount: Number(totalSystem),
      totalProviderAmount: Number(totalProvider),
    };
  }

  /**
   * Turns a raw difference into a likely explanation, so the exceptions
   * queue is actionable rather than just a list of mismatches.
   */
  private explainDifference(
    systemAmount: Decimal,
    providerAmount: Decimal,
    providerStatus: string | null,
    providerFees: Decimal | null,
  ): string {
    if (providerStatus && providerStatus !== 'success') {
      return `Provider reports the transaction as "${providerStatus}" while the system recorded it as successful.`;
    }

    if (providerFees && !providerFees.isZero()) {
      const implied = systemAmount.minus(providerAmount);
      if (
        implied
          .abs()
          .lessThanOrEqualTo(providerFees.abs().plus(DEFAULT_TOLERANCE))
      ) {
        return 'Difference is explained by the provider fee charged on this transaction.';
      }
    }

    if (providerAmount.lessThan(systemAmount)) {
      return 'Provider settled less than the system recorded — likely a partial settlement or an unrecorded fee.';
    }

    if (providerAmount.greaterThan(systemAmount)) {
      return 'Provider settled more than the system recorded — likely a duplicate capture or an unrecorded credit.';
    }

    return 'Amounts differ beyond the provider fee — investigate manually.';
  }

  /**
   * Posts the real provider fee for a transaction, correcting the estimate
   * that was used at capture time. Called once reconciliation knows the
   * actual figure.
   */
  async postFeeCorrection(params: {
    reference: string;
    orderId: string;
    estimatedFee: Decimal;
    actualFee: Decimal;
    actorId?: string;
  }) {
    const difference = params.actualFee.minus(params.estimatedFee);

    if (difference.isZero()) return null;

    // A higher real fee is an extra expense; a lower one reverses part of it.
    const lines = difference.isPositive()
      ? [
          {
            accountCode: AccountCode.PAYMENT_PROCESSING_EXPENSE,
            debit: difference,
            memo: `Gateway fee correction ${params.reference}`,
          },
          {
            accountCode: AccountCode.PAYMENT_CLEARING,
            credit: difference,
            memo: `Gateway fee correction ${params.reference}`,
          },
        ]
      : [
          {
            accountCode: AccountCode.PAYMENT_CLEARING,
            debit: difference.abs(),
            memo: `Gateway fee correction ${params.reference}`,
          },
          {
            accountCode: AccountCode.PAYMENT_PROCESSING_EXPENSE,
            credit: difference.abs(),
            memo: `Gateway fee correction ${params.reference}`,
          },
        ];

    return this.finance.postTransaction({
      reference: `FEE_CORR_${params.reference}`,
      type: 'ADJUSTMENT',
      description: `Gateway fee correction for ${params.orderId}`,
      idempotencyKey: `fee_correction_${params.reference}`,
      createdByUserId: params.actorId,
      orderId: params.orderId,
      lines,
    });
  }

  async getLatest() {
    const latest = await this.prisma.reconciliation.findFirst({
      orderBy: { createdAt: 'desc' },
      include: { items: true },
    });

    if (!latest) return null;

    return {
      ...latest,
      totalSystemAmount: Number(latest.totalSystemAmount),
      totalProviderAmount: Number(latest.totalProviderAmount),
      items: latest.items.map((i) => ({
        ...i,
        systemAmount: Number(i.systemAmount),
        providerAmount: Number(i.providerAmount),
        difference: Number(i.difference),
      })),
    };
  }

  async listExceptions(filters: { page?: number; limit?: number } = {}) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 50;

    const where: Prisma.ReconciliationItemWhereInput = { status: 'EXCEPTION' };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.reconciliationItem.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          reconciliation: {
            select: { id: true, provider: true, reconciliationDate: true },
          },
        },
      }),
      this.prisma.reconciliationItem.count({ where }),
    ]);

    return {
      data: data.map((i) => ({
        ...i,
        systemAmount: Number(i.systemAmount),
        providerAmount: Number(i.providerAmount),
        difference: Number(i.difference),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Daily reconciliation sweep. This is what keeps the dashboard's
   * "does our database agree with the payment provider" answer honest.
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async scheduledRun() {
    try {
      const result = await this.run();
      this.logger.log(
        `Reconciliation complete: ${result.matchedCount} matched, ${result.unmatchedCount} unmatched, ${result.exceptions} exceptions`,
      );
    } catch (error) {
      this.logger.error(
        'Scheduled reconciliation failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Record-level operations (three-way reconciliation)
  // ─────────────────────────────────────────────────────────────

  async listRecords(filters: {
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
  }) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const where: Prisma.ReconciliationRecordWhereInput = {};

    if (filters.status && filters.status !== 'all') {
      where.status = filters.status;
    }
    if (filters.source && filters.source !== 'all') {
      where.source = filters.source;
    }
    if (filters.exceptionType && filters.exceptionType !== 'all') {
      where.exceptionType = filters.exceptionType;
    }
    if (filters.search) {
      where.OR = [
        {
          internalReference: { contains: filters.search, mode: 'insensitive' },
        },
        {
          providerReference: { contains: filters.search, mode: 'insensitive' },
        },
        { bankReference: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    if (filters.startDate || filters.endDate) {
      where.createdAt = {};
      if (filters.startDate) where.createdAt.gte = new Date(filters.startDate);
      if (filters.endDate) where.createdAt.lte = new Date(filters.endDate);
    }

    const sortBy = filters.sortBy ?? 'createdAt';
    const sortDir = filters.sortDir ?? 'desc';

    const [data, total] = await this.prisma.$transaction([
      this.prisma.reconciliationRecord.findMany({
        where,
        orderBy: { [sortBy]: sortDir },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          reconciliation: {
            select: { id: true, provider: true, reconciliationDate: true },
          },
          notes: { orderBy: { createdAt: 'desc' }, take: 10 },
          matches: { orderBy: { matchedAt: 'desc' }, take: 10 },
        },
      }),
      this.prisma.reconciliationRecord.count({ where }),
    ]);

    return {
      data: data.map((r) => ({
        ...r,
        expectedAmount: r.expectedAmount ? Number(r.expectedAmount) : null,
        actualAmount: r.actualAmount ? Number(r.actualAmount) : null,
        difference: r.difference ? Number(r.difference) : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getRecord(id: string) {
    const record = await this.prisma.reconciliationRecord.findUnique({
      where: { id },
      include: {
        reconciliation: {
          select: { id: true, provider: true, reconciliationDate: true },
        },
        notes: { orderBy: { createdAt: 'desc' } },
        matches: { orderBy: { matchedAt: 'desc' } },
      },
    });
    if (!record) throw new NotFoundException('Reconciliation record not found');
    return {
      ...record,
      expectedAmount: record.expectedAmount
        ? Number(record.expectedAmount)
        : null,
      actualAmount: record.actualAmount ? Number(record.actualAmount) : null,
      difference: record.difference ? Number(record.difference) : null,
    };
  }

  async compareRecord(id: string) {
    const record = await this.getRecord(id);
    return {
      record,
      internal: {
        reference: record.internalReference,
        amount: record.expectedAmount,
        source: 'LEDGER',
        status: 'Recorded',
      },
      provider: {
        reference: record.providerReference,
        amount: record.actualAmount,
        source: record.source ?? 'PAYSTACK',
        status: 'Recorded',
      },
      bank: {
        reference: record.bankReference,
        amount: record.actualAmount,
        source: 'BANK',
        status: record.status === 'MATCHED' ? 'Received' : 'Pending',
      },
      comparison: {
        expectedAmount: record.expectedAmount,
        actualAmount: record.actualAmount,
        difference: record.difference,
        exceptionType: record.exceptionType,
        notes: record.notes,
      },
    };
  }

  async listMatchingHistory(id: string) {
    return this.prisma.reconciliationMatch.findMany({
      where: { recordId: id },
      orderBy: { matchedAt: 'desc' },
    });
  }

  async matchManually(
    id: string,
    body: {
      internalReference?: string;
      providerReference?: string;
      bankReference?: string;
      reason: string;
    },
    actorId?: string,
  ) {
    const record = await this.prisma.reconciliationRecord.findUnique({
      where: { id },
    });
    if (!record) throw new NotFoundException('Record not found');

    if (!body.reason || body.reason.trim().length < 5) {
      throw new BadRequestException('A reason is required for manual matching');
    }

    // Prevent duplicate matching
    const existing = await this.prisma.reconciliationMatch.findFirst({
      where: { recordId: id },
    });
    if (existing) {
      throw new BadRequestException(
        'Record is already matched — cannot match again',
      );
    }

    const match = await this.prisma.reconciliationMatch.create({
      data: {
        recordId: id,
        method: 'MANUAL',
        internalReference: body.internalReference ?? record.internalReference,
        providerReference: body.providerReference ?? record.providerReference,
        bankReference: body.bankReference ?? record.bankReference,
        matchedBy: actorId,
        reason: body.reason,
      },
    });

    await this.prisma.reconciliationRecord.update({
      where: { id },
      data: { status: 'MATCHED' },
    });

    await this.audit.log({
      actorId,
      action: 'RECONCILIATION_MATCH_MANUAL',
      entityType: 'ReconciliationRecord',
      entityId: id,
      after: { method: 'MANUAL', reason: body.reason, matchId: match.id },
    });

    return { match, record: await this.getRecord(id) };
  }

  async assignRecord(
    id: string,
    body: { assignTo: string; reason?: string },
    actorId?: string,
  ) {
    const record = await this.prisma.reconciliationRecord.findUnique({
      where: { id },
    });
    if (!record) throw new NotFoundException('Record not found');

    const user = await this.prisma.user.findUnique({
      where: { id: body.assignTo },
    });
    if (!user) throw new BadRequestException('Assigned user not found');

    await this.prisma.reconciliationRecord.update({
      where: { id },
      data: {
        assignedTo: body.assignTo,
        assignedBy: actorId,
        assignedAt: new Date(),
      },
    });

    await this.audit.log({
      actorId,
      action: 'RECONCILIATION_ASSIGN',
      entityType: 'ReconciliationRecord',
      entityId: id,
      after: { assignedTo: body.assignTo, reason: body.reason },
    });

    return this.getRecord(id);
  }

  async addNote(
    id: string,
    body: { note: string; attachmentUrl?: string },
    actorId?: string,
  ) {
    const record = await this.prisma.reconciliationRecord.findUnique({
      where: { id },
    });
    if (!record) throw new NotFoundException('Record not found');

    if (!body.note || body.note.trim().length < 3) {
      throw new BadRequestException('Note must be at least 3 characters');
    }

    const note = await this.prisma.reconciliationNote.create({
      data: {
        recordId: id,
        authorId: actorId,
        note: body.note,
        attachmentUrl: body.attachmentUrl,
      },
    });

    await this.audit.log({
      actorId,
      action: 'RECONCILIATION_NOTE_ADD',
      entityType: 'ReconciliationRecord',
      entityId: id,
      after: { noteId: note.id, note: body.note },
    });

    return note;
  }

  async resolveRecord(
    id: string,
    body: { category: string; explanation: string; evidence?: string },
    actorId?: string,
  ) {
    const record = await this.prisma.reconciliationRecord.findUnique({
      where: { id },
    });
    if (!record) throw new NotFoundException('Record not found');

    if (
      !body.category ||
      !body.explanation ||
      body.explanation.trim().length < 10
    ) {
      throw new BadRequestException(
        'Category and explanation (min 10 chars) are required',
      );
    }

    // Never modify original financial records — only update reconciliation status
    await this.prisma.reconciliationRecord.update({
      where: { id },
      data: {
        status: 'RESOLVED',
        resolutionCategory: body.category,
        resolutionNote: body.explanation,
        resolvedBy: actorId,
        resolvedAt: new Date(),
      },
    });

    await this.audit.log({
      actorId,
      action: 'RECONCILIATION_RESOLVE',
      entityType: 'ReconciliationRecord',
      entityId: id,
      after: {
        category: body.category,
        explanation: body.explanation,
        evidence: body.evidence,
      },
    });

    return this.getRecord(id);
  }

  async escalateRecord(
    id: string,
    body: { reason: string; escalateTo?: string },
    actorId?: string,
  ) {
    const record = await this.prisma.reconciliationRecord.findUnique({
      where: { id },
    });
    if (!record) throw new NotFoundException('Record not found');

    if (!body.reason || body.reason.trim().length < 5) {
      throw new BadRequestException('Escalation reason is required');
    }

    await this.prisma.reconciliationRecord.update({
      where: { id },
      data: {
        escalationReason: body.reason,
        escalatedBy: actorId,
        escalatedAt: new Date(),
        status: 'NEEDS_REVIEW',
      },
    });

    await this.audit.log({
      actorId,
      action: 'RECONCILIATION_ESCALATE',
      entityType: 'ReconciliationRecord',
      entityId: id,
      after: { reason: body.reason, escalateTo: body.escalateTo },
    });

    return this.getRecord(id);
  }

  async listImportHistory() {
    return this.prisma.statementImport.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async importStatement(
    body: {
      source: string;
      provider?: string;
      periodStart?: string;
      periodEnd?: string;
      fileName: string;
      recordCount: number;
    },
    actorId?: string,
  ) {
    const rec = await this.prisma.statementImport.create({
      data: {
        source: body.source,
        provider: body.provider,
        periodStart: body.periodStart ? new Date(body.periodStart) : undefined,
        periodEnd: body.periodEnd ? new Date(body.periodEnd) : undefined,
        fileName: body.fileName,
        recordCount: body.recordCount,
        status: 'COMPLETED',
        importedBy: actorId,
      },
    });

    await this.audit.log({
      actorId,
      action: 'STATEMENT_IMPORT',
      entityType: 'StatementImport',
      entityId: rec.id,
      after: {
        source: body.source,
        fileName: body.fileName,
        recordCount: body.recordCount,
      },
    });

    return rec;
  }

  async listRunHistory() {
    return this.prisma.reconciliation.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        provider: true,
        reconciliationDate: true,
        totalSystemAmount: true,
        totalProviderAmount: true,
        matchedCount: true,
        unmatchedCount: true,
        status: true,
        createdAt: true,
      },
    });
  }

  async listAuditLogs(recordId: string) {
    return this.prisma.auditLog.findMany({
      where: { entityType: 'ReconciliationRecord', entityId: recordId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async listFinanceStaff() {
    return this.prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
      },
    });
  }

  async downloadReport(recordId: string) {
    const record = await this.getRecord(recordId);
    const runs = await this.listRunHistory();
    const latestRun = runs[0];

    const lines: string[] = [];
    lines.push('Prolific Store — Reconciliation Report');
    lines.push(`Record ID: ${record.id}`);
    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push('');
    lines.push('Record Details:');
    lines.push(`  Internal Reference: ${record.internalReference ?? '—'}`);
    lines.push(`  Provider Reference: ${record.providerReference ?? '—'}`);
    lines.push(`  Bank Reference: ${record.bankReference ?? '—'}`);
    lines.push(`  Source: ${record.source ?? '—'}`);
    lines.push(
      `  Expected Amount: ₦${Number(record.expectedAmount ?? 0).toLocaleString()}`,
    );
    lines.push(
      `  Actual Amount: ${record.actualAmount == null ? '—' : `₦${Number(record.actualAmount).toLocaleString()}`}`,
    );
    lines.push(
      `  Difference: ${record.difference ? `₦${Number(record.difference).toLocaleString()}` : '₦0'}`,
    );
    lines.push(`  Exception Type: ${record.exceptionType ?? '—'}`);
    lines.push(`  Status: ${record.status}`);
    lines.push(`  Age: ${record.age ?? '—'}`);
    lines.push(`  Assigned To: ${record.assignedTo ?? 'Unassigned'}`);
    lines.push('');
    lines.push('Latest Run:');
    lines.push(`  Provider: ${latestRun?.provider ?? '—'}`);
    lines.push(
      `  Date: ${latestRun?.reconciliationDate?.toISOString() ?? '—'}`,
    );
    lines.push(`  Matched: ${latestRun?.matchedCount ?? 0}`);
    lines.push(`  Unmatched: ${latestRun?.unmatchedCount ?? 0}`);
    lines.push(`  Status: ${latestRun?.status ?? '—'}`);
    lines.push('');
    lines.push('Investigation Notes:');
    if (record.notes && record.notes.length > 0) {
      record.notes.forEach((n) => {
        lines.push(`  [${new Date(n.createdAt).toLocaleString()}] ${n.note}`);
      });
    } else {
      lines.push('  None');
    }
    lines.push('');
    lines.push('Matching History:');
    if (record.matches && record.matches.length > 0) {
      record.matches.forEach((m) => {
        lines.push(
          `  [${new Date(m.matchedAt).toLocaleString()}] ${m.method} — ${m.reason ?? '—'}`,
        );
      });
    } else {
      lines.push('  None');
    }

    return {
      fileName: `reconciliation-${record.id.slice(0, 8)}.txt`,
      content: lines.join('\n'),
    };
  }
}
