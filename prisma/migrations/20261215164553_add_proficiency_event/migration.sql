-- CreateEnum
CREATE TYPE "ProficiencyEventSource" AS ENUM ('INTERVIEW_REPORT', 'TUTOR_QUIZ', 'TUTOR_ARTICULATION');

-- CreateTable
CREATE TABLE "ProficiencyEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "sessionId" TEXT,
    "source" "ProficiencyEventSource" NOT NULL,
    "scoreBefore" DOUBLE PRECISION,
    "scoreAfter" DOUBLE PRECISION NOT NULL,
    "delta" DOUBLE PRECISION NOT NULL,
    "practice" BOOLEAN NOT NULL DEFAULT false,
    "partial" BOOLEAN NOT NULL DEFAULT false,
    "baseline" BOOLEAN NOT NULL DEFAULT false,
    "approved" BOOLEAN NOT NULL DEFAULT true,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProficiencyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProficiencyEvent_userId_conceptId_createdAt_idx" ON "ProficiencyEvent"("userId", "conceptId", "createdAt");

-- CreateIndex
CREATE INDEX "ProficiencyEvent_userId_createdAt_idx" ON "ProficiencyEvent"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ProficiencyEvent_sessionId_idx" ON "ProficiencyEvent"("sessionId");

-- AddForeignKey
ALTER TABLE "ProficiencyEvent" ADD CONSTRAINT "ProficiencyEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProficiencyEvent" ADD CONSTRAINT "ProficiencyEvent_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProficiencyEvent" ADD CONSTRAINT "ProficiencyEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE SET NULL ON UPDATE CASCADE;
