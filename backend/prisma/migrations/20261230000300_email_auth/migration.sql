ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);
CREATE TYPE "EmailActionPurpose" AS ENUM ('VERIFY', 'RESET');
CREATE TABLE "EmailAction" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" "EmailActionPurpose" NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    CONSTRAINT "EmailAction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EmailAction_tokenHash_key" ON "EmailAction"("tokenHash");
CREATE INDEX "EmailAction_userId_purpose_createdAt_idx" ON "EmailAction"("userId", "purpose", "createdAt");
CREATE INDEX "EmailAction_expiresAt_idx" ON "EmailAction"("expiresAt");
ALTER TABLE "EmailAction" ADD CONSTRAINT "EmailAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;