import express from 'express';
import axios from 'axios';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '.env'), override: true });

const app = express();
const PORT = process.env.PORT || 5006;

console.log(`[Admin] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Admin] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);

app.use(express.json());

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://localhost:5001';
const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002';
const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://localhost:5004';

// Get aggregated stats
app.get('/stats', async (req, res) => {
  try {
    // Get total users
    let totalUsers = 0;
    try {
      const usersResponse = await axios.get(`${AUTH_SERVICE_URL}/all`);
      totalUsers = usersResponse.data.data?.length || 0;
    } catch (error) {
      console.error('Failed to fetch users:', error.message);
    }

    // Get total products
    let totalProducts = 0;
    let lowStock = 0;
    try {
      const productsResponse = await axios.get(`${PRODUCT_SERVICE_URL}/`);
      const products = productsResponse.data.data || [];
      totalProducts = products.length;
      lowStock = products.filter((p) => p.qty < 10).length;
    } catch (error) {
      console.error('Failed to fetch products:', error.message);
    }

    // Get total orders and revenue
    let totalOrders = 0;
    let revenue = 0;
    try {
      const ordersResponse = await axios.get(`${ORDER_SERVICE_URL}/all`);
      const orders = ordersResponse.data.data || [];
      totalOrders = orders.length;
      revenue = orders
        .filter((o) => o.status !== 'CANCELLED')
        .reduce((sum, o) => sum + (o.totalPrice || 0), 0);
    } catch (error) {
      console.error('Failed to fetch orders:', error.message);
    }

    res.json({
      success: true,
      data: {
        totalUsers,
        totalProducts,
        totalOrders,
        revenue: parseFloat(revenue.toFixed(2)),
        lowStock,
      },
    });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch stats', error: error.message });
  }
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  console.log(`Admin service running on port ${PORT}`);
});

