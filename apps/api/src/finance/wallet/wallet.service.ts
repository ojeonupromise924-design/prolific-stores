import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AccountCode } from '../constants/account-codes';
import { FinanceService } from '../finance.service';

@Injectable()
export class WalletService {
  constructor(
    private prisma: PrismaService,
    private finance: FinanceService,
  ) {}

  async getOrCreateWallet(userId: string) {
    let wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) {
      wallet = await this.prisma.wallet.create({
        data: {
          userId,
          balance: new Decimal(0),
          currency: 'NGN',
          isActive: true,
        },
      });
    }
    return wallet;
  }

  async getBalance(userId: string) {
    const wallet = await this.getOrCreateWallet(userId);
    return { balance: wallet.balance, currency: wallet.currency };
  }

  /** Rejects a reference that already moved money, so a retry can never post twice. */
  private async assertReferenceUnused(
    tx: Prisma.TransactionClient,
    reference: string,
    type: 'TOPUP' | 'PAYMENT' | 'REFUND',
  ) {
    const existing = await tx.walletTransaction.findFirst({
      where: { reference, type },
      select: { id: true },
    });
    if (existing) {
      throw new BadRequestException('This reference has already been used');
    }
  }

  async topup(params: {
    userId: string;
    amount: Decimal;
    reference: string;
    description?: string;
    metadata?: Prisma.JsonValue;
  }) {
    const { userId, amount, reference, description, metadata } = params;
    if (amount.lte(0))
      throw new BadRequestException('Topup amount must be positive');

    return this.prisma.$transaction(
      async (tx) => {
        await this.assertReferenceUnused(tx, reference, 'TOPUP');

        const wallet = await tx.wallet.upsert({
          where: { userId },
          create: { userId, balance: amount, currency: 'NGN', isActive: true },
          update: { balance: { increment: amount } },
        });

        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: 'TOPUP',
            amount,
            balanceAfter: wallet.balance,
            reference,
            description: description ?? 'Wallet top-up',
            metadata: metadata ?? undefined,
          },
        });

        await this.finance.postTransaction(
          {
            reference: `WALLET_TOPUP_${reference}`,
            type: 'TRANSFER',
            description: `Wallet top-up for user ${userId}`,
            idempotencyKey: `wallet_topup_${reference}`,
            lines: [
              {
                accountCode: AccountCode.CUSTOMER_WALLET_ASSET,
                debit: amount,
                memo: `Top-up ${reference}`,
              },
              {
                accountCode: AccountCode.CUSTOMER_WALLET_LIABILITY,
                credit: amount,
                memo: `Liability ${reference}`,
              },
            ],
          },
          tx,
        );

        return { wallet, balance: wallet.balance };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async payFromWallet(params: {
    userId: string;
    amount: Decimal;
    reference: string;
    description?: string;
    metadata?: Prisma.JsonValue;
  }) {
    const { userId, amount, reference, description, metadata } = params;
    if (amount.lte(0))
      throw new BadRequestException('Payment amount must be positive');

    return this.prisma.$transaction(
      async (tx) => {
        await this.assertReferenceUnused(tx, reference, 'PAYMENT');

        const wallet = await tx.wallet.findUnique({ where: { userId } });
        if (!wallet) throw new NotFoundException('Wallet not found');
        if (!wallet.isActive)
          throw new BadRequestException('Wallet is inactive');
        if (wallet.balance.lt(amount))
          throw new BadRequestException('Insufficient wallet balance');

        const updated = await tx.wallet.update({
          where: { userId },
          data: { balance: { decrement: amount } },
        });

        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: 'PAYMENT',
            amount,
            balanceAfter: updated.balance,
            reference,
            description: description ?? 'Wallet payment',
            metadata: metadata ?? undefined,
          },
        });

        await this.finance.postTransaction(
          {
            reference: `WALLET_PAY_${reference}`,
            type: 'TRANSFER',
            description: `Wallet payment by user ${userId}`,
            idempotencyKey: `wallet_pay_${reference}`,
            lines: [
              {
                accountCode: AccountCode.CUSTOMER_WALLET_LIABILITY,
                debit: amount,
                memo: `Payment ${reference}`,
              },
              {
                accountCode: AccountCode.CUSTOMER_WALLET_ASSET,
                credit: amount,
                memo: `Asset reduction ${reference}`,
              },
            ],
          },
          tx,
        );

        return { wallet: updated, balance: updated.balance };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async refundToWallet(params: {
    userId: string;
    amount: Decimal;
    reference: string;
    description?: string;
    metadata?: Prisma.JsonValue;
  }) {
    const { userId, amount, reference, description, metadata } = params;
    if (amount.lte(0))
      throw new BadRequestException('Refund amount must be positive');

    return this.prisma.$transaction(
      async (tx) => {
        const wallet = await tx.wallet.findUnique({ where: { userId } });
        if (!wallet) throw new NotFoundException('Wallet not found');

        await this.assertReferenceUnused(tx, reference, 'REFUND');

        const updated = await tx.wallet.update({
          where: { userId },
          data: { balance: { increment: amount } },
        });

        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: 'REFUND',
            amount,
            balanceAfter: updated.balance,
            reference,
            description: description ?? 'Refund to wallet',
            metadata: metadata ?? undefined,
          },
        });

        await this.finance.postTransaction(
          {
            reference: `WALLET_REFUND_${reference}`,
            type: 'TRANSFER',
            description: `Refund to wallet for user ${userId}`,
            idempotencyKey: `wallet_refund_${reference}`,
            lines: [
              {
                accountCode: AccountCode.CUSTOMER_WALLET_ASSET,
                debit: amount,
                memo: `Refund ${reference}`,
              },
              {
                accountCode: AccountCode.CUSTOMER_WALLET_LIABILITY,
                credit: amount,
                memo: `Liability ${reference}`,
              },
            ],
          },
          tx,
        );

        return { wallet: updated, balance: updated.balance };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async getTransactions(userId: string, page = 1, limit = 20) {
    const wallet = await this.getOrCreateWallet(userId);
    const [transactions, total] = await this.prisma.$transaction([
      this.prisma.walletTransaction.findMany({
        where: { walletId: wallet.id },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.walletTransaction.count({ where: { walletId: wallet.id } }),
    ]);
    return {
      data: transactions,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
  /**
   * Lists wallets for the admin view. `search` matches the owner's
   * email or name; `status` filters on the wallet's isActive flag.
   */
  async list(filters: {
    search?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const search = filters.search?.trim().toLowerCase();

    const where: Prisma.WalletWhereInput = {
      ...(filters.status === 'active'
        ? { isActive: true }
        : filters.status === 'frozen'
          ? { isActive: false }
          : {}),
      ...(search
        ? {
            user: {
              OR: [
                { email: { contains: search, mode: 'insensitive' } },
                { firstName: { contains: search, mode: 'insensitive' } },
                { lastName: { contains: search, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.wallet.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: {
            select: { id: true, email: true, firstName: true, lastName: true },
          },
          _count: { select: { transactions: true } },
        },
      }),
      this.prisma.wallet.count({ where }),
    ]);

    return {
      data: data.map((w) => ({
        id: w.id,
        userId: w.user.id,
        owner: `${w.user.firstName} ${w.user.lastName}`.trim(),
        email: w.user.email,
        balance: Number(w.balance),
        currency: w.currency,
        isActive: w.isActive,
        transactionCount: w._count.transactions,
        createdAt: w.createdAt.toISOString(),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Full wallet detail with the owner and a credit-source breakdown. */
  async getOne(walletId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      include: {
        user: {
          select: { id: true, email: true, firstName: true, lastName: true },
        },
        transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });

    if (!wallet) throw new NotFoundException('Wallet not found');

    const transactions = wallet.transactions;
    const refundCredit = transactions
      .filter((t) => t.type === 'REFUND')
      .reduce((s, t) => s + Number(t.amount), 0);
    const promotionalCredit = transactions
      .filter((t) => t.type === 'TOPUP')
      .reduce((s, t) => s + Number(t.amount), 0);
    const referralReward = transactions
      .filter((t) => t.type === 'ADJUSTMENT')
      .reduce((s, t) => s + Number(t.amount), 0);
    const redeemed = transactions
      .filter((t) => t.type === 'PAYMENT' || t.type === 'TRANSFER_OUT')
      .reduce((s, t) => s + Number(t.amount), 0);
    const issued = transactions
      .filter(
        (t) =>
          t.type === 'TOPUP' || t.type === 'REFUND' || t.type === 'TRANSFER_IN',
      )
      .reduce((s, t) => s + Number(t.amount), 0);

    return {
      id: wallet.id,
      userId: wallet.user.id,
      owner: `${wallet.user.firstName} ${wallet.user.lastName}`.trim(),
      email: wallet.user.email,
      customerRef: `CUS-2025-${wallet.user.id.slice(-4).toUpperCase()}`,
      balance: Number(wallet.balance),
      currency: wallet.currency,
      isActive: wallet.isActive,
      createdAt: wallet.createdAt.toISOString(),
      breakdown: {
        refundCredit,
        promotionalCredit,
        referralReward,
        totalCreditsIssued: issued,
        totalRedeemed: redeemed,
      },
      recentTransactions: transactions.map((t) => ({
        id: t.id,
        type: t.type,
        amount: Number(t.amount),
        balanceAfter: Number(t.balanceAfter),
        reference: t.reference,
        description: t.description,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  /** Double-entry ledger rows for a wallet, newest first. */
  async ledger(walletId: string, page = 1, limit = 20) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');

    const where: Prisma.FinancialTransactionWhereInput = {
      createdByUserId: wallet.userId,
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.financialTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { ledgerEntries: { include: { financialAccount: true } } },
      }),

      this.prisma.financialTransaction.count({ where }),
    ]);

    return {
      data: data.map((tx) => ({
        id: tx.id,
        reference: tx.reference,
        type: tx.type,
        status: tx.status,
        description: tx.description,
        createdAt: tx.createdAt.toISOString(),
        entries: tx.ledgerEntries.map((e) => ({
          accountCode: e.financialAccount.code,
          accountName: e.financialAccount.name,
          debit: Number(e.debit ?? 0),
          credit: Number(e.credit ?? 0),
          memo: e.memo,
        })),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Audit-log rows scoped to this wallet's owner. */
  async audit(walletId: string, page = 1, limit = 20) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');

    const where: Prisma.AuditLogWhereInput = {
      actorId: wallet.userId,
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data: data.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        before: a.before,
        after: a.after,
        createdAt: a.createdAt.toISOString(),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Freeze / unfreeze / flag a wallet for investigation. */
  async restrict(params: {
    walletId: string;
    actorId: string;
    action: 'FREEZE' | 'UNFREEZE' | 'INVESTIGATE';
    reason: string;
    notes?: string;
  }) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: params.walletId },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');

    const nextActive =
      params.action === 'FREEZE'
        ? false
        : params.action === 'UNFREEZE'
          ? true
          : wallet.isActive;

    const updated = await this.prisma.wallet.update({
      where: { id: params.walletId },
      data: { isActive: nextActive },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: params.actorId,
        action: `WALLET_${params.action}`,
        entityType: 'Wallet',
        entityId: params.walletId,
        before: { isActive: wallet.isActive },
        after: {
          isActive: updated.isActive,
          reason: params.reason,
          notes: params.notes ?? null,
        },
      },
    });

    return {
      id: updated.id,
      isActive: updated.isActive,
      action: params.action,
      reason: params.reason,
      createdAt: new Date().toISOString(),
    };
  }

  /** Manual adjustment — posts an ADJUSTMENT transaction and a ledger entry. */
  async adjust(params: {
    userId: string;
    amount: Decimal;
    reference: string;
    description?: string;
    metadata?: Prisma.JsonValue;
  }) {
    const { userId, amount, reference, description, metadata } = params;
    if (amount.isZero())
      throw new BadRequestException('Adjustment amount must be non-zero');

    const isCredit = amount.greaterThan(0);
    const absAmount = amount.abs();

    return this.prisma.$transaction(
      async (tx) => {
        const wallet = await tx.wallet.findUnique({ where: { userId } });
        if (!wallet) throw new NotFoundException('Wallet not found');
        if (!wallet.isActive)
          throw new BadRequestException('Wallet is inactive');

        const updated = await tx.wallet.update({
          where: { userId },
          data: {
            balance: isCredit
              ? { increment: absAmount }
              : { decrement: absAmount },
          },
        });

        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: 'ADJUSTMENT',
            amount: absAmount,
            balanceAfter: updated.balance,
            reference,
            description: description ?? 'Manual adjustment',
            metadata: metadata ?? undefined,
          },
        });

        await this.finance.postTransaction(
          {
            reference: `WALLET_ADJ_${reference}`,
            type: 'ADJUSTMENT',
            description: `Manual adjustment for user ${userId}`,
            idempotencyKey: `wallet_adjust_${reference}`,
            lines: [
              {
                accountCode: isCredit
                  ? AccountCode.CUSTOMER_WALLET_ASSET
                  : AccountCode.CUSTOMER_WALLET_LIABILITY,
                debit: isCredit ? absAmount : undefined,
                credit: isCredit ? undefined : absAmount,
                memo: `Adjustment ${reference}`,
              },
              {
                accountCode: isCredit
                  ? AccountCode.CUSTOMER_WALLET_LIABILITY
                  : AccountCode.CUSTOMER_WALLET_ASSET,
                credit: isCredit ? absAmount : undefined,
                debit: isCredit ? undefined : absAmount,
                memo: `Offset ${reference}`,
              },
            ],
          },
          tx,
        );

        return { wallet: updated, balance: updated.balance };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
