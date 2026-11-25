-- CreateTable
CREATE TABLE "CityEvent" (
    "id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "venue" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "organizer" TEXT NOT NULL DEFAULT '',
    "confidence" TEXT NOT NULL DEFAULT 'medium',
    "brief" JSONB NOT NULL,
    "lane" TEXT NOT NULL,
    "foundAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CityScan" (
    "city" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'idle',
    "found" INTEGER NOT NULL DEFAULT 0,
    "scannedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),

    CONSTRAINT "CityScan_pkey" PRIMARY KEY ("city")
);

-- CreateIndex
CREATE INDEX "CityEvent_city_startsAt_idx" ON "CityEvent"("city", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "CityEvent_city_key_key" ON "CityEvent"("city", "key");
