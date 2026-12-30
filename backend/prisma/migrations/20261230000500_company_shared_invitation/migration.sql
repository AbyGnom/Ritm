ALTER TABLE "Company" ADD COLUMN "sharedJoinId" UUID, ADD COLUMN "sharedJoinExpiresAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Company_sharedJoinId_key" ON "Company"("sharedJoinId");
