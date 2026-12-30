ALTER TABLE "MeetingParticipant" ADD COLUMN "chatReadThrough" INTEGER NOT NULL DEFAULT 0;
UPDATE "MeetingParticipant" AS p SET "chatReadThrough" = history.last_id
FROM (SELECT "meetingId", MAX(id) AS last_id FROM "MeetingMessage" GROUP BY "meetingId") AS history
WHERE p."meetingId" = history."meetingId";
