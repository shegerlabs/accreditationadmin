-- AlterTable
ALTER TABLE "Country" ADD COLUMN     "issuerOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Participant" ADD COLUMN     "countryOfIssueId" TEXT;

-- AddForeignKey
ALTER TABLE "Participant" ADD CONSTRAINT "Participant_countryOfIssueId_fkey" FOREIGN KEY ("countryOfIssueId") REFERENCES "Country"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The African Union and the United Nations issue travel documents, so they are
-- offered as a country of issue alongside the real countries. The codes are
-- placeholders that cannot collide with a two-letter ISO country code.
UPDATE "Country" SET "issuerOnly" = true
WHERE "name" IN ('African Union', 'United Nations');

INSERT INTO "Country" ("id", "name", "code", "issuerOnly", "updatedAt")
SELECT v."id", v."name", v."code", true, CURRENT_TIMESTAMP
FROM (VALUES
  ('issuer_african_union', 'African Union', 'XAU'),
  ('issuer_united_nations', 'United Nations', 'XUN')
) AS v("id", "name", "code")
WHERE NOT EXISTS (SELECT 1 FROM "Country" c WHERE c."name" = v."name");
