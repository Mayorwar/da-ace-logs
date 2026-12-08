-- CreateTable
CREATE TABLE "ReportJob" (
    "id" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "filename" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReportJob_requestedById_createdAt_idx" ON "ReportJob"("requestedById", "createdAt");
CREATE INDEX "ReportJob_expiresAt_idx" ON "ReportJob"("expiresAt");
