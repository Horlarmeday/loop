-- CreateEnum
CREATE TYPE "QuestionKind" AS ENUM ('QUIZ', 'INTERVIEW');

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "kind" "QuestionKind" NOT NULL,
    "prompt" TEXT NOT NULL,
    "modelAnswer" TEXT NOT NULL,
    "difficulty" INTEGER NOT NULL DEFAULT 3,
    "source" TEXT NOT NULL DEFAULT 'generated',
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserQuestionExposure" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserQuestionExposure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Question_conceptId_idx" ON "Question"("conceptId");

-- CreateIndex
CREATE INDEX "Question_conceptId_kind_approved_idx" ON "Question"("conceptId", "kind", "approved");

-- CreateIndex
CREATE INDEX "UserQuestionExposure_userId_lastSeenAt_idx" ON "UserQuestionExposure"("userId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "UserQuestionExposure_questionId_idx" ON "UserQuestionExposure"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "UserQuestionExposure_userId_questionId_key" ON "UserQuestionExposure"("userId", "questionId");

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserQuestionExposure" ADD CONSTRAINT "UserQuestionExposure_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserQuestionExposure" ADD CONSTRAINT "UserQuestionExposure_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
