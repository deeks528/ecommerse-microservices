# Fix Prisma Client Issue

The error "Cannot read properties of undefined (reading 'findUnique')" means the Prisma client hasn't been generated.

## Quick Fix

Run these commands in the `auth-service` directory:

```bash
cd auth-service
npx prisma generate
```

If that doesn't work, try:

```bash
cd auth-service
npx prisma generate --schema=./prisma/schema.prisma
```

## Full Setup (if database not set up)

1. **Generate Prisma Client:**
   ```bash
   cd auth-service
   npx prisma generate
   ```

2. **Run Migrations (if database is set up):**
   ```bash
   npx prisma migrate dev --name init
   ```

3. **Or just push schema (if you want to sync without migrations):**
   ```bash
   npx prisma db push
   ```

## Verify

After running `npx prisma generate`, you should see:
- A `node_modules/.prisma/client` directory created
- No errors about missing Prisma client

Then restart the service:
```bash
npm run dev
```

