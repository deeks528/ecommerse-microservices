# LocalMart - Microservices E-commerce Prototype

## Architecture

- **Gateway** (5000): API gateway with JWT auth and routing
- **Auth Service** (5001): User authentication and authorization
- **Product Service** (5002): Product management
- **Cart Service** (4003): Shopping cart operations
- **Order Service** (5004): Order management
- **Review Service** (5005): Product reviews
- **Admin Service** (5006): Admin dashboard stats
- **Notification Service** (5007): Notifications
- **Frontend**: React + Tailwind UI

## Setup

1. Install dependencies:
```bash
npm run install:all
```

2. Set up environment variables in each service's `.env` file

3. Run Prisma migrations:
```bash
cd auth-service && npx prisma migrate dev
cd ../product-service && npx prisma migrate dev
cd ../cart-service && npx prisma migrate dev
cd ../order-service && npx prisma migrate dev
cd ../review-service && npx prisma migrate dev
```

4. Start all services:
```bash
npm run dev
```

5. Start frontend (in separate terminal):
```bash
cd frontend && npm start
```

## Environment Variables

Each service needs a `.env` file with:
- `PORT`: Service port
- `DATABASE_URL`: PostgreSQL connection string (Neon-compatible)
- `JWT_SECRET`: JWT secret key (same across all services)

