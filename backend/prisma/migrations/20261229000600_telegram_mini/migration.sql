CREATE TABLE "TelegramMiniProof" (
  "proofHash" TEXT NOT NULL,
  "userId" UUID NOT NULL,
  "sessionHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TelegramMiniProof_pkey" PRIMARY KEY ("proofHash")
);
CREATE INDEX "TelegramMiniProof_expiresAt_idx" ON "TelegramMiniProof"("expiresAt");
