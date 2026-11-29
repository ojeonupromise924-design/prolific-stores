-- CreateTable
CREATE TABLE "ReconciliationRecord" (
    "id" TEXT NOT NULL,
    "reconciliationId" TEXT NOT NULL,
    "internalReference" TEXT,
    "providerReference" TEXT,
    "bankReference" TEXT,
    "source" TEXT,
    "transactionType" TEXT,
    "expectedAmount" DECIMAL(18,2),
    "actualAmount" DECIMAL(18,2),
    "difference" DECIMAL(18,2),
    "exceptionType" TEXT,
    "age" TEXT,
    "assignedTo" TEXT,
    "assignedBy" TEXT,
    "assignedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "skipReason" TEXT,
    "resolutionCategory" TEXT,
    "resolutionNote" TEXT,
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "escalationReason" TEXT,
    "escalatedBy" TEXT,
    "escalatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReconciliationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationNote" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "authorId" TEXT,
    "note" TEXT NOT NULL,
    "attachmentUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReconciliationNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationMatch" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "internalReference" TEXT,
    "providerReference" TEXT,
    "bankReference" TEXT,
    "matchedBy" TEXT,
    "matchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,

    CONSTRAINT "ReconciliationMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatementImport" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "provider" TEXT,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "fileName" TEXT NOT NULL,
    "fileSize" INTEGER,
    "recordCount" INTEGER NOT NULL DEFAULT 0,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "errors" TEXT,
    "importedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatementImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReconciliationRecord_reconciliationId_idx" ON "ReconciliationRecord"("reconciliationId");

-- CreateIndex
CREATE INDEX "ReconciliationRecord_status_idx" ON "ReconciliationRecord"("status");

-- CreateIndex
CREATE INDEX "ReconciliationRecord_internalReference_idx" ON "ReconciliationRecord"("internalReference");

-- CreateIndex
CREATE INDEX "ReconciliationRecord_assignedTo_idx" ON "ReconciliationRecord"("assignedTo");

-- CreateIndex
CREATE INDEX "ReconciliationNote_recordId_idx" ON "ReconciliationNote"("recordId");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_recordId_idx" ON "ReconciliationMatch"("recordId");

-- CreateIndex
CREATE UNIQUE INDEX "ReconciliationMatch_internalReference_providerReference_ban_key" ON "ReconciliationMatch"("internalReference", "providerReference", "bankReference");

-- CreateIndex
CREATE INDEX "StatementImport_source_provider_idx" ON "StatementImport"("source", "provider");

-- CreateIndex
CREATE INDEX "StatementImport_status_idx" ON "StatementImport"("status");

-- AddForeignKey
ALTER TABLE "ReconciliationRecord" ADD CONSTRAINT "ReconciliationRecord_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "Reconciliation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationNote" ADD CONSTRAINT "ReconciliationNote_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ReconciliationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ReconciliationRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
