-- Anmeldung nur noch mit Discord: keine E-Mail-Adressen und Passwörter von Teammitgliedern mehr.
DROP TABLE "PasswordReset";
DELETE FROM "Session";
ALTER TABLE "User" DROP COLUMN "email", DROP COLUMN "passwordHash", DROP COLUMN "failedLogins", DROP COLUMN "lockedUntil", ADD COLUMN "discordId" TEXT;
CREATE UNIQUE INDEX "User_discordId_key" ON "User"("discordId");
