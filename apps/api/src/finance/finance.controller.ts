import {
  Controller,
  BadRequestException,
  NotFoundException,
  Get,
  Post,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { FinanceService } from './finance.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../prisma/prisma.service';
import { SettlementService } from './settlements/settlement.service';

interface AuthenticatedRequest extends ExpressRequest {
  user: { id: string; email: string; role: string };
}

@Controller('admin/finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class FinanceController {
  constructor(
    private finance: FinanceService,
    private prisma: PrismaService,
    private settlementService: SettlementService,
  ) {}

  @Get('trial-balance')
  trialBalance() {
    return this.finance.getTrialBalance();
  }

  @Get('accounts/:code/balance')
  accountBalance(@Param('code') code: string) {
    return this.finance.getAccountBalance(code);
  }

  /**
   * The money dashboard. Every figure here is derived from the ledger, not
   * from order counts — GMV, revenue, cash and seller payable are four
   * different numbers and confusing them is how marketplaces lose money.
   */
  @Get('dashboard')
  async dashboard() {
    const [
      grossMerchandiseValue,
      sellerPayable,
      customerLiability,
      cashPosition,
      pendingSettlements,
      eligibleSettlements,
      processingPayouts,
      openRefunds,
      refundsValue,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        where: {
          status: { in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
        },
        _sum: { total: true },
      }),
      this.balanceOf('2000'),
      this.balanceOf('2200'),
      this.balanceOf('1100'),
      this.prisma.sellerSettlement.count({ where: { status: 'PENDING' } }),
      this.prisma.sellerSettlement.count({ where: { status: 'ELIGIBLE' } }),
      this.prisma.sellerPayout.count({ where: { status: 'APPROVED' } }),
      this.prisma.refund.count({
        where: { status: { in: ['REQUESTED', 'REVIEWING', 'APPROVED'] } },
      }),
      this.prisma.refund.aggregate({
        where: { status: 'COMPLETED' },
        _sum: { amount: true },
      }),
    ]);

    const commissionRevenue = await this.balanceOf('4000');
    const shippingRevenue = await this.balanceOf('4500');
    const productSalesRevenue = await this.balanceOf('4400');
    const processingExpense = await this.balanceOf('5000');

    return {
      grossMerchandiseValue: Number(grossMerchandiseValue._sum.total ?? 0),
      revenue: {
        commission: Number(commissionRevenue),
        shipping: Number(shippingRevenue),
        productSales: Number(productSalesRevenue),
        total: Number(
          commissionRevenue.plus(shippingRevenue).plus(productSalesRevenue),
        ),
      },
      expenses: {
        paymentProcessing: Number(processingExpense),
      },
      sellerPayable: Number(sellerPayable),
      customerLiability: Number(customerLiability),
      cashPosition: Number(cashPosition),
      settlementPipeline: {
        pending: pendingSettlements,
        eligible: eligibleSettlements,
        approvedAwaitingPayout: processingPayouts,
      },
      refunds: {
        open: openRefunds,
        completedValue: Number(refundsValue._sum.amount ?? 0),
      },
    };
  }

  /** Daily revenue / payouts / refunds for the last N days — powers the trend chart. */
  @Get('timeseries')
  async timeseries(@Query('days') days = '7') {
    const dayCount = Math.max(Number(days) || 7, 1);
    const since = new Date();
    since.setDate(since.getDate() - dayCount + 1);
    since.setHours(0, 0, 0, 0);

    const [orders, payouts, refunds] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          createdAt: { gte: since },
          status: { in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
        },
        select: { createdAt: true, total: true },
      }),
      this.prisma.sellerPayout.findMany({
        where: { processedAt: { gte: since }, status: 'COMPLETED' },
        select: { processedAt: true, amount: true },
      }),
      this.prisma.refund.findMany({
        where: { completedAt: { gte: since }, status: 'COMPLETED' },
        select: { completedAt: true, amount: true },
      }),
    ]);

    const buckets = new Map<
      string,
      { revenue: number; payouts: number; refunds: number }
    >();
    for (let i = 0; i < dayCount; i++) {
      const d = new Date(since);
      d.setDate(since.getDate() + i);
      buckets.set(d.toISOString().slice(0, 10), {
        revenue: 0,
        payouts: 0,
        refunds: 0,
      });
    }

    const bucket = (
      date: Date | null,
      field: 'revenue' | 'payouts' | 'refunds',
      amount: number,
    ) => {
      if (!date) return;
      const b = buckets.get(date.toISOString().slice(0, 10));
      if (b) b[field] += Number(amount);
    };

    for (const o of orders) bucket(o.createdAt, 'revenue', Number(o.total));
    for (const p of payouts) bucket(p.processedAt, 'payouts', Number(p.amount));
    for (const r of refunds) bucket(r.completedAt, 'refunds', Number(r.amount));

    const data = Array.from(buckets.entries()).map(([date, v]) => ({
      date,
      revenue: v.revenue,
      payouts: v.payouts,
      refunds: v.refunds,
    }));

    return { data };
  }

  /** Paginated ledger transactions — the full audit trail of money. */
  @Get('transactions')
  async listTransactions(
    @Query('type') type?: string,
    @Query('orderId') orderId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    const pageNumber = Math.max(Number(page) || 1, 1);
    const limitNumber = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const where = {
      ...(type ? { type: type as never } : {}),
      ...(orderId ? { orderId } : {}),
      ...(startDate || endDate
        ? {
            createdAt: {
              ...(startDate ? { gte: new Date(startDate) } : {}),
              ...(endDate ? { lte: new Date(endDate) } : {}),
            },
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.financialTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (pageNumber - 1) * limitNumber,
        take: limitNumber,
        include: {
          ledgerEntries: {
            include: {
              financialAccount: {
                select: { code: true, name: true, type: true },
              },
            },
          },
          order: {
            select: {
              id: true,
              total: true,
              status: true,
              user: { select: { firstName: true, lastName: true } },
              items: {
                select: {
                  sellerId: true,
                  productName: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.financialTransaction.count({ where }),
    ]);

    // Attach seller business names to order items (OrderItem has sellerId only,
    // no seller relation available in a Prisma include).
    const sellerIds = new Set<string>();
    for (const tx of data) {
      for (const item of tx.order?.items ?? []) {
        if (item.sellerId) sellerIds.add(item.sellerId);
      }
    }
    const sellers = await this.prisma.seller.findMany({
      where: { id: { in: Array.from(sellerIds) } },
      select: { id: true, businessName: true },
    });
    const sellerById = new Map(sellers.map((s) => [s.id, s.businessName]));

    interface OrderItemWithSeller {
      sellerId: string | null;
      productName: string;
      seller?: { businessName: string };
    }

    for (const tx of data) {
      for (const item of tx.order?.items ?? []) {
        const name = sellerById.get(item.sellerId ?? '');
        if (name) (item as OrderItemWithSeller).seller = { businessName: name };
      }
    }

    return {
      data,
      meta: {
        total,
        page: pageNumber,
        limit: limitNumber,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  @Get('transactions/:id')
  async getTransaction(@Param('id') id: string) {
    const transaction = await this.prisma.financialTransaction.findUnique({
      where: { id },
      include: {
        ledgerEntries: {
          include: {
            financialAccount: {
              select: { code: true, name: true, type: true },
            },
          },
        },
        order: { select: { id: true, total: true, status: true } },
      },
    });

    if (!transaction) {
      throw new NotFoundException('Transaction not found');
    }

    return transaction;
  }

  /** A seller's money position: what they are owed, what is payable now. */
  @Get('sellers/:sellerId/balance')
  async sellerBalance(@Param('sellerId') sellerId: string) {
    const [seller, balance, settlements, payouts, pending] = await Promise.all([
      this.prisma.seller.findUnique({
        where: { id: sellerId },
        select: {
          id: true,
          businessName: true,
          businessEmail: true,
          commissionRate: true,
          settlementCycle: true,
          isActive: true,
        },
      }),
      this.prisma.sellerBalance.findUnique({ where: { sellerId } }),
      this.prisma.sellerSettlement.count({
        where: { sellerId, status: 'ELIGIBLE' },
      }),
      this.prisma.sellerPayout.count({
        where: { sellerId, status: 'APPROVED' },
      }),
      this.prisma.sellerSettlement.count({
        where: { sellerId, status: 'PENDING' },
      }),
    ]);

    if (!seller) {
      throw new NotFoundException('Seller not found');
    }

    return {
      seller,
      balance: balance
        ? {
            pending: Number(balance.pendingAmount),
            available: Number(balance.availableAmount),
            paid: Number(balance.paidAmount),
          }
        : { pending: 0, available: 0, paid: 0 },
      settlements: { pending, eligible: settlements },
      payoutsApproved: payouts,
    };
  }

  @Get('sellers/:sellerId/settlements')
  async sellerSettlements(
    @Param('sellerId') sellerId: string,
    @Query('status') status?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    const pageNumber = Math.max(Number(page) || 1, 1);
    const limitNumber = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const where = {
      sellerId,
      ...(status ? { status: status as never } : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.sellerSettlement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (pageNumber - 1) * limitNumber,
        take: limitNumber,
        include: {
          order: { select: { id: true, total: true, status: true } },
        },
      }),
      this.prisma.sellerSettlement.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page: pageNumber,
        limit: limitNumber,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  @Get('sellers/:sellerId/payouts')
  async sellerPayouts(@Param('sellerId') sellerId: string) {
    return this.prisma.sellerPayout.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'desc' },
      include: {
        batch: { select: { id: true, reference: true, status: true } },
        settlements: {
          include: {
            settlement: {
              select: { id: true, orderId: true, netAmount: true },
            },
          },
        },
      },
    });
  }

  /** Paginated list of every settlement across all sellers. */
  @Get('settlements')
  async listSettlements(
    @Query('status') status?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    const pageNumber = Math.max(Number(page) || 1, 1);
    const limitNumber = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const where = {
      ...(status ? { status: status as never } : {}),
    };

    const [data, total, grossAgg, paidAgg, pendingAgg, sellerCount] =
      await this.prisma.$transaction([
        this.prisma.sellerSettlement.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (pageNumber - 1) * limitNumber,
          take: limitNumber,
          include: {
            seller: { select: { id: true, businessName: true } },
            order: { select: { id: true, total: true, status: true } },
          },
        }),
        this.prisma.sellerSettlement.count({ where }),
        this.prisma.sellerSettlement.aggregate({
          where,
          _sum: { grossAmount: true },
        }),
        this.prisma.sellerSettlement.aggregate({
          where: { ...where, status: 'COMPLETED' },
          _sum: { netAmount: true },
        }),
        this.prisma.sellerSettlement.aggregate({
          where: { ...where, status: { in: ['PENDING', 'ELIGIBLE'] } },
          _sum: { netAmount: true },
        }),
        this.prisma.sellerSettlement.findMany({
          where,
          select: { sellerId: true },
        }),
      ]);

    const uniqueSellers = new Set(sellerCount.map((s) => s.sellerId)).size;

    return {
      data,
      summary: {
        totalGross: Number(grossAgg._sum.grossAmount ?? 0),
        totalPaid: Number(paidAgg._sum.netAmount ?? 0),
        totalPending: Number(pendingAgg._sum.netAmount ?? 0),
        activeSellers: uniqueSellers,
      },
      meta: {
        total,
        page: pageNumber,
        limit: limitNumber,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  /** Approve a PENDING settlement → ELIGIBLE. Does NOT pay the seller. */
  @Post('settlements/:id/approve')
  async approveSettlement(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.settlementService.approveSettlement(id, req.user.id);
  }

  /** Place a settlement on hold. Reason is required and audited. */
  @Post('settlements/:id/hold')
  async placeOnHold(
    @Param('id') id: string,
    @Body() body: { reason: string },
    @Request() req: AuthenticatedRequest,
  ) {
    if (!body.reason) {
      throw new BadRequestException('A reason is required');
    }
    return this.settlementService.placeOnHold(id, body.reason, req.user.id);
  }

  /** Release a settlement from hold → ELIGIBLE. */
  @Post('settlements/:id/release')
  async releaseFromHold(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.settlementService.releaseFromHold(id, req.user.id);
  }

  /** Return a FAILED settlement to ELIGIBLE for retry. Reason required. */
  @Post('settlements/:id/return-to-eligible')
  async returnToEligible(
    @Param('id') id: string,
    @Body() body: { reason: string },
    @Request() req: AuthenticatedRequest,
  ) {
    if (!body.reason) {
      throw new BadRequestException('A reason is required');
    }
    return this.settlementService.returnToEligible(
      id,
      body.reason,
      req.user.id,
    );
  }

  @Post('transactions/manual')
  @Roles('SUPER_ADMIN')
  manualTransaction(
    @Body()
    body: {
      reference: string;
      type: 'TRANSFER' | 'ADJUSTMENT';
      description?: string;
      lines: Array<{
        accountCode: string;
        debit?: string;
        credit?: string;
        memo?: string;
      }>;
    },
    @Request() req: AuthenticatedRequest,
  ) {
    if (body.type !== 'TRANSFER' && body.type !== 'ADJUSTMENT') {
      throw new BadRequestException('type must be TRANSFER or ADJUSTMENT');
    }

    return this.finance.postTransaction({
      ...body,
      createdByUserId: req.user.id,
      lines: body.lines.map((l) => ({
        accountCode: l.accountCode,
        debit: l.debit ? new Decimal(l.debit) : undefined,
        credit: l.credit ? new Decimal(l.credit) : undefined,
        memo: l.memo,
      })),
    });
  }

  /** Paginated list of individual seller payouts across all sellers. */
  @Get('payouts/list')
  async listSellerPayouts(
    @Query('status') status?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    const pageNumber = Math.max(Number(page) || 1, 1);
    const limitNumber = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const where = {
      ...(status ? { status: status as never } : {}),
    };

    const [data, total, totalAgg, completedAgg, pendingAgg, sellerCount] =
      await this.prisma.$transaction([
        this.prisma.sellerPayout.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (pageNumber - 1) * limitNumber,
          take: limitNumber,
          include: {
            seller: {
              select: {
                id: true,
                businessName: true,
                bankName: true,
                accountName: true,
              },
            },
            batch: { select: { id: true, reference: true, status: true } },
            settlements: {
              include: {
                settlement: {
                  select: {
                    id: true,
                    orderId: true,
                    netAmount: true,
                    status: true,
                  },
                },
              },
            },
            attempts: { orderBy: { createdAt: 'desc' }, take: 1 },
          },
        }),
        this.prisma.sellerPayout.count({ where }),
        this.prisma.sellerPayout.aggregate({ where, _sum: { amount: true } }),
        this.prisma.sellerPayout.aggregate({
          where: { ...where, status: 'COMPLETED' },
          _sum: { amount: true },
        }),
        this.prisma.sellerPayout.aggregate({
          where: { ...where, status: { in: ['PENDING', 'APPROVED'] } },
          _sum: { amount: true },
        }),
        this.prisma.sellerPayout.findMany({
          where,
          select: { sellerId: true },
        }),
      ]);

    const uniqueSellers = new Set(sellerCount.map((s) => s.sellerId)).size;

    return {
      data,
      summary: {
        totalAmount: Number(totalAgg._sum.amount ?? 0),
        completedAmount: Number(completedAgg._sum.amount ?? 0),
        pendingAmount: Number(pendingAgg._sum.amount ?? 0),
        sellersPaid: uniqueSellers,
      },
      meta: {
        total,
        page: pageNumber,
        limit: limitNumber,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  /** Signed balance of one ledger account. */
  private async balanceOf(code: string): Promise<Decimal> {
    return this.finance.getAccountBalance(code);
  }
}
