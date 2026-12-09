CREATE TABLE "AdvertMedia" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvertMedia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdvertMedia_createdAt_idx" ON "AdvertMedia"("createdAt");
