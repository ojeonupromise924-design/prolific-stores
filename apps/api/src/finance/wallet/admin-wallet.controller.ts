import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { WalletService } from './wallet.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/roles.decorator';
import { Decimal } from '@prisma/client/runtime/library';
import { WalletMoveDto } from './dto/wallet-move.dto';
import { WalletRestrictionDto } from './dto/wallet-restriction.dto';

interface AuthenticatedRequest extends ExpressRequest {
  user: { id: string; email: string; role: string };
}

/**
 * Admin surface for wallet administration.
 *
 * This is deliberately a separate controller from WalletController. The
 * customer-facing wallet lives at /wallet (balance, top-up, pay, refund,
 * transactions) and is open to CUSTOMER + ADMIN + SUPER_ADMIN. The admin
 * surface at /admin/finance/wallets is ADMIN/SUPER_ADMIN only and exposes
 * listing, detail, ledger, audit, restriction and adjustment endpoints.
 */
@Controller('admin/finance/wallets')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminWalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  list(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.wallet.list({
      search,
      status,
      page: Number(page),
      limit: Number(limit),
    });
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.wallet.getOne(id);
  }

  @Get(':id/ledger')
  ledger(
    @Param('id') id: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.wallet.ledger(id, Number(page), Number(limit));
  }

  @Get(':id/audit')
  audit(
    @Param('id') id: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.wallet.audit(id, Number(page), Number(limit));
  }

  @Post(':id/restriction')
  restrict(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Body() body: WalletRestrictionDto,
  ) {
    return this.wallet.restrict({
      walletId: id,
      actorId: req.user.id,
      action: body.action,
      reason: body.reason,
      notes: body.notes,
    });
  }

  @Post('adjust')
  adjust(@Request() req: AuthenticatedRequest, @Body() body: WalletMoveDto) {
    return this.wallet.adjust({
      userId: req.user.id,
      amount: new Decimal(body.amount),
      reference: body.reference,
      description: body.description,
    });
  }
}
