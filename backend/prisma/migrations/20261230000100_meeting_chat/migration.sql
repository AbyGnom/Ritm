CREATE TABLE "MeetingMessage" (
  "id" SERIAL PRIMARY KEY,
  "meetingId" UUID NOT NULL REFERENCES "Meeting"("id") ON DELETE CASCADE,
  "participantId" UUID NOT NULL REFERENCES "MeetingParticipant"("id") ON DELETE CASCADE,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MeetingMessage_meetingId_id_idx" ON "MeetingMessage"("meetingId","id");
