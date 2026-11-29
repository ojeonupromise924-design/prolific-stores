import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

type ReportPeriod = { startDate?: string; endDate?: string };

interface ReportArtifact {
  summary: Record<string, unknown>;
  csv: string;
  rowCount: number;
}

const REPORT_TYPES = [
  'SALES',
  'PAYOUT',
  'REFUND',
  'WALLET',
  'RECONCILIATION',
  'LEDGER',
] as const;

type ReportType = (typeof REPORT_TYPES)[number];

const SENSITIVE_TYPES: ReportType[] = ['WALLET', 'REFUND', 'PAYOUT'];

const TYPE_LABEL: Record<ReportType, string> = {
  SALES: 'Sales Report',
  PAYOUT: 'Payout Report',
  REFUND: 'Refund Report',
  WALLET: 'Wallet Report',
  RECONCILIATION: 'Reconciliation Report',
  LEDGER: 'Ledger Report',
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Period helpers ────────────────────────────────────────────

  private resolvePeriod(period: ReportPeriod) {
    const end = period.endDate ? new Date(period.endDate) : new Date();
    end.setHours(23, 59, 59, 999);
    const start = period.startDate
      ? new Date(period.startDate)
      : new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);
    return { start, end };
  }

  private previousPeriod(start: Date, end: Date) {
    const span = end.getTime() - start.getTime();
    return {
      start: new Date(start.getTime() - span),
      end: new Date(start.getTime() - 1),
    };
  }

  private csv(rows: Array<Array<string | number | null | undefined>>): string {
    return rows
      .map((r) =>
        r
          .map((cell) => {
            const v = cell == null ? '' : String(cell);
            return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
          })
          .join(','),
      )
      .join('\n');
  }

  // ── Dashboard ─────────────────────────────────────────────────

  async getDashboard(days = 30) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);
    const prev = this.previousPeriod(start, end);

    const orderWhere = (s: Date, e: Date): Prisma.OrderWhereInput => ({
      createdAt: { gte: s, lte: e },
      status: { in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
    });

    const [
      curOrders,
      prevOrders,
      curPayouts,
      prevPayouts,
      curRefunds,
      prevRefunds,
      curCustomers,
      prevCustomers,
      curCommissions,
      reconciliations,
      completedPayouts,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        where: orderWhere(start, end),
        _sum: { total: true, subtotal: true, shippingFee: true },
        _count: { id: true },
      }),
      this.prisma.order.aggregate({
        where: orderWhere(prev.start, prev.end),
        _sum: { total: true },
        _count: { id: true },
      }),
      this.prisma.sellerPayout.aggregate({
        where: { status: 'COMPLETED', processedAt: { gte: start, lte: end } },
        _sum: { amount: true },
      }),
      this.prisma.sellerPayout.aggregate({
        where: {
          status: 'COMPLETED',
          processedAt: { gte: prev.start, lte: prev.end },
        },
        _sum: { amount: true },
      }),
      this.prisma.refund.aggregate({
        where: { status: 'COMPLETED', completedAt: { gte: start, lte: end } },
        _sum: { amount: true },
      }),
      this.prisma.refund.aggregate({
        where: {
          status: 'COMPLETED',
          completedAt: { gte: prev.start, lte: prev.end },
        },
        _sum: { amount: true },
      }),
      this.prisma.order.findMany({
        where: orderWhere(start, end),
        select: { userId: true },
        distinct: ['userId'],
      }),
      this.prisma.order.findMany({
        where: orderWhere(prev.start, prev.end),
        select: { userId: true },
        distinct: ['userId'],
      }),
      this.prisma.sellerSettlement.aggregate({
        where: { createdAt: { gte: start, lte: end } },
        _sum: { commission: true, platformFee: true },
      }),
      this.prisma.reconciliation.findMany({
        orderBy: { reconciliationDate: 'desc' },
        take: 50,
      }),
      this.prisma.sellerPayout.findMany({
        where: {
          status: 'COMPLETED',
          requestedAt: { not: null, gte: start, lte: end },
          processedAt: { not: null, gte: start, lte: end },
        },
        select: { requestedAt: true, processedAt: true },
      }),
    ]);

    const pct = (cur: number, prevVal: number) =>
      prevVal === 0 ? (cur > 0 ? 100 : 0) : ((cur - prevVal) / prevVal) * 100;

    const revenue = Number(curOrders._sum.total ?? 0);
    const prevRevenue = Number(prevOrders._sum.total ?? 0);
    const payouts = Number(curPayouts._sum.amount ?? 0);
    const prevPayoutsVal = Number(prevPayouts._sum.amount ?? 0);
    const customers = curCustomers.length;
    const prevCustomersVal = prevCustomers.length;
    const orders = curOrders._count.id;
    const prevOrdersVal = prevOrders._count.id;

    // Channel split — derived from the same order rows.
    const marketplace = Number(curOrders._sum.subtotal ?? 0);
    const delivery = Number(curOrders._sum.shippingFee ?? 0);
    const commission =
      Number(curCommissions._sum.commission ?? 0) +
      Number(curCommissions._sum.platformFee ?? 0);
    const channelTotal = marketplace + delivery + commission || 1;

    // Reconciliation rate from the most recent run.
    const latestRun = reconciliations[0];
    const recDenom =
      (latestRun?.matchedCount ?? 0) + (latestRun?.unmatchedCount ?? 0);
    const reconciliationRate =
      recDenom === 0 ? 0 : ((latestRun?.matchedCount ?? 0) / recDenom) * 100;

    // Average payout time in hours.
    const payoutDurations = completedPayouts
      .filter((p) => p.requestedAt && p.processedAt)
      .map(
        (p) =>
          (p.processedAt!.getTime() - p.requestedAt!.getTime()) / 3_600_000,
      );
    const avgPayoutTime =
      payoutDurations.length === 0
        ? 0
        : payoutDurations.reduce((a, b) => a + b, 0) / payoutDurations.length;

    // Timeseries
    const timeseries = await this.buildTimeseries(days);

    return {
      period: {
        start: start.toISOString(),
        end: end.toISOString(),
        label: `Last ${days} days`,
      },
      kpis: {
        totalRevenue: revenue,
        revenueChange: pct(revenue, prevRevenue),
        totalOrders: orders,
        ordersChange: pct(orders, prevOrdersVal),
        totalPayouts: payouts,
        payoutsChange: pct(payouts, prevPayoutsVal),
        activeCustomers: customers,
        customersChange: pct(customers, prevCustomersVal),
      },
      revenueByChannel: [
        {
          channel: 'Marketplace Sales',
          amount: marketplace,
          percentage: (marketplace / channelTotal) * 100,
        },
        {
          channel: 'Seller Commissions',
          amount: commission,
          percentage: (commission / channelTotal) * 100,
        },
        {
          channel: 'Delivery Services',
          amount: delivery,
          percentage: (delivery / channelTotal) * 100,
        },
      ],
      insights: {
        revenueGrowth: pct(revenue, prevRevenue),
        reconciliationRate,
        avgPayoutTimeHours: avgPayoutTime,
        refunds: Number(curRefunds._sum.amount ?? 0),
        refundsChange: pct(
          Number(curRefunds._sum.amount ?? 0),
          Number(prevRefunds._sum.amount ?? 0),
        ),
      },
      timeseries,
      popularReports: REPORT_TYPES.map((t) => ({
        type: t,
        title: TYPE_LABEL[t],
        description: this.typeDescription(t),
      })),
    };
  }

  private typeDescription(type: ReportType): string {
    switch (type) {
      case 'SALES':
        return 'Revenue, orders and growth';
      case 'WALLET':
        return 'Store credit activity';
      case 'PAYOUT':
        return 'Seller and partner payouts';
      case 'REFUND':
        return 'Refund trends and reasons';
      case 'RECONCILIATION':
        return 'Matching and exceptions';
      case 'LEDGER':
        return 'Financial entries and balances';
    }
  }

  private async buildTimeseries(days: number) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);

    const [orders, payouts, refunds] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          createdAt: { gte: start, lte: end },
          status: { in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
        },
        select: { createdAt: true, total: true },
      }),
      this.prisma.sellerPayout.findMany({
        where: { processedAt: { gte: start, lte: end }, status: 'COMPLETED' },
        select: { processedAt: true, amount: true },
      }),
      this.prisma.refund.findMany({
        where: { completedAt: { gte: start, lte: end }, status: 'COMPLETED' },
        select: { completedAt: true, amount: true },
      }),
    ]);

    const buckets = new Map<
      string,
      { date: string; revenue: number; payouts: number; refunds: number }
    >();
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      buckets.set(key, { date: key, revenue: 0, payouts: 0, refunds: 0 });
    }
    const add = (
      when: Date | null,
      field: 'revenue' | 'payouts' | 'refunds',
      amount: unknown,
    ) => {
      if (!when) return;
      const b = buckets.get(when.toISOString().slice(0, 10));
      if (b) b[field] += Number(amount ?? 0);
    };
    orders.forEach((o) => add(o.createdAt, 'revenue', o.total));
    payouts.forEach((p) => add(p.processedAt, 'payouts', p.amount));
    refunds.forEach((r) => add(r.completedAt, 'refunds', r.amount));

    return Array.from(buckets.values());
  }

  // ── Report listing ────────────────────────────────────────────

  async listReports(filters: {
    status?: string;
    reportType?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const where: Prisma.GeneratedReportWhereInput = { deletedAt: null };

    if (filters.status && filters.status !== 'all') {
      where.status = filters.status as never;
    }
    if (filters.reportType && filters.reportType !== 'all') {
      where.reportType = filters.reportType;
    }
    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { reportType: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.generatedReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          reportType: true,
          title: true,
          status: true,
          sensitivity: true,
          format: true,
          periodStart: true,
          periodEnd: true,
          summary: true,
          rowCount: true,
          errorMessage: true,
          generatedBy: true,
          generatedAt: true,
          shareToken: true,
          version: true,
          rootId: true,
          archivedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.generatedReport.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getReport(id: string) {
    const report = await this.prisma.generatedReport.findUnique({
      where: { id },
    });
    if (!report || report.deletedAt) {
      throw new NotFoundException('Report not found');
    }
    return report;
  }

  async getHistory(id: string) {
    const report = await this.getReport(id);
    const rootId = report.rootId ?? report.id;
    return this.prisma.generatedReport.findMany({
      where: {
        OR: [{ id: rootId }, { rootId }],
      },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        version: true,
        status: true,
        rowCount: true,
        errorMessage: true,
        generatedBy: true,
        generatedAt: true,
        createdAt: true,
      },
    });
  }

  // ── Generation ────────────────────────────────────────────────

  async generateReport(
    body: { reportType: string; periodStart?: string; periodEnd?: string },
    actorId?: string,
  ) {
    const type = body.reportType as ReportType;
    if (!REPORT_TYPES.includes(type)) {
      throw new BadRequestException(
        `Unsupported report type: ${body.reportType}`,
      );
    }

    const { start, end } = this.resolvePeriod({
      startDate: body.periodStart,
      endDate: body.periodEnd,
    });

    const created = await this.prisma.generatedReport.create({
      data: {
        reportType: type,
        title: `${TYPE_LABEL[type]} — ${this.periodLabel(start, end)}`,
        status: 'PROCESSING',
        sensitivity: SENSITIVE_TYPES.includes(type) ? 'SENSITIVE' : 'STANDARD',
        periodStart: start,
        periodEnd: end,
        generatedBy: actorId,
        version: 1,
        filters: {
          periodStart: body.periodStart ?? null,
          periodEnd: body.periodEnd ?? null,
        },
      },
    });

    await this.prisma.generatedReport.update({
      where: { id: created.id },
      data: { rootId: created.id },
    });

    try {
      const artifact = await this.buildArtifact(type, start, end);
      const done = await this.prisma.generatedReport.update({
        where: { id: created.id },
        data: {
          status: 'READY',
          summary: artifact.summary as Prisma.InputJsonValue,
          content: artifact.csv,
          rowCount: artifact.rowCount,
          generatedAt: new Date(),
        },
      });
      await this.audit.log({
        actorId,
        action: 'REPORT_GENERATE',
        entityType: 'GeneratedReport',
        entityId: done.id,
        after: { type, rowCount: artifact.rowCount },
      });
      return done;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const failed = await this.prisma.generatedReport.update({
        where: { id: created.id },
        data: { status: 'FAILED', errorMessage: message },
      });
      await this.audit.log({
        actorId,
        action: 'REPORT_GENERATE_FAILED',
        entityType: 'GeneratedReport',
        entityId: created.id,
        after: { type, error: message },
      });
      return failed;
    }
  }

  async regenerateReport(id: string, actorId?: string) {
    const original = await this.getReport(id);
    const { start, end } = this.resolvePeriod({
      startDate: original.periodStart?.toISOString(),
      endDate: original.periodEnd?.toISOString(),
    });

    const version = original.version + 1;
    const created = await this.prisma.generatedReport.create({
      data: {
        reportType: original.reportType,
        title: original.title,
        status: 'PROCESSING',
        sensitivity: original.sensitivity,
        format: original.format,
        periodStart: start,
        periodEnd: end,
        generatedBy: actorId,
        version,
        rootId: original.rootId ?? original.id,
        filters: original.filters ?? undefined,
      },
    });

    try {
      const artifact = await this.buildArtifact(
        original.reportType as ReportType,
        start,
        end,
      );
      const done = await this.prisma.generatedReport.update({
        where: { id: created.id },
        data: {
          status: 'READY',
          summary: artifact.summary as Prisma.InputJsonValue,
          content: artifact.csv,
          rowCount: artifact.rowCount,
          generatedAt: new Date(),
        },
      });
      await this.audit.log({
        actorId,
        action: 'REPORT_REGENERATE',
        entityType: 'GeneratedReport',
        entityId: done.id,
        after: { rootId: created.rootId, version },
      });
      return done;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.generatedReport.update({
        where: { id: created.id },
        data: { status: 'FAILED', errorMessage: message },
      });
      await this.audit.log({
        actorId,
        action: 'REPORT_REGENERATE_FAILED',
        entityType: 'GeneratedReport',
        entityId: created.id,
        after: { version, error: message },
      });
      throw new BadRequestException(`Regeneration failed: ${message}`);
    }
  }

  async cancelReport(id: string, actorId?: string) {
    const report = await this.getReport(id);
    if (report.status !== 'PROCESSING') {
      throw new BadRequestException(
        'Only a processing report can be cancelled',
      );
    }
    const cancelled = await this.prisma.generatedReport.update({
      where: { id },
      data: { status: 'FAILED', errorMessage: 'Cancelled by administrator' },
    });
    await this.audit.log({
      actorId,
      action: 'REPORT_CANCEL',
      entityType: 'GeneratedReport',
      entityId: id,
    });
    return cancelled;
  }

  // ── Lifecycle ─────────────────────────────────────────────────

  async archiveReport(id: string, actorId?: string) {
    await this.getReport(id);
    const archived = await this.prisma.generatedReport.update({
      where: { id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    await this.audit.log({
      actorId,
      action: 'REPORT_ARCHIVE',
      entityType: 'GeneratedReport',
      entityId: id,
    });
    return archived;
  }

  async restoreReport(id: string, actorId?: string) {
    const report = await this.getReport(id);
    if (report.status !== 'ARCHIVED') {
      throw new BadRequestException('Only an archived report can be restored');
    }
    const restored = await this.prisma.generatedReport.update({
      where: { id },
      data: { status: 'READY', archivedAt: null },
    });
    await this.audit.log({
      actorId,
      action: 'REPORT_RESTORE',
      entityType: 'GeneratedReport',
      entityId: id,
    });
    return restored;
  }

  /**
   * Soft-delete. The underlying financial records are never touched — only
   * this report artefact is hidden from the active history.
   */
  async deleteReport(id: string, actorId?: string) {
    const report = await this.getReport(id);
    if (report.status === 'PROCESSING') {
      throw new BadRequestException(
        'Cannot delete a report that is still processing',
      );
    }
    await this.prisma.generatedReport.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'ARCHIVED' },
    });
    await this.audit.log({
      actorId,
      action: 'REPORT_DELETE',
      entityType: 'GeneratedReport',
      entityId: id,
      before: { title: report.title, status: report.status },
    });
    return { id, deleted: true };
  }

  async shareReport(id: string, actorId?: string, actorRole?: string) {
    const report = await this.getReport(id);
    if (report.status !== 'READY') {
      throw new BadRequestException('Only a ready report can be shared');
    }
    if (report.sensitivity === 'SENSITIVE' && actorRole !== 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Sensitive reports can only be shared by a super administrator',
      );
    }
    const token = report.shareToken ?? randomBytes(24).toString('hex');
    const shared = await this.prisma.generatedReport.update({
      where: { id },
      data: { shareToken: token },
    });
    await this.audit.log({
      actorId,
      action: 'REPORT_SHARE',
      entityType: 'GeneratedReport',
      entityId: id,
      after: { tokenIssued: true },
    });
    return {
      id: shared.id,
      shareToken: token,
      shareUrl: `/reports/shared/${token}`,
    };
  }

  async revokeShare(id: string, actorId?: string) {
    await this.getReport(id);
    await this.prisma.generatedReport.update({
      where: { id },
      data: { shareToken: null },
    });
    await this.audit.log({
      actorId,
      action: 'REPORT_SHARE_REVOKE',
      entityType: 'GeneratedReport',
      entityId: id,
    });
    return { id, revoked: true };
  }

  async downloadReport(id: string, actorId?: string) {
    const report = await this.getReport(id);
    if (report.status === 'PROCESSING') {
      throw new BadRequestException('Report is still being generated');
    }
    if (report.status === 'FAILED') {
      throw new BadRequestException(
        'Report generation failed — regenerate it first',
      );
    }
    await this.audit.log({
      actorId,
      action: 'REPORT_DOWNLOAD',
      entityType: 'GeneratedReport',
      entityId: id,
    });
    return {
      fileName: `${report.reportType.toLowerCase()}-v${report.version}-${id.slice(0, 8)}.csv`,
      mime: 'text/csv',
      content: report.content ?? '',
    };
  }

  async exportAll(actorId?: string) {
    const reports = await this.prisma.generatedReport.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    const rows: Array<Array<string | number>> = [
      ['Report', 'Type', 'Status', 'Version', 'Rows', 'Generated On'],
      ...reports.map((r) => [
        r.title,
        r.reportType,
        r.status,
        r.version,
        r.rowCount,
        r.generatedAt?.toISOString() ?? '',
      ]),
    ];
    await this.audit.log({
      actorId,
      action: 'REPORT_EXPORT_ALL',
      entityType: 'GeneratedReport',
      entityId: 'all',
      after: { count: reports.length },
    });
    return {
      fileName: `finance-reports-index-${Date.now()}.csv`,
      mime: 'text/csv',
      content: this.csv(rows),
    };
  }

  // ── Artifact builders (real ledger data) ──────────────────────

  private periodLabel(start: Date, end: Date) {
    const opt: Intl.DateTimeFormatOptions = {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    };
    return `${start.toLocaleDateString('en-NG', opt)} – ${end.toLocaleDateString('en-NG', opt)}`;
  }

  private async buildArtifact(
    type: ReportType,
    start: Date,
    end: Date,
  ): Promise<ReportArtifact> {
    switch (type) {
      case 'SALES':
        return this.buildSales(start, end);
      case 'PAYOUT':
        return this.buildPayouts(start, end);
      case 'REFUND':
        return this.buildRefunds(start, end);
      case 'WALLET':
        return this.buildWallet(start, end);
      case 'RECONCILIATION':
        return this.buildReconciliation(start, end);
      case 'LEDGER':
        return this.buildLedger(start, end);
    }
  }

  private async buildSales(start: Date, end: Date): Promise<ReportArtifact> {
    const orders = await this.prisma.order.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        status: { in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        total: true,
        subtotal: true,
        shippingFee: true,
        status: true,
        createdAt: true,
        user: { select: { firstName: true, lastName: true } },
      },
    });

    const gross = orders.reduce((a, o) => a + Number(o.total), 0);
    const byStatus: Record<string, number> = {};
    orders.forEach((o) => {
      byStatus[o.status] = (byStatus[o.status] ?? 0) + Number(o.total);
    });

    const rows: Array<Array<string | number>> = [
      [
        'Order ID',
        'Customer',
        'Status',
        'Subtotal',
        'Shipping',
        'Total',
        'Date',
      ],
      ...orders.map((o) => [
        o.id,
        `${o.user?.firstName ?? ''} ${o.user?.lastName ?? ''}`.trim(),
        o.status,
        Number(o.subtotal),
        Number(o.shippingFee),
        Number(o.total),
        o.createdAt.toISOString(),
      ]),
    ];

    return {
      summary: {
        totalOrders: orders.length,
        grossRevenue: gross,
        averageOrderValue: orders.length ? gross / orders.length : 0,
        byStatus,
      },
      csv: this.csv(rows),
      rowCount: orders.length,
    };
  }

  private async buildPayouts(start: Date, end: Date): Promise<ReportArtifact> {
    const payouts = await this.prisma.sellerPayout.findMany({
      where: { createdAt: { gte: start, lte: end } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        reference: true,
        amount: true,
        status: true,
        processedAt: true,
        createdAt: true,
        seller: { select: { businessName: true, bankName: true } },
      },
    });
    const total = payouts.reduce((a, p) => a + Number(p.amount), 0);
    const completed = payouts
      .filter((p) => p.status === 'COMPLETED')
      .reduce((a, p) => a + Number(p.amount), 0);

    const rows: Array<Array<string | number>> = [
      ['Reference', 'Seller', 'Bank', 'Amount', 'Status', 'Processed On'],
      ...payouts.map((p) => [
        p.reference,
        p.seller?.businessName ?? '',
        p.seller?.bankName ?? '',
        Number(p.amount),
        p.status,
        p.processedAt?.toISOString() ?? '',
      ]),
    ];

    return {
      summary: {
        totalPayouts: payouts.length,
        totalAmount: total,
        completedAmount: completed,
      },
      csv: this.csv(rows),
      rowCount: payouts.length,
    };
  }

  private async buildRefunds(start: Date, end: Date): Promise<ReportArtifact> {
    const refunds = await this.prisma.refund.findMany({
      where: { requestedAt: { gte: start, lte: end } },
      orderBy: { requestedAt: 'desc' },
      select: {
        reference: true,
        amount: true,
        status: true,
        reason: true,
        requestedAt: true,
        completedAt: true,
        order: { select: { id: true } },
      },
    });
    const total = refunds.reduce((a, r) => a + Number(r.amount), 0);
    const completed = refunds
      .filter((r) => r.status === 'COMPLETED')
      .reduce((a, r) => a + Number(r.amount), 0);

    const rows: Array<Array<string | number>> = [
      [
        'Reference',
        'Order',
        'Amount',
        'Status',
        'Reason',
        'Requested',
        'Completed',
      ],
      ...refunds.map((r) => [
        r.reference,
        r.order?.id ?? '',
        Number(r.amount),
        r.status,
        r.reason,
        r.requestedAt.toISOString(),
        r.completedAt?.toISOString() ?? '',
      ]),
    ];

    return {
      summary: {
        totalRefunds: refunds.length,
        totalAmount: total,
        completedAmount: completed,
      },
      csv: this.csv(rows),
      rowCount: refunds.length,
    };
  }

  private async buildWallet(start: Date, end: Date): Promise<ReportArtifact> {
    const txs = await this.prisma.walletTransaction.findMany({
      where: { createdAt: { gte: start, lte: end } },
      orderBy: { createdAt: 'desc' },
      select: {
        reference: true,
        type: true,
        amount: true,
        balanceAfter: true,
        createdAt: true,
        wallet: { select: { user: { select: { email: true } } } },
      },
    });
    const credits = txs
      .filter((t) =>
        ['CREDIT', 'TOPUP', 'REFUND_CREDIT', 'PROMOTIONAL_CREDIT'].includes(
          t.type,
        ),
      )
      .reduce((a, t) => a + Number(t.amount), 0);
    const debits = txs
      .filter((t) => ['DEBIT', 'PAYMENT'].includes(t.type))
      .reduce((a, t) => a + Number(t.amount), 0);

    const rows: Array<Array<string | number>> = [
      ['Reference', 'Customer', 'Type', 'Amount', 'Balance After', 'Date'],
      ...txs.map((t) => [
        t.reference,
        t.wallet?.user?.email ?? '',
        t.type,
        Number(t.amount),
        Number(t.balanceAfter),
        t.createdAt.toISOString(),
      ]),
    ];

    return {
      summary: {
        totalTransactions: txs.length,
        creditsIssued: credits,
        debitsRedeemed: debits,
      },
      csv: this.csv(rows),
      rowCount: txs.length,
    };
  }

  private async buildReconciliation(
    start: Date,
    end: Date,
  ): Promise<ReportArtifact> {
    const records = await this.prisma.reconciliationRecord.findMany({
      where: { createdAt: { gte: start, lte: end } },
      orderBy: { createdAt: 'desc' },
      select: {
        internalReference: true,
        providerReference: true,
        bankReference: true,
        expectedAmount: true,
        actualAmount: true,
        difference: true,
        exceptionType: true,
        status: true,
        createdAt: true,
      },
    });
    const matched = records.filter((r) => r.status === 'MATCHED').length;
    const unmatched = records.filter((r) => r.status === 'UNMATCHED').length;
    const exceptions: Record<string, number> = {};
    records.forEach((r) => {
      const k = r.exceptionType ?? 'None';
      exceptions[k] = (exceptions[k] ?? 0) + 1;
    });

    const rows: Array<Array<string | number>> = [
      [
        'Internal Ref',
        'Provider Ref',
        'Bank Ref',
        'Expected',
        'Actual',
        'Difference',
        'Exception',
        'Status',
        'Date',
      ],
      ...records.map((r) => [
        r.internalReference ?? '',
        r.providerReference ?? '',
        r.bankReference ?? '',
        Number(r.expectedAmount ?? 0),
        Number(r.actualAmount ?? 0),
        Number(r.difference ?? 0),
        r.exceptionType ?? '',
        r.status,
        r.createdAt.toISOString(),
      ]),
    ];

    return {
      summary: {
        totalRecords: records.length,
        matched,
        unmatched,
        exceptions,
      },
      csv: this.csv(rows),
      rowCount: records.length,
    };
  }

  private async buildLedger(start: Date, end: Date): Promise<ReportArtifact> {
    const entries = await this.prisma.ledgerEntry.findMany({
      where: { createdAt: { gte: start, lte: end } },
      orderBy: { createdAt: 'desc' },
      select: {
        debit: true,
        credit: true,
        memo: true,
        createdAt: true,
        financialAccount: { select: { code: true, name: true } },
        financialTransaction: { select: { reference: true, type: true } },
      },
    });
    const debits = entries.reduce((a, e) => a + Number(e.debit), 0);
    const credits = entries.reduce((a, e) => a + Number(e.credit), 0);

    const rows: Array<Array<string | number>> = [
      [
        'Transaction',
        'Type',
        'Account Code',
        'Account Name',
        'Debit',
        'Credit',
        'Memo',
        'Date',
      ],
      ...entries.map((e) => [
        e.financialTransaction?.reference ?? '',
        e.financialTransaction?.type ?? '',
        e.financialAccount?.code ?? '',
        e.financialAccount?.name ?? '',
        Number(e.debit),
        Number(e.credit),
        e.memo ?? '',
        e.createdAt.toISOString(),
      ]),
    ];

    return {
      summary: {
        totalEntries: entries.length,
        totalDebits: debits,
        totalCredits: credits,
        balanced: Math.abs(debits - credits) < 0.01,
      },
      csv: this.csv(rows),
      rowCount: entries.length,
    };
  }

  /** Nightly cleanup of week-old failed generations — keeps the table honest. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async pruneFailedReports() {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    await this.prisma.generatedReport.deleteMany({
      where: { status: 'FAILED', createdAt: { lt: cutoff } },
    });
  }
}
