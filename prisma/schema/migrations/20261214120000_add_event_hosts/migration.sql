-- Additional event hosts added with /event add_host. Additive only: no existing table or row changes.
-- CreateTable
CREATE TABLE "EventHost" (
    "id" SERIAL NOT NULL,
    "eventSessionId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "addedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventHost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventHost_userId_idx" ON "EventHost"("userId");

-- CreateIndex
CREATE INDEX "EventHost_addedByUserId_idx" ON "EventHost"("addedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "EventHost_eventSessionId_userId_key" ON "EventHost"("eventSessionId", "userId");

-- AddForeignKey
ALTER TABLE "EventHost" ADD CONSTRAINT "EventHost_eventSessionId_fkey" FOREIGN KEY ("eventSessionId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventHost" ADD CONSTRAINT "EventHost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventHost" ADD CONSTRAINT "EventHost_addedByUserId_fkey" FOREIGN KEY ("addedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

