import express from 'express';
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '.env'), override: true });

const app = express();
const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});
const PORT = process.env.PORT || 5005;

console.log(`[Review] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Review] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);
console.log(`[Review] DATABASE_URL: ${process.env.DATABASE_URL ? 'set' : 'NOT SET - database operations will fail'}`);

app.use(express.json());

const getUserId = (req) => {
  return req.headers['x-user-id'] || req.user?.userId;
};

// Get reviews by product
app.get('/product/:productId', async (req, res) => {
  try {
    const { productId } = req.params;
    const reviews = await prisma.review.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: reviews });
  } catch (error) {
    console.error('Get reviews error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch reviews', error: error.message });
  }
});

// Add review
app.post('/', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const { orderId, productId, rating, desc } = req.body;

    if (!productId || rating === undefined) {
      return res.status(400).json({ success: false, message: 'ProductId and rating required' });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5' });
    }

    const review = await prisma.review.create({
      data: {
        orderId: orderId || null,
        productId,
        userId,
        rating: parseInt(rating),
        desc: desc || null,
      },
    });

    res.status(201).json({ success: true, message: 'Review added', data: review });
  } catch (error) {
    console.error('Add review error:', error);
    res.status(500).json({ success: false, message: 'Failed to add review', error: error.message });
  }
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  console.log(`Review service running on port ${PORT}`);
});

