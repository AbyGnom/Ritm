-- Provider-only guest accounts have no password or synthetic email.
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL, ALTER COLUMN "passwordHash" DROP NOT NULL;
ALTER TABLE "ExternalIdentity" ADD COLUMN "displayName" TEXT NOT NULL DEFAULT '', ADD COLUMN "username" TEXT NOT NULL DEFAULT '', ADD COLUMN "verifiedAt" TIMESTAMP(3);
ALTER TABLE "Meeting" ADD COLUMN "identityRequired" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "IdentityCode" (
 "id" UUID NOT NULL, "tokenHash" TEXT NOT NULL, "userId" UUID NOT NULL, "provider" TEXT NOT NULL, "purpose" TEXT NOT NULL,
 "externalIdentityId" UUID, "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "consumedAt" TIMESTAMP(3),
 CONSTRAINT "IdentityCode_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "IdentityCode_purpose_check" CHECK ("purpose" IN ('link','login'))
);
CREATE UNIQUE INDEX "IdentityCode_tokenHash_key" ON "IdentityCode"("tokenHash");
CREATE INDEX "IdentityCode_userId_provider_purpose_idx" ON "IdentityCode"("userId","provider","purpose");
CREATE INDEX "IdentityCode_expiresAt_idx" ON "IdentityCode"("expiresAt");
ALTER TABLE "IdentityCode" ADD CONSTRAINT "IdentityCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
