import express from 'express';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '.env'), override: true });

const app = express();
const PORT = process.env.PORT || 5007;

console.log(`[Notification] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Notification] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);

app.use(express.json());

// Order notification
app.post('/order', (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'OrderId required' });
    }

    console.log(`Order ${orderId} notification sent`);

    res.json({
      success: true,
      message: `Order ${orderId} notification sent`,
    });
  } catch (error) {
    console.error('Notification error:', error);
    res.status(500).json({ success: false, message: 'Failed to send notification', error: error.message });
  }
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  console.log(`Notification service running on port ${PORT}`);
});

