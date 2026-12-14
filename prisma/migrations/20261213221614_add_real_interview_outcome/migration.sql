-- CreateEnum
CREATE TYPE "VerdictStatus" AS ENUM ('PASS', 'NOT_READY');

-- CreateTable
CREATE TABLE "RealInterviewOutcome" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topicIds" TEXT[],
    "date" TIMESTAMP(3) NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "standingVerdict" "VerdictStatus" NOT NULL,
    "topicVerdicts" JSONB NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RealInterviewOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RealInterviewOutcome_userId_date_idx" ON "RealInterviewOutcome"("userId", "date");

-- CreateIndex
CREATE INDEX "RealInterviewOutcome_userId_createdAt_idx" ON "RealInterviewOutcome"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "RealInterviewOutcome" ADD CONSTRAINT "RealInterviewOutcome_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
