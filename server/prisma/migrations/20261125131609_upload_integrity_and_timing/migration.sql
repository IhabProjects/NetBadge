-- AlterTable
ALTER TABLE "Recording" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "crc32" TEXT,
ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "doneAt" TIMESTAMP(3),
ADD COLUMN     "sizeBytes" INTEGER;
