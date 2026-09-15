-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "baseline" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "activeTopics" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "Session_userId_baseline_idx" ON "Session"("userId", "baseline");
