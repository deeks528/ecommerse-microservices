# LocalMart Setup Guide

## Prerequisites
- Node.js (v18 or higher)
- PostgreSQL database (or Neon account)
- npm or yarn

## Environment Variables

Create `.env` files in each service directory with the following:

### Gateway (`gateway/.env`)
```
PORT=5000
JWT_SECRET=your-secret-key-change-in-production
AUTH_SERVICE_URL=http://localhost:5001
PRODUCT_SERVICE_URL=http://localhost:5002
CART_SERVICE_URL=http://localhost:4003
ORDER_SERVICE_URL=http://localhost:5004
REVIEW_SERVICE_URL=http://localhost:5005
ADMIN_SERVICE_URL=http://localhost:5006
NOTIFICATION_SERVICE_URL=http://localhost:5007
```

### Auth Service (`auth-service/.env`)
```
PORT=5001
DATABASE_URL=postgresql://user:password@localhost:5432/localmart_auth
JWT_SECRET=your-secret-key-change-in-production
```

### Product Service (`product-service/.env`)
```
PORT=5002
DATABASE_URL=postgresql://user:password@localhost:5432/localmart_products
```

### Cart Service (`cart-service/.env`)
```
PORT=4003
DATABASE_URL=postgresql://user:password@localhost:5432/localmart_cart
```

### Order Service (`order-service/.env`)
```
PORT=5004
DATABASE_URL=postgresql://user:password@localhost:5432/localmart_orders
PRODUCT_SERVICE_URL=http://localhost:5002
CART_SERVICE_URL=http://localhost:4003
NOTIFICATION_SERVICE_URL=http://localhost:5007
```

### Review Service (`review-service/.env`)
```
PORT=5005
DATABASE_URL=postgresql://user:password@localhost:5432/localmart_reviews
```

### Admin Service (`admin-service/.env`)
```
PORT=5006
AUTH_SERVICE_URL=http://localhost:5001
PRODUCT_SERVICE_URL=http://localhost:5002
ORDER_SERVICE_URL=http://localhost:5004
```

### Notification Service (`notification-service/.env`)
```
PORT=5007
```

### Frontend (`frontend/.env`)
```
REACT_APP_API_URL=http://localhost:5000
```

## Installation Steps

1. **Install root dependencies:**
```bash
npm install
```

2. **Install all service dependencies:**
```bash
npm run install:all
```

3. **Set up databases and run Prisma migrations:**
```bash
# Auth service
cd auth-service
npx prisma generate
npx prisma migrate dev --name init
cd ..

# Product service
cd product-service
npx prisma generate
npx prisma migrate dev --name init
cd ..

# Cart service
cd cart-service
npx prisma generate
npx prisma migrate dev --name init
cd ..

# Order service
cd order-service
npx prisma generate
npx prisma migrate dev --name init
cd ..

# Review service
cd review-service
npx prisma generate
npx prisma migrate dev --name init
cd ..
```

4. **Start all backend services:**
```bash
npm run dev
```

5. **Start frontend (in a new terminal):**
```bash
cd frontend
npm start
```

## Service Ports

- Gateway: 5000
- Auth Service: 5001
- Product Service: 5002
- Cart Service: 4003
- Order Service: 5004
- Review Service: 5005
- Admin Service: 5006
- Notification Service: 5007
- Frontend: 3000 (default)

## Testing the System

1. **Register a user:**
   - Go to http://localhost:3000/register
   - Create an account (choose ADMIN role for admin access)

2. **Login:**
   - Go to http://localhost:3000/login

3. **Browse products:**
   - Products are publicly viewable on the home page

4. **Add to cart:**
   - Click on a product to view details
   - Add items to cart (requires login)

5. **Place order:**
   - Go to cart page
   - Proceed to checkout
   - Fill in address and place order

6. **Admin features:**
   - Login as ADMIN user
   - Go to /admin dashboard
   - View stats, manage products, update order statuses

## API Endpoints

All API calls go through the gateway at `http://localhost:5000/api`

### Public Endpoints
- `GET /api/products` - List products
- `GET /api/products/:id` - Get product details
- `GET /api/reviews/product/:productId` - Get reviews
- `POST /api/auth/register` - Register
- `POST /api/auth/login` - Login

### Protected Endpoints (require JWT token)
- `GET /api/auth/me` - Get current user
- `GET /api/cart` - Get cart
- `POST /api/cart` - Add to cart
- `PUT /api/cart/:id` - Update cart item
- `DELETE /api/cart/:id` - Remove from cart
- `DELETE /api/cart` - Clear cart
- `GET /api/orders` - List orders
- `POST /api/orders` - Create order
- `POST /api/reviews` - Add review

### Admin Only Endpoints
- `GET /api/admin/stats` - Get dashboard stats
- `GET /api/auth/all` - Get all users
- `POST /api/products` - Create product
- `PUT /api/products/:id` - Update product
- `DELETE /api/products/:id` - Delete product
- `PATCH /api/orders/:id/status` - Update order status

## Notes

- All services use the same JWT_SECRET for token verification
- User info (userId, role) is forwarded to services via headers (x-user-id, x-user-role)
- Products can be viewed without authentication
- Cart and orders require authentication
- Admin endpoints require ADMIN role

