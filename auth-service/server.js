import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '.env'), override: true });

const app = express();

// Initialize Prisma Client
let prisma;
try {
  prisma = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });
  
  // Verify Prisma client is properly initialized
  if (!prisma) {
    console.error('[Auth] ERROR: Prisma client is null. Run: npx prisma generate');
    process.exit(1);
  }
  
  // Check if user model exists (Prisma client generated)
  if (typeof prisma.user === 'undefined') {
    console.error('[Auth] ERROR: Prisma client not properly generated.');
    console.error('[Auth] The user model is not available. Run: npx prisma generate');
    process.exit(1);
  }
} catch (error) {
  console.error('[Auth] ERROR: Failed to initialize Prisma client:', error.message);
  console.error('[Auth] Make sure you have run: npx prisma generate');
  process.exit(1);
}

const PORT = process.env.PORT || 5001;
const JWT_SECRET = process.env.JWT_SECRET || 'secret';

console.log(`[Auth] Loading .env from: ${join(__dirname, '.env')}`);
console.log(`[Auth] PORT from env: ${process.env.PORT || 'not set'}, using: ${PORT}`);
console.log(`[Auth] DATABASE_URL: ${process.env.DATABASE_URL ? 'set' : 'NOT SET - database operations will fail'}`);

// Test database connection on startup
if (process.env.DATABASE_URL) {
  // Test Prisma client first
  if (prisma && prisma.user) {
    console.log('[Auth] Prisma client initialized - user model available');
  } else {
    console.error('[Auth] CRITICAL: Prisma client user model not available');
    console.error('[Auth] Run: cd auth-service && npx prisma generate');
  }
  
  prisma.$connect()
    .then(() => {
      console.log('[Auth] Database connection successful');
    })
    .catch((err) => {
      console.error('[Auth] Database connection failed:', err.message);
      console.error('[Auth] Service will start but database operations will fail');
      console.error('[Auth] Make sure:');
      console.error('[Auth]   1. Database is running and accessible');
      console.error('[Auth]   2. DATABASE_URL is correct');
      console.error('[Auth]   3. You have run: npx prisma migrate dev');
    });
} else {
  console.warn('[Auth] DATABASE_URL not set - database operations will fail');
}

// Body parser with better error handling
app.use(express.json({ 
  limit: '10mb',
  verify: (req, res, buf, encoding) => {
    // Store raw body for debugging
    req.rawBody = buf.toString(encoding || 'utf8');
  }
}));

// Handle request timeouts
app.use((req, res, next) => {
  req.setTimeout(25000, () => {
    if (!res.headersSent) {
      res.status(408).json({ success: false, message: 'Request timeout' });
    }
  });
  
  // Handle client disconnect gracefully
  req.on('aborted', () => {
    console.log('[Auth] Request aborted by client');
  });
  
  req.on('close', () => {
    if (!res.headersSent) {
      console.log('[Auth] Client disconnected before response');
    }
  });
  
  next();
});

// Register
app.post('/register', async (req, res) => {
  const startTime = Date.now();
  console.log('[Auth] Register request received');
  
  // Handle client disconnect
  req.on('close', () => {
    if (!res.headersSent) {
      console.warn('[Auth] Client disconnected before response');
    }
  });

  // Prevent response if request is aborted
  if (req.aborted || req.destroyed) {
    return;
  }
  
  try {
    const { email, password, fullName, role } = req.body;

    if (!email || !password || !fullName) {
      if (!res.headersSent) {
        return res.status(400).json({ success: false, message: 'Missing required fields' });
      }
      return;
    }

    if (!process.env.DATABASE_URL) {
      if (!res.headersSent) {
        return res.status(503).json({ 
          success: false, 
          message: 'Database not configured. Please set DATABASE_URL in .env file' 
        });
      }
      return;
    }

    console.log('[Auth] Checking for existing user...');
    let existingUser;
    try {
      // Use a proper timeout wrapper
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Database query timeout after 10 seconds')), 10000);
      });
      
      existingUser = await Promise.race([
        prisma.user.findUnique({ where: { email } }),
        timeoutPromise
      ]);
    } catch (dbError) {
      if (res.headersSent) return;
      console.error('[Auth] Database query error:', dbError.message);
      
      // Check if it's a timeout or connection error
      if (dbError.message.includes('timeout') || dbError.code === 'P1001' || dbError.code === 'P1002') {
        return res.status(503).json({ 
          success: false, 
          message: 'Database connection timeout. Please check your database is running and accessible.',
          error: dbError.message 
        });
      }
      
      return res.status(503).json({ 
        success: false, 
        message: 'Database error. Please check your database connection.',
        error: dbError.message 
      });
    }

    if (existingUser) {
      if (!res.headersSent) {
        return res.status(400).json({ success: false, message: 'User already exists' });
      }
      return;
    }

    console.log('[Auth] Hashing password...');
    const passwordHash = await bcrypt.hash(password, 10);
    const userRole = role === 'ADMIN' ? 'ADMIN' : 'BUYER';

    console.log('[Auth] Creating user...');
    let user;
    try {
      // Use a proper timeout wrapper
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Database query timeout after 10 seconds')), 10000);
      });
      
      user = await Promise.race([
        prisma.user.create({
          data: {
            email,
            passwordHash,
            fullName,
            role: userRole,
          },
          select: { id: true, email: true, fullName: true, role: true, createdAt: true },
        }),
        timeoutPromise
      ]);
    } catch (dbError) {
      if (res.headersSent) return;
      console.error('[Auth] Database create error:', dbError.message);
      
      // Check if it's a timeout or connection error
      if (dbError.message.includes('timeout') || dbError.code === 'P1001' || dbError.code === 'P1002') {
        return res.status(503).json({ 
          success: false, 
          message: 'Database connection timeout. Please check your database is running and accessible.',
          error: dbError.message 
        });
      }
      
      // Check for unique constraint violation (user already exists - race condition)
      if (dbError.code === 'P2002') {
        return res.status(400).json({ 
          success: false, 
          message: 'User already exists' 
        });
      }
      
      return res.status(503).json({ 
        success: false, 
        message: 'Database error. Please check your database connection.',
        error: dbError.message 
      });
    }

    const token = jwt.sign({ userId: user.id, email: user.email, role: user.role }, JWT_SECRET, {
      expiresIn: '7d',
    });

    const duration = Date.now() - startTime;
    console.log(`[Auth] Registration successful in ${duration}ms`);

    if (!res.headersSent) {
      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: { user, token },
      });
    }
  } catch (error) {
    const duration = Date.now() - startTime;
    console.error(`[Auth] Register error after ${duration}ms:`, error);
    
    if (res.headersSent) {
      return;
    }
    
    if (error.message.includes('timeout') || error.code === 'P1001') {
      return res.status(503).json({ 
        success: false, 
        message: 'Database connection timeout. Please check your DATABASE_URL and ensure the database is accessible.',
        error: error.message 
      });
    }
    
    res.status(500).json({ 
      success: false, 
      message: 'Registration failed', 
      error: error.message 
    });
  }
});

// Login
app.post('/login', async (req, res) => {
  const startTime = Date.now();
  console.log('[Auth] Login request received');
  
  // Handle client disconnect
  req.on('close', () => {
    if (!res.headersSent) {
      console.log('[Auth] Client disconnected during login');
    }
  });

  // Prevent response if request is aborted
  if (req.aborted || req.destroyed) {
    return;
  }

  try {
    const { email, password } = req.body;

    if (!email || !password) {
      if (!res.headersSent) {
        return res.status(400).json({ success: false, message: 'Email and password required' });
      }
      return;
    }

    if (!process.env.DATABASE_URL) {
      if (!res.headersSent) {
        return res.status(503).json({ 
          success: false, 
          message: 'Database not configured. Please set DATABASE_URL in .env file' 
        });
      }
      return;
    }

    let user;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Database query timeout after 10 seconds')), 10000);
      });
      
      user = await Promise.race([
        prisma.user.findUnique({ where: { email } }),
        timeoutPromise
      ]);
    } catch (dbError) {
      if (res.headersSent) return;
      console.error('[Auth] Database query error:', dbError.message);
      
      if (dbError.message.includes('timeout') || dbError.code === 'P1001' || dbError.code === 'P1002') {
        return res.status(503).json({ 
          success: false, 
          message: 'Database connection timeout. Please check your database is running and accessible.',
          error: dbError.message 
        });
      }
      
      return res.status(503).json({ 
        success: false, 
        message: 'Database error. Please check your database connection.',
        error: dbError.message 
      });
    }

    if (!user) {
      if (!res.headersSent) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }
      return;
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      if (!res.headersSent) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }
      return;
    }

    const token = jwt.sign({ userId: user.id, email: user.email, role: user.role }, JWT_SECRET, {
      expiresIn: '7d',
    });

    const duration = Date.now() - startTime;
    console.log(`[Auth] Login successful in ${duration}ms`);

    if (!res.headersSent) {
      res.json({
        success: true,
        message: 'Login successful',
        data: {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
          },
          token,
        },
      });
    }
  } catch (error) {
    const duration = Date.now() - startTime;
    console.error(`[Auth] Login error after ${duration}ms:`, error.message);
    
    if (res.headersSent) {
      return;
    }
    
    res.status(500).json({ success: false, message: 'Login failed', error: error.message });
  }
});

// Get current user
app.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, JWT_SECRET);

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, fullName: true, role: true, createdAt: true },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({ success: true, data: user });
  } catch (error) {
    console.error('Me error:', error);
    res.status(401).json({ success: false, message: 'Invalid token', error: error.message });
  }
});

// Get all users (Admin only)
app.get('/all', async (req, res) => {
  try {
    const role = req.headers['x-user-role'];
    if (role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Admin access required' });
    }

    const users = await prisma.user.findMany({
      select: { id: true, email: true, fullName: true, role: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: users });
  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch users', error: error.message });
  }
});

// Error middleware
app.use((err, req, res, next) => {
  // Don't log or respond to aborted requests
  if (err.code === 'ECONNABORTED' || err.type === 'request.aborted') {
    console.log('[Auth] Request aborted - ignoring error');
    return;
  }
  
  console.error('[Auth] Error:', err.message || err);
  if (!res.headersSent) {
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ success: false, message: 'Invalid JSON in request body' });
    } else if (err.code === 'ECONNRESET') {
      // Connection reset, client likely disconnected
      console.warn('[Auth] Connection reset by client');
    } else {
      res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
    }
  }
});

const server = app.listen(PORT, () => {
  console.log(`Auth service running on port ${PORT}`);
});

// Set server timeout
server.timeout = 30000; // 30 seconds
server.keepAliveTimeout = 65000; // 65 seconds
server.headersTimeout = 66000; // 66 seconds

