WITH ranked_reviews AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "productId", "userId"
      ORDER BY "createdAt" DESC, "id" DESC
    ) AS review_rank
  FROM "Review"
)
DELETE FROM "Review" AS review
USING ranked_reviews
WHERE review."id" = ranked_reviews."id"
  AND ranked_reviews.review_rank > 1;

CREATE UNIQUE INDEX "Review_productId_userId_key"
ON "Review"("productId", "userId");
