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
const PORT = process.env.PORT || 5003;

console.log(`[Cart] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Cart] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);
console.log(`[Cart] DATABASE_URL: ${process.env.DATABASE_URL ? 'set' : 'NOT SET - database operations will fail'}`);

app.use(express.json());

// Get user ID from headers (set by gateway)
const getUserId = (req) => {
  // Gateway should pass user info in headers
  return req.headers['x-user-id'] || req.user?.userId;
};

// Get cart items
app.get('/', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const items = await prisma.cartItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: items });
  } catch (error) {
    console.error('Get cart error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch cart', error: error.message });
  }
});

// Add to cart
app.post('/', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const { productId, qty } = req.body;
    if (!productId || qty === undefined) {
      return res.status(400).json({ success: false, message: 'ProductId and qty required' });
    }

    const existing = await prisma.cartItem.findUnique({
      where: { userId_productId: { userId, productId } },
    });

    let item;
    if (existing) {
      item = await prisma.cartItem.update({
        where: { id: existing.id },
        data: { qty: existing.qty + parseInt(qty) },
      });
    } else {
      item = await prisma.cartItem.create({
        data: {
          userId,
          productId,
          qty: parseInt(qty),
        },
      });
    }

    res.status(201).json({ success: true, message: 'Item added to cart', data: item });
  } catch (error) {
    console.error('Add to cart error:', error);
    res.status(500).json({ success: false, message: 'Failed to add to cart', error: error.message });
  }
});

// Update cart item
app.put('/:id', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const { qty } = req.body;
    if (qty === undefined) {
      return res.status(400).json({ success: false, message: 'Qty required' });
    }

    const item = await prisma.cartItem.findFirst({
      where: { id: req.params.id, userId },
    });

    if (!item) {
      return res.status(404).json({ success: false, message: 'Cart item not found' });
    }

    const updated = await prisma.cartItem.update({
      where: { id: req.params.id },
      data: { qty: parseInt(qty) },
    });

    res.json({ success: true, message: 'Cart item updated', data: updated });
  } catch (error) {
    console.error('Update cart error:', error);
    res.status(500).json({ success: false, message: 'Failed to update cart', error: error.message });
  }
});

// Delete cart item
app.delete('/:id', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const item = await prisma.cartItem.findFirst({
      where: { id: req.params.id, userId },
    });

    if (!item) {
      return res.status(404).json({ success: false, message: 'Cart item not found' });
    }

    await prisma.cartItem.delete({
      where: { id: req.params.id },
    });

    res.json({ success: true, message: 'Cart item deleted' });
  } catch (error) {
    console.error('Delete cart error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete cart item', error: error.message });
  }
});

// Clear cart
app.delete('/', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    await prisma.cartItem.deleteMany({
      where: { userId },
    });

    res.json({ success: true, message: 'Cart cleared' });
  } catch (error) {
    console.error('Clear cart error:', error);
    res.status(500).json({ success: false, message: 'Failed to clear cart', error: error.message });
  }
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  console.log(`Cart service running on port ${PORT}`);
});

