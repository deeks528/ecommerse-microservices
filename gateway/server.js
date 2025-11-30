import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import bodyParser from 'body-parser';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '.env'), override: true });

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'secret';

console.log(`[Gateway] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Gateway] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);

// Middleware
app.use(cors());

// Body parser - preserve raw body for proxy
app.use(bodyParser.json({
  limit: '10mb',
  verify: (req, res, buf, encoding) => {
    // Store raw body for proxy forwarding
    req.rawBody = buf;
    req._body = true; // Mark that body was parsed
  }
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
app.use('/api', limiter);

// JWT verification middleware
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'No token provided' });
  }

  const token = authHeader.substring(7);

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
};

// Admin check middleware
const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ success: false, message: 'Admin access required' });
  }
  next();
};

// Proxy configurations
const createProxy = (target, pathRewrite = {}) => {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite,
    timeout: 30000, // 30 second timeout
    proxyTimeout: 30000,
    xfwd: true,
    secure: false,
    // Ensure body is forwarded
    selfHandleResponse: false,
    logLevel: 'debug', // Enable debug logging
    onProxyReq: (proxyReq, req, res) => {
      // Forward user info to services
      if (req.user) {
        proxyReq.setHeader('x-user-id', req.user.userId);
        proxyReq.setHeader('x-user-email', req.user.email);
        proxyReq.setHeader('x-user-role', req.user.role);
      }

      // Handle body forwarding - when express.json() parses the body,
      // the stream is consumed, so we need to manually write it
      if ((req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') && req.body) {
        let bodyData;

        // Use raw body if available (from bodyParser verify)
        if (req.rawBody) {
          bodyData = req.rawBody;
        } else if (typeof req.body === 'object') {
          // Stringify parsed body
          bodyData = Buffer.from(JSON.stringify(req.body));
        } else {
          bodyData = Buffer.from(String(req.body));
        }

        // Set headers
        proxyReq.setHeader('Content-Type', 'application/json');
        proxyReq.setHeader('Content-Length', bodyData.length);

        // Write body to proxy request
        // Note: We write here because express.json() already consumed the stream
        proxyReq.write(bodyData);
        proxyReq.end();
      }

      // Log proxy request for debugging
      if (req.method === 'POST' || req.method === 'PUT') {
        const rewrittenPath = req.url.replace(/^\/api\/[^/]+/, '') || '/';
        console.log(`[Gateway] Proxying ${req.method} ${req.url} -> ${target}${rewrittenPath}`);
        if (req.body) {
          console.log(`[Gateway] Request body:`, JSON.stringify(req.body));
        }
        console.log(`[Gateway] Has rawBody: ${!!req.rawBody}, Body keys: ${req.body ? Object.keys(req.body).join(', ') : 'none'}`);
      }
    },
    onError: (err, req, res) => {
      // Ignore ECONNRESET errors - these are usually client-side aborts
      if (err.code === 'ECONNRESET') {
        // Only log if response hasn't been sent (client disconnected)
        if (!res.headersSent) {
          console.log(`[Gateway] Client disconnected for ${req.url}`);
        }
        return; // Don't send error response for aborted connections
      }

      // Log other errors
      if (err.code !== 'ECONNABORTED') {
        console.error(`[Gateway] Proxy error for ${req.url}:`, err.code || err.message);
      }

      if (!res.headersSent) {
        if (err.code === 'ECONNREFUSED') {
          res.status(503).json({
            success: false,
            message: 'Service unavailable. The service may be down or not responding.',
            error: err.message
          });
        } else if (err.code !== 'ECONNABORTED') {
          res.status(503).json({ success: false, message: 'Service unavailable', error: err.message });
        }
      }
    },
    onProxyRes: (proxyRes, req, res) => {
      // Log response
      const startTime = req._startTime || Date.now();
      const duration = Date.now() - startTime;
      console.log(`[Gateway] Response received for ${req.url}: ${proxyRes.statusCode} in ${duration}ms`);

      if (duration > 5000) {
        console.warn(`[Gateway] Slow response for ${req.url}: ${duration}ms`);
      }
    },
    onClose: (req, res, proxySocket) => {
      // Handle connection close - only log if it's unexpected
      if (req.aborted || req.destroyed) {
        // Don't log - this is normal client behavior
      }
    }
  });
};

// Auth routes - login/register don't need auth, /me does
// Path rewrite: /api/auth/* -> /*
app.post('/api/auth/login', (req, res, next) => {
  console.log(`[Gateway] Received ${req.method} ${req.url}`);
  console.log(`[Gateway] Request body:`, JSON.stringify(req.body));
  req._startTime = Date.now();
  const proxy = createProxy(process.env.AUTH_SERVICE_URL || 'http://localhost:5001', {
    '^/api/auth': '', // Remove /api/auth prefix
  });
  proxy(req, res, next);
});
app.post('/api/auth/register', (req, res, next) => {
  console.log(`[Gateway] Received ${req.method} ${req.url}`);
  console.log(`[Gateway] Request body:`, JSON.stringify(req.body));
  req._startTime = Date.now();
  const proxy = createProxy(process.env.AUTH_SERVICE_URL || 'http://localhost:5001', {
    '^/api/auth': '', // Remove /api/auth prefix
  });
  proxy(req, res, next);
});
app.get('/api/auth/me', verifyToken, createProxy(process.env.AUTH_SERVICE_URL || 'http://localhost:5001', {
  '^/api/auth': '', // Remove /api/auth prefix
}));
app.get('/api/auth/all', verifyToken, requireAdmin, createProxy(process.env.AUTH_SERVICE_URL || 'http://localhost:5001', {
  '^/api/auth': '', // Remove /api/auth prefix
}));

// Products - GET is public, POST/PUT/DELETE require auth
app.get('/api/products', createProxy(process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002'));
app.get('/api/products/:id', createProxy(process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002'));
app.post('/api/products', verifyToken, (req, res, next) => {
  console.log(`[Gateway] Received ${req.method} ${req.url}`);
  console.log(`[Gateway] Request body:`, JSON.stringify(req.body));
  req._startTime = Date.now();
  const proxy = createProxy(process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002', {
    '^/api/products': '', // Remove /api/products prefix
  });
  proxy(req, res, next);
});

app.put('/api/products/:id', verifyToken, createProxy(process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002'));
app.delete('/api/products/:id', verifyToken, createProxy(process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002'));
app.post('/api/products/decrement-stock', createProxy(process.env.PRODUCT_SERVICE_URL || 'http://localhost:5002'));
// Cart - Path rewrite: /api/cart/* -> /*
app.use('/api/cart', verifyToken, createProxy(process.env.CART_SERVICE_URL || 'http://localhost:5003', {
  '^/api/cart': '', // Remove /api/cart prefix
}));
// Orders - Path rewrite: /api/orders/* -> /*
app.use('/api/orders', verifyToken, createProxy(process.env.ORDER_SERVICE_URL || 'http://localhost:5004', {
  '^/api/orders': '', // Remove /api/orders prefix
}));
// Reviews - GET is public, POST requires auth
// Path rewrite: /api/reviews/* -> /*
app.get('/api/reviews/product/:productId', createProxy(process.env.REVIEW_SERVICE_URL || 'http://localhost:5005', {
  '^/api/reviews': '', // Remove /api/reviews prefix
}));
app.post('/api/reviews', verifyToken, createProxy(process.env.REVIEW_SERVICE_URL || 'http://localhost:5005', {
  '^/api/reviews': '', // Remove /api/reviews prefix
}));
// Admin - Path rewrite: /api/admin/* -> /*
app.use('/api/admin', verifyToken, requireAdmin, createProxy(process.env.ADMIN_SERVICE_URL || 'http://localhost:5006', {
  '^/api/admin': '', // Remove /api/admin prefix
}));
// Notify - Path rewrite: /api/notify/* -> /*
app.use('/api/notify', verifyToken, createProxy(process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:5007', {
  '^/api/notify': '', // Remove /api/notify prefix
}));

// Health check
app.get('/health', (req, res) => {
  res.json({ success: true, message: 'Gateway is running' });
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  console.log(`Gateway running on port ${PORT}`);
});

