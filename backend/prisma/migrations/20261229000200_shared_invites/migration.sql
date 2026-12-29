-- Additive migration: old meetings, personal links and votes remain intact.
ALTER TABLE "Meeting" ADD COLUMN "sharedInviteId" UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX "Meeting_sharedInviteId_key" ON "Meeting"("sharedInviteId");
ALTER TABLE "MeetingParticipant" ADD COLUMN "claimHash" TEXT;
CREATE UNIQUE INDEX "MeetingParticipant_meetingId_claimHash_key" ON "MeetingParticipant"("meetingId", "claimHash");
