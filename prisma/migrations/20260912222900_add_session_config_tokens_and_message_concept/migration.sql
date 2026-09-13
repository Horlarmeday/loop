-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "conceptId" TEXT;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "config" JSONB,
ADD COLUMN     "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "practice" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tokensIn" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tokensOut" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Message_conceptId_idx" ON "Message"("conceptId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept"("id") ON DELETE SET NULL ON UPDATE CASCADE;
