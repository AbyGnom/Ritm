CREATE TABLE "TelegramWebhookReceipt" (
    "updateId" BIGINT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TelegramWebhookReceipt_pkey" PRIMARY KEY ("updateId")
);
CREATE INDEX "TelegramWebhookReceipt_receivedAt_idx" ON "TelegramWebhookReceipt"("receivedAt");
