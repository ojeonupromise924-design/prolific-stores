-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('PROCESSING', 'READY', 'FAILED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "GeneratedReport" (
    "id" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'PROCESSING',
    "sensitivity" TEXT NOT NULL DEFAULT 'STANDARD',
    "format" TEXT NOT NULL DEFAULT 'CSV',
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "filters" JSONB,
    "summary" JSONB,
    "content" TEXT,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "generatedBy" TEXT,
    "generatedAt" TIMESTAMP(3),
    "shareToken" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "rootId" TEXT,
    "archivedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GeneratedReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GeneratedReport_shareToken_key" ON "GeneratedReport"("shareToken");

-- CreateIndex
CREATE INDEX "GeneratedReport_reportType_idx" ON "GeneratedReport"("reportType");

-- CreateIndex
CREATE INDEX "GeneratedReport_status_idx" ON "GeneratedReport"("status");

-- CreateIndex
CREATE INDEX "GeneratedReport_rootId_idx" ON "GeneratedReport"("rootId");

-- CreateIndex
CREATE INDEX "GeneratedReport_createdAt_idx" ON "GeneratedReport"("createdAt");
