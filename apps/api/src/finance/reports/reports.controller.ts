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
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/roles.decorator';

interface AuthenticatedRequest extends ExpressRequest {
  user: { id: string; email: string; role: string };
}

@Controller('admin/finance/reports')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  dashboard(@Query('days') days = '30') {
    return this.reportsService.getDashboard(Number(days) || 30);
  }

  @Get()
  list(
    @Query('status') status?: string,
    @Query('reportType') reportType?: string,
    @Query('search') search?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.reportsService.listReports({
      status,
      reportType,
      search,
      page: Number(page),
      limit: Number(limit),
    });
  }

  @Post('generate')
  generate(
    @Body()
    body: { reportType: string; periodStart?: string; periodEnd?: string },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.reportsService.generateReport(body, req.user.id);
  }

  @Get('export-all')
  exportAll(@Request() req: AuthenticatedRequest) {
    return this.reportsService.exportAll(req.user.id);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.reportsService.getReport(id);
  }

  @Get(':id/history')
  history(@Param('id') id: string) {
    return this.reportsService.getHistory(id);
  }

  @Get(':id/download')
  download(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.downloadReport(id, req.user.id);
  }

  @Post(':id/regenerate')
  regenerate(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.regenerateReport(id, req.user.id);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.cancelReport(id, req.user.id);
  }

  @Post(':id/archive')
  archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.archiveReport(id, req.user.id);
  }

  @Post(':id/restore')
  restore(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.restoreReport(id, req.user.id);
  }

  @Post(':id/delete')
  remove(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.deleteReport(id, req.user.id);
  }

  @Post(':id/share')
  share(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.shareReport(id, req.user.id, req.user.role);
  }

  @Post(':id/revoke-share')
  revoke(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.reportsService.revokeShare(id, req.user.id);
  }
}
