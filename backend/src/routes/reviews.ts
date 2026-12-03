import { randomUUID } from "node:crypto";
import type { Request, RequestHandler, Response, Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, type ReviewRecord, type Store } from "../lib/store.js";

type PublicReview = {
  id: string;
  name: string;
  rating: number | null;
  title: string | null;
  comment: string | null;
  createdAt: string;
};

const reviewForResponse = (
  review: ReviewRecord & { name?: string },
): PublicReview => ({
  id: review.id,
  name: review.name ?? "Customer",
  rating: review.rating,
  title: review.title,
  comment: review.comment,
  createdAt: review.createdAt,
});

const getRatingSummary = (ratings: number[]) => ({
  count: ratings.length,
  average: ratings.length
    ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length
    : 0,
});

export const registerReviewRoutes = (
  router: Router,
  store: Store,
  requireAuth: RequestHandler,
) => {
  router.get(
    "/api/products/:slug/reviews",
    async (req: Request, res: Response) => {
      const slug = String(req.params.slug);
      if (await isDatabaseReady()) {
        const product = await prisma.product.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (!product) return res.status(404).json({ error: "Product not found." });

        const [reviews, summary] = await Promise.all([
          prisma.review.findMany({
            where: { productId: product.id, approved: true },
            include: { user: { select: { name: true } } },
            orderBy: { createdAt: "desc" },
            take: 50,
          }),
          prisma.review.aggregate({
            where: { productId: product.id, approved: true, rating: { not: null } },
            _avg: { rating: true },
            _count: { _all: true },
          }),
        ]);
        return res.json({
          reviews: reviews.map((review) => ({
            ...reviewForResponse({
              ...review,
              name: review.user.name,
              createdAt: review.createdAt.toISOString(),
            }),
          })),
          rating: {
            count: summary._count._all,
            average: summary._avg.rating ?? 0,
          },
        });
      }

      const product = store.products.find((entry) => entry.slug === slug);
      if (!product) return res.status(404).json({ error: "Product not found." });
      const reviews = store.reviews
        .filter((review) => review.productId === product.id && review.approved)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const summary = getRatingSummary(
        reviews.flatMap((review) => (review.rating === null ? [] : [review.rating])),
      );
      return res.json({
        reviews: reviews.slice(0, 50).map((review) =>
          reviewForResponse({
            ...review,
            name:
              store.users.find((user) => user.id === review.userId)?.name ??
              "Customer",
          }),
        ),
        rating: summary,
      });
    },
  );

  router.get(
    "/api/products/:slug/reviews/mine",
    requireAuth,
    async (req: Request, res: Response) => {
      const slug = String(req.params.slug);
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ error: "Authentication required" });

      if (await isDatabaseReady()) {
        const product = await prisma.product.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (!product) return res.status(404).json({ error: "Product not found." });
        const review = await prisma.review.findFirst({
          where: { productId: product.id, userId },
          include: { user: { select: { name: true } } },
        });
        return res.json({
          review: review
            ? reviewForResponse({
                ...review,
                name: review.user.name,
                createdAt: review.createdAt.toISOString(),
              })
            : null,
        });
      }

      const product = store.products.find((entry) => entry.slug === slug);
      if (!product) return res.status(404).json({ error: "Product not found." });
      const review = store.reviews.find(
        (entry) => entry.productId === product.id && entry.userId === userId,
      );
      return res.json({
        review: review
          ? reviewForResponse({
              ...review,
              name:
                store.users.find((user) => user.id === userId)?.name ??
                "Customer",
            })
          : null,
      });
    },
  );

  router.post(
    "/api/products/:slug/reviews",
    requireAuth,
    async (req: Request, res: Response) => {
      const slug = String(req.params.slug);
      const hasRating = req.body?.rating !== undefined;
      const hasFeedback =
        req.body?.title !== undefined || req.body?.comment !== undefined;
      if (!hasRating && !hasFeedback) {
        return res.status(400).json({ error: "Submit a rating or feedback." });
      }

      const rating = hasRating ? req.body.rating : undefined;
      if (
        hasRating &&
        (!Number.isInteger(rating) || rating < 1 || rating > 5)
      ) {
        return res.status(400).json({ error: "Choose a rating from 1 to 5 stars." });
      }

      const titleInput = req.body?.title;
      const commentInput = req.body?.comment;
      if (
        (titleInput !== undefined && typeof titleInput !== "string") ||
        (commentInput !== undefined && typeof commentInput !== "string")
      ) {
        return res.status(400).json({ error: "Enter valid review text." });
      }
      const title = typeof titleInput === "string" ? titleInput.trim() : undefined;
      const comment =
        typeof commentInput === "string" ? commentInput.trim() : undefined;
      if (
        (title !== undefined && title.length > 120) ||
        (comment !== undefined && comment.length > 2000)
      ) {
        return res.status(400).json({
          error: "Review titles must be 120 characters or fewer and feedback 2,000 or fewer.",
        });
      }

      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ error: "Authentication required" });

      if (await isDatabaseReady()) {
        const product = await prisma.product.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (!product) return res.status(404).json({ error: "Product not found." });

        let review;
        try {
          review = await prisma.review.upsert({
            where: {
              productId_userId: {
                productId: product.id,
                userId,
              },
            },
            create: {
              productId: product.id,
              userId,
              rating: hasRating ? rating : null,
              title: title !== undefined ? title || null : null,
              comment: comment !== undefined ? comment || null : null,
              approved: true,
            },
            update: {
              ...(hasRating ? { rating } : {}),
              ...(title !== undefined ? { title: title || null } : {}),
              ...(comment !== undefined ? { comment: comment || null } : {}),
              approved: true,
            },
            include: { user: { select: { name: true } } },
          });
        } catch (error) {
          throw error;
        }
        const summary = await prisma.review.aggregate({
          where: { productId: product.id, approved: true, rating: { not: null } },
          _avg: { rating: true },
          _count: { _all: true },
        });
        return res.status(201).json({
          review: reviewForResponse({
            ...review,
            name: review.user.name,
            createdAt: review.createdAt.toISOString(),
          }),
          rating: {
            count: summary._count._all,
            average: summary._avg.rating ?? 0,
          },
        });
      }

      const product = store.products.find((entry) => entry.slug === slug);
      if (!product) return res.status(404).json({ error: "Product not found." });
      let review = store.reviews.find(
        (entry) => entry.productId === product.id && entry.userId === userId,
      );
      if (review) {
        if (hasRating) review.rating = rating ?? null;
        if (title !== undefined) review.title = title || null;
        if (comment !== undefined) review.comment = comment || null;
        review.approved = true;
      } else {
        review = {
          id: randomUUID(),
          productId: product.id,
          userId,
          rating: hasRating ? rating ?? null : null,
          title: title !== undefined ? title || null : null,
          comment: comment !== undefined ? comment || null : null,
          approved: true,
          createdAt: new Date().toISOString(),
        };
        store.reviews.push(review);
      }
      const visibleReviews = store.reviews.filter(
        (entry) => entry.productId === product.id && entry.approved,
      );
      return res.status(201).json({
        review: reviewForResponse({
          ...review,
          name: req.user?.name ?? "Customer",
        }),
        rating: getRatingSummary(
          visibleReviews.flatMap((entry) =>
            entry.rating === null ? [] : [entry.rating],
          ),
        ),
      });
    },
  );
};
