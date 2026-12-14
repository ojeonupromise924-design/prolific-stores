import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/roles.decorator';
import {
  DatabaseBackupService,
  type BackupResult,
} from './database-backup.service';

@Controller('admin/backup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class DatabaseBackupController {
  constructor(private readonly backupService: DatabaseBackupService) {}

  @Post('run')
  async runBackup(): Promise<BackupResult> {
    const result = await this.backupService.createBackup();
    if (result.success) {
      this.backupService.cleanupOldBackups();
    }
    return result;
  }

  @Get('list')
  listBackups() {
    return this.backupService.listBackups();
  }
}
