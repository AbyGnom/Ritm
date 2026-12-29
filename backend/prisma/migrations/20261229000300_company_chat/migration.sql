-- Additive stage 2: preserve accounts, companies, invite credentials and ballots.
ALTER TABLE "User" ADD COLUMN "platforms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "bio" TEXT NOT NULL DEFAULT '';
ALTER TABLE "CompanyMember" ADD COLUMN "joinId" UUID, ADD COLUMN "joinExpiresAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "CompanyMember_joinId_key" ON "CompanyMember"("joinId");
CREATE UNIQUE INDEX "CompanyMember_companyId_userId_key" ON "CompanyMember"("companyId", "userId");
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'ANNOUNCEMENT', 'POLL');
CREATE TABLE "CompanyMessage" (
 "id" UUID NOT NULL, "companyId" UUID NOT NULL, "authorId" UUID NOT NULL,
 "clientId" UUID NOT NULL, "authorUserId" UUID NOT NULL, "authorName" TEXT NOT NULL, "kind" "MessageKind" NOT NULL, "text" TEXT NOT NULL DEFAULT '',
 "meetingId" UUID, "title" TEXT NOT NULL DEFAULT '', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CompanyMessage_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "CompanyMessage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "CompanyMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "CompanyMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "CompanyMessage_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CompanyMessage_authorId_clientId_key" ON "CompanyMessage"("authorId", "clientId");
CREATE INDEX "CompanyMessage_companyId_createdAt_id_idx" ON "CompanyMessage"("companyId","createdAt","id");
CREATE TABLE "Notification" (
 "id" UUID NOT NULL, "recipientId" UUID NOT NULL, "kind" TEXT NOT NULL, "payload" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "readAt" TIMESTAMP(3),
 CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Notification_recipientId_createdAt_idx" ON "Notification"("recipientId","createdAt");
CREATE INDEX "Notification_recipientId_readAt_idx" ON "Notification"("recipientId","readAt");
