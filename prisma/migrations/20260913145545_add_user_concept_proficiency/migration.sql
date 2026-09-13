-- CreateTable
CREATE TABLE "UserConceptProficiency" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 50.0,
    "assessed" BOOLEAN NOT NULL DEFAULT false,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "easeFactor" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "intervalDays" INTEGER NOT NULL DEFAULT 0,
    "nextReviewAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserConceptProficiency_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserConceptProficiency_userId_assessed_idx" ON "UserConceptProficiency"("userId", "assessed");

-- CreateIndex
CREATE INDEX "UserConceptProficiency_conceptId_idx" ON "UserConceptProficiency"("conceptId");

-- CreateIndex
CREATE UNIQUE INDEX "UserConceptProficiency_userId_conceptId_key" ON "UserConceptProficiency"("userId", "conceptId");

-- AddForeignKey
ALTER TABLE "UserConceptProficiency" ADD CONSTRAINT "UserConceptProficiency_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserConceptProficiency" ADD CONSTRAINT "UserConceptProficiency_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept"("id") ON DELETE CASCADE ON UPDATE CASCADE;
