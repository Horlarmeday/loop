-- CreateEnum
CREATE TYPE "SessionMode" AS ENUM ('TEXT', 'VOICE');

-- AlterEnum
ALTER TYPE "SessionStatus" ADD VALUE 'ABANDONED';

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "mode" "SessionMode" NOT NULL DEFAULT 'TEXT',
ADD COLUMN     "resumable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "transportLostAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Session_status_mode_updatedAt_idx" ON "Session"("status", "mode", "updatedAt");
