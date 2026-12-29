CREATE TABLE "MeetingAccessRequest" (
    "id" UUID NOT NULL,
    "participantId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "decision" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MeetingAccessRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MeetingAccessRequest_decision_check" CHECK ("decision" IN ('pending', 'approved', 'declined'))
);
CREATE UNIQUE INDEX "MeetingAccessRequest_participantId_userId_key" ON "MeetingAccessRequest"("participantId", "userId");
CREATE INDEX "MeetingAccessRequest_userId_idx" ON "MeetingAccessRequest"("userId");
ALTER TABLE "MeetingAccessRequest" ADD CONSTRAINT "MeetingAccessRequest_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "MeetingParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MeetingAccessRequest" ADD CONSTRAINT "MeetingAccessRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
