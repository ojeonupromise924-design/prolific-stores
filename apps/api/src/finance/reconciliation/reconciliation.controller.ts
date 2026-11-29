import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { ReconciliationService } from './reconciliation.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/roles.decorator';

interface AuthenticatedRequest extends ExpressRequest {
  user: { id: string; email: string; role: string };
}

@Controller('admin/finance/reconciliation')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class ReconciliationController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @Get()
  getLatest() {
    return this.reconciliationService.getLatest();
  }

  @Post('run')
  run(@Request() req: AuthenticatedRequest) {
    return this.reconciliationService.run({ actorId: req.user.id });
  }

  @Get('exceptions')
  exceptions(@Query('page') page = '1', @Query('limit') limit = '50') {
    return this.reconciliationService.listExceptions({
      page: Number(page),
      limit: Number(limit),
    });
  }

  // ── Record-level routes ────────────────────────────────────────

  @Get('records')
  listRecords(
    @Query('status') status?: string,
    @Query('source') source?: string,
    @Query('exceptionType') exceptionType?: string,
    @Query('search') search?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: 'asc' | 'desc',
  ) {
    return this.reconciliationService.listRecords({
      status,
      source,
      exceptionType,
      search,
      startDate,
      endDate,
      page: Number(page),
      limit: Number(limit),
      sortBy,
      sortDir,
    });
  }

  @Get('records/:id')
  getRecord(@Param('id') id: string) {
    return this.reconciliationService.getRecord(id);
  }

  @Get('records/:id/compare')
  compareRecord(@Param('id') id: string) {
    return this.reconciliationService.compareRecord(id);
  }

  @Get('records/:id/history')
  listMatchingHistory(@Param('id') id: string) {
    return this.reconciliationService.listMatchingHistory(id);
  }

  @Post('records/:id/match')
  matchManually(
    @Param('id') id: string,
    @Body()
    body: {
      internalReference?: string;
      providerReference?: string;
      bankReference?: string;
      reason: string;
    },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.reconciliationService.matchManually(id, body, req.user.id);
  }

  @Post('records/:id/assign')
  assignRecord(
    @Param('id') id: string,
    @Body() body: { assignTo: string; reason?: string },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.reconciliationService.assignRecord(id, body, req.user.id);
  }

  @Post('records/:id/notes')
  addNote(
    @Param('id') id: string,
    @Body() body: { note: string; attachmentUrl?: string },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.reconciliationService.addNote(id, body, req.user.id);
  }

  @Post('records/:id/resolve')
  resolveRecord(
    @Param('id') id: string,
    @Body() body: { category: string; explanation: string; evidence?: string },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.reconciliationService.resolveRecord(id, body, req.user.id);
  }

  @Post('records/:id/escalate')
  escalateRecord(
    @Param('id') id: string,
    @Body() body: { reason: string; escalateTo?: string },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.reconciliationService.escalateRecord(id, body, req.user.id);
  }

  // ── Statement import ───────────────────────────────────────────

  @Post('import')
  importStatement(
    @Body()
    body: {
      source: string;
      provider?: string;
      periodStart?: string;
      periodEnd?: string;
      fileName: string;
      recordCount: number;
    },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.reconciliationService.importStatement(body, req.user.id);
  }

  @Get('imports')
  listImports() {
    return this.reconciliationService.listImportHistory();
  }

  // ── Runs & audit ───────────────────────────────────────────────

  @Get('runs')
  listRuns() {
    return this.reconciliationService.listRunHistory();
  }

  @Get('records/:id/audit')
  listAuditLogs(@Param('id') id: string) {
    return this.reconciliationService.listAuditLogs(id);
  }

  @Get('staff')
  listFinanceStaff() {
    return this.reconciliationService.listFinanceStaff();
  }

  @Get('records/:id/report')
  downloadReport(@Param('id') id: string) {
    return this.reconciliationService.downloadReport(id);
  }
}
