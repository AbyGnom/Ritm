ALTER TABLE "User" ADD COLUMN "avatarId" TEXT;
ALTER TABLE "User" ADD CONSTRAINT "User_avatarId_valid" CHECK ("avatarId" IS NULL OR "avatarId" IN ('01', '02', '03', '04'));
