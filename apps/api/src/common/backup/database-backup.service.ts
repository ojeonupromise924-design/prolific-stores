import { exec } from 'child_process';
import { promisify } from 'util';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
} from 'fs';
import { join } from 'path';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const execAsync = promisify(exec);

export interface BackupResult {
  success: boolean;
  filePath?: string;
  size?: number;
  durationMs?: number;
  error?: string;
}

@Injectable()
export class DatabaseBackupService implements OnModuleInit {
  private readonly logger = new Logger(DatabaseBackupService.name);
  private readonly backupDir: string;
  private readonly retentionDays: number;
  private readonly s3Bucket?: string;
  private readonly s3Prefix: string;
  private readonly s3Enabled: boolean;
  private readonly pgDumpPath: string;

  constructor() {
    this.backupDir = process.env.BACKUP_DIR ?? join(process.cwd(), 'backups');
    this.retentionDays = Number(process.env.BACKUP_RETENTION_DAYS ?? 7);
    this.s3Bucket = process.env.S3_BACKUP_BUCKET;
    this.s3Prefix = process.env.S3_BACKUP_PREFIX ?? 'db-backups';
    this.s3Enabled = Boolean(this.s3Bucket);
    this.pgDumpPath = process.env.PG_DUMP_PATH ?? 'pg_dump';

    if (!existsSync(this.backupDir)) {
      mkdirSync(this.backupDir, { recursive: true });
    }
  }

  onModuleInit(): void {
    this.logger.log(
      `Backup service initialized. Dir: ${this.backupDir}, Retention: ${this.retentionDays} days, S3 offsite: ${this.s3Enabled ? 'enabled' : 'disabled'}`,
    );
  }

  /** Daily backup at 02:00 server time. */
  @Cron('0 2 * * *')
  async performScheduledBackup(): Promise<void> {
    this.logger.log('Starting scheduled database backup…');
    const result = await this.createBackup();
    if (result.success) {
      this.logger.log(
        `Scheduled backup completed: ${result.filePath} (${result.size} bytes, ${result.durationMs}ms)`,
      );
      this.cleanupOldBackups();
    } else {
      this.logger.error(`Scheduled backup failed: ${result.error}`);
    }
  }

  /** Run an on-demand backup. Returns { success, filePath, size, durationMs, error? }. */
  async createBackup(): Promise<BackupResult> {
    const start = Date.now();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `prolific-store-db-${timestamp}.sql`;
    const filePath = join(this.backupDir, fileName);

    try {
      const pgUrl = process.env.DATABASE_URL;
      if (!pgUrl) {
        throw new Error('DATABASE_URL is not set');
      }

      const command = `"${this.pgDumpPath}" "${pgUrl}" > "${filePath}"`;
      this.logger.debug(`Running pg_dump to ${filePath}`);

      await execAsync(command, { maxBuffer: 100 * 1024 * 1024 });

      const stat = statSync(filePath);
      const size = stat.size;

      if (this.s3Enabled) {
        await this.uploadToS3(filePath, fileName);
      }

      return {
        success: true,
        filePath,
        size,
        durationMs: Date.now() - start,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Backup failed: ${message}`);
      return {
        success: false,
        error: message,
        durationMs: Date.now() - start,
      };
    }
  }

  /** Upload the backup file to S3-compatible storage (offsite). Local file remains regardless. */
  private async uploadToS3(
    localFilePath: string,
    fileName: string,
  ): Promise<void> {
    try {
      const client = new S3Client({
        region: process.env.S3_REGION ?? 'us-east-1',
        ...(process.env.S3_ENDPOINT && { endpoint: process.env.S3_ENDPOINT }),
        ...(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
          ? {
              credentials: {
                accessKeyId: process.env.S3_ACCESS_KEY_ID,
                secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
              },
            }
          : {}),
      });

      const key = `${this.s3Prefix}/${fileName}`;
      const fileStream = createReadStream(localFilePath);

      await client.send(
        new PutObjectCommand({
          Bucket: this.s3Bucket!,
          Key: key,
          Body: fileStream,
        }),
      );

      this.logger.log(`Backup uploaded to S3: s3://${this.s3Bucket}/${key}`);
    } catch (err) {
      // S3 failure must not fail the backup — the local file is still valid
      this.logger.warn(
        `S3 upload skipped/failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** Remove local backups older than retentionDays. Runs after each successful backup. */
  cleanupOldBackups(): void {
    const cutoff = Date.now() - this.retentionDays * 24 * 60 * 60 * 1000;
    const files = readdirSync(this.backupDir);

    for (const file of files) {
      if (!file.endsWith('.sql')) continue;
      const fullPath = join(this.backupDir, file);
      try {
        const stat = statSync(fullPath);
        if (stat.mtimeMs < cutoff) {
          unlinkSync(fullPath);
          this.logger.log(`Deleted old backup: ${file}`);
        }
      } catch (err) {
        this.logger.warn(
          `Could not delete ${file}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  /** List existing local backup files, newest first. */
  listBackups(): Array<{ name: string; size: number; createdAt: Date }> {
    return readdirSync(this.backupDir)
      .filter((f) => f.endsWith('.sql'))
      .map((f) => {
        const fullPath = join(this.backupDir, f);
        const stat = statSync(fullPath);
        return { name: f, size: stat.size, createdAt: new Date(stat.mtimeMs) };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
