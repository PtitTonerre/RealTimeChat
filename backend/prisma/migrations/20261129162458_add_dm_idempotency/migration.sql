/*
  Warnings:

  - A unique constraint covering the columns `[senderId,clientMessageId]` on the table `DirectMessage` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "DirectMessage" ADD COLUMN     "clientMessageId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "DirectMessage_senderId_clientMessageId_key" ON "DirectMessage"("senderId", "clientMessageId");
