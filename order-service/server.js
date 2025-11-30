import express from 'express';
import { PrismaClient } from '@prisma/client';
import axios from 'axios';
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
const PORT = process.env.PORT || 5004;

console.log(`[Order] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Order] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);
console.log(`[Order] DATABASE_URL: ${process.env.DATABASE_URL ? 'set' : 'NOT SET - database operations will fail'}`);

app.use(express.json());

const getUserId = (req) => {
  return req.headers['x-user-id'] || req.user?.userId;
};

const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002';
const CART_SERVICE_URL = process.env.CART_SERVICE_URL || 'http://localhost:4003';
const NOTIFICATION_SERVICE_URL = process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:5007';

// Create order
app.post('/', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const { address } = req.body;
    if (!address) {
      return res.status(400).json({ success: false, message: 'Address required' });
    }

    // Get cart items
    const cartResponse = await axios.get(`${CART_SERVICE_URL}/`, {
      headers: { 'x-user-id': userId },
    });

    const cartItems = cartResponse.data.data;
    if (!cartItems || cartItems.length === 0) {
      return res.status(400).json({ success: false, message: 'Cart is empty' });
    }

    // Fetch product details and validate stock
    const orderItems = [];
    let totalPrice = 0;

    for (const cartItem of cartItems) {
      const productResponse = await axios.get(`${PRODUCT_SERVICE_URL}/${cartItem.productId}`);
      const product = productResponse.data.data;

      if (!product) {
        return res.status(404).json({ success: false, message: `Product ${cartItem.productId} not found` });
      }

      if (product.qty < cartItem.qty) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for product ${product.name}. Available: ${product.qty}, Requested: ${cartItem.qty}`,
        });
      }

      orderItems.push({
        productId: product.id,
        qty: cartItem.qty,
        unitPrice: product.price,
      });

      totalPrice += product.price * cartItem.qty;
    }

    // Decrement stock for each product
    for (const item of orderItems) {
      await axios.post(`${PRODUCT_SERVICE_URL}/decrement-stock`, {
        productId: item.productId,
        quantity: item.qty,
      });
    }

    // Create order
    const order = await prisma.order.create({
      data: {
        buyerId: userId,
        address,
        totalPrice,
        status: 'PENDING',
        items: {
          create: orderItems,
        },
      },
      include: { items: true },
    });

    // Clear cart
    await axios.delete(`${CART_SERVICE_URL}/`, {
      headers: { 'x-user-id': userId },
    });

    // Notify notification service
    try {
      await axios.post(`${NOTIFICATION_SERVICE_URL}/order`, {
        orderId: order.id,
      });
    } catch (notifyError) {
      console.error('Notification failed:', notifyError.message);
      // Don't fail the order if notification fails
    }

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      data: order,
    });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create order',
      error: error.response?.data?.message || error.message,
    });
  }
});

// List orders
app.get('/', async (req, res) => {
  try {
    const userId = getUserId(req);
    const role = req.headers['x-user-role'];

    // Admin can see all orders, regular users see only their orders
    const where = role === 'ADMIN' ? {} : { buyerId: userId };

    if (!userId && role !== 'ADMIN') {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const orders = await prisma.order.findMany({
      where,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: orders });
  } catch (error) {
    console.error('List orders error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch orders', error: error.message });
  }
});

// Get all orders (Admin only - alias for GET / with admin role)
app.get('/all', async (req, res) => {
  try {
    const role = req.headers['x-user-role'];
    if (role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Admin access required' });
    }

    const orders = await prisma.order.findMany({
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: orders });
  } catch (error) {
    console.error('Get all orders error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch orders', error: error.message });
  }
});

// Get order by ID
app.get('/:id', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User ID required' });
    }

    const order = await prisma.order.findFirst({
      where: { id: req.params.id, buyerId: userId },
      include: { items: true },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    res.json({ success: true, data: order });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch order', error: error.message });
  }
});

// Update order status (Admin only)
app.patch('/:id/status', async (req, res) => {
  try {
    const role = req.headers['x-user-role'];
    if (role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Admin access required' });
    }

    const { status } = req.body;
    if (!status || !['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    const order = await prisma.order.update({
      where: { id: req.params.id },
      data: { status },
      include: { items: true },
    });

    res.json({ success: true, message: 'Order status updated', data: order });
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({ success: false, message: 'Failed to update order status', error: error.message });
  }
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  console.log(`Order service running on port ${PORT}`);
});

