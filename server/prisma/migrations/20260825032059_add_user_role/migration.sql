/*
  Warnings:

  - Added the required column `role` to the `user` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "user" ADD COLUMN     "role" TEXT;
UPDATE "user" SET "role" = 'admin' WHERE "role" IS NULL;
ALTER TABLE "user" ALTER COLUMN "role" SET NOT NULL;
