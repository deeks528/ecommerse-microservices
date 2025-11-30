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
const PORT = process.env.PORT || 5002;

console.log(`[Product] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Product] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);
console.log(`[Product] DATABASE_URL: ${process.env.DATABASE_URL ? 'set' : 'NOT SET - database operations will fail'}`);

app.use(express.json());

// Middleware to check admin role
const requireAdmin = (req, res, next) => {
  const role = req.headers['x-user-role'];
  if (role !== 'ADMIN') {
    return res.status(403).json({ success: false, message: 'Admin access required' });
  }
  next();
};

// List/Search products
app.get('/', async (req, res) => {
  try {
    const { search, tags } = req.query;
    const where = {};

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { desc: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (tags) {
      const tagArray = Array.isArray(tags) ? tags : [tags];
      where.tags = { hasSome: tagArray };
    }

    const products = await prisma.product.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: products });
  } catch (error) {
    console.error('List products error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch products', error: error.message });
  }
});

// Get product by ID
app.get('/:id', async (req, res) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
    });

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.json({ success: true, data: product });
  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch product', error: error.message });
  }
});

// Create product (Admin only)
app.post('/', requireAdmin, async (req, res) => {
  try {
    const { name, desc, price, qty, tags, images } = req.body;

    if (!name || price === undefined) {
      return res.status(400).json({ success: false, message: 'Name and price required' });
    }

    const product = await prisma.product.create({
      data: {
        name,
        desc: desc || '',
        price: parseFloat(price),
        qty: qty || 0,
        tags: tags || [],
        images: images || [],
      },
    });

    res.status(201).json({ success: true, message: 'Product created', data: product });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ success: false, message: 'Failed to create product', error: error.message });
  }
});

// Update product (Admin only)
app.put('/:id', requireAdmin, async (req, res) => {
  try {
    const { name, desc, price, qty, tags, images } = req.body;

    const product = await prisma.product.update({
      where: { id: req.params.id },
      data: {
        ...(name && { name }),
        ...(desc !== undefined && { desc }),
        ...(price !== undefined && { price: parseFloat(price) }),
        ...(qty !== undefined && { qty: parseInt(qty) }),
        ...(tags !== undefined && { tags }),
        ...(images !== undefined && { images }),
      },
    });

    res.json({ success: true, message: 'Product updated', data: product });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ success: false, message: 'Failed to update product', error: error.message });
  }
});

// Delete product (Admin only)
app.delete('/:id', requireAdmin, async (req, res) => {
  try {
    await prisma.product.delete({
      where: { id: req.params.id },
    });

    res.json({ success: true, message: 'Product deleted' });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete product', error: error.message });
  }
});

// Internal route: Decrement stock
app.post('/decrement-stock', async (req, res) => {
  try {
    const { productId, quantity } = req.body;

    if (!productId || quantity === undefined) {
      return res.status(400).json({ success: false, message: 'ProductId and quantity required' });
    }

    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    if (product.qty < quantity) {
      return res.status(400).json({ success: false, message: 'Insufficient stock' });
    }

    const updated = await prisma.product.update({
      where: { id: productId },
      data: { qty: { decrement: quantity } },
    });

    res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Decrement stock error:', error);
    res.status(500).json({ success: false, message: 'Failed to decrement stock', error: error.message });
  }
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  console.log(`Product service running on port ${PORT}`);
});

