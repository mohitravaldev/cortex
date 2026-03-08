import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('🌱 Seeding database...');

  const SALT_ROUNDS = 10;

  // ─── Users ─────────────────────────────────────────────────────────────────
  const [alice, bob, carol] = await Promise.all([
    prisma.user.upsert({
      where: { email: 'alice@example.com' },
      update: {},
      create: {
        email: 'alice@example.com',
        passwordHash: await bcrypt.hash('Password123!', SALT_ROUNDS),
      },
    }),
    prisma.user.upsert({
      where: { email: 'bob@example.com' },
      update: {},
      create: {
        email: 'bob@example.com',
        passwordHash: await bcrypt.hash('Password123!', SALT_ROUNDS),
      },
    }),
    prisma.user.upsert({
      where: { email: 'carol@example.com' },
      update: {},
      create: {
        email: 'carol@example.com',
        passwordHash: await bcrypt.hash('Password123!', SALT_ROUNDS),
      },
    }),
  ]);

  console.log(`✅ Created users: ${alice.email}, ${bob.email}, ${carol.email}`);

  // ─── Notes ─────────────────────────────────────────────────────────────────
  const notesData = [
    {
      userId: alice.id,
      title: 'Q1 Sales Strategy',
      body: 'Focus on enterprise clients this quarter. Key targets include Acme Corp and Globex. Increase outreach by 30% and leverage referral program.',
      syncedAt: new Date(),
    },
    {
      userId: alice.id,
      title: 'Inventory Checklist',
      body: 'Monthly inventory audit items: Check stock levels for SKU-001 to SKU-100. Flag items below reorder threshold. Update spreadsheet by EOD Friday.',
      syncedAt: new Date(),
    },
    {
      userId: alice.id,
      title: 'Customer Feedback — March',
      body: 'Customer Jane Doe reported delay in delivery. Customer Mark Smith praised packaging quality. Average satisfaction score: 4.2 / 5.',
      syncedAt: new Date(),
    },
    {
      userId: bob.id,
      title: 'Product Launch Notes',
      body: 'Launch date confirmed: April 15. Marketing budget: $50,000. Target demographics: 25-40 urban professionals. Channel mix: 40% digital, 30% social, 30% print.',
      syncedAt: new Date(),
    },
    {
      userId: bob.id,
      title: 'Vendor Contract — Supplier A',
      body: 'Contract renewed for 12 months at $1,200/mo. Payment terms: Net-30. Escalation clause: 3% annual increase. Contact: vendor@supplierA.com.',
      syncedAt: null,
    },
    {
      userId: bob.id,
      title: 'Team OKRs H1 2024',
      body: 'Objective: Improve customer retention by 20%. KR1: Reduce churn to <5%. KR2: Launch loyalty program by March. KR3: NPS score above 60.',
      syncedAt: new Date(),
    },
    {
      userId: carol.id,
      title: 'Store Layout Plan',
      body: 'Proposed changes: Move electronics to front-left. Expand snacks aisle by 2 metres. Add self-checkout kiosks near entrance. Pilot in Store #4.',
      syncedAt: new Date(),
    },
    {
      userId: carol.id,
      title: 'Weekly Meeting Minutes — Week 12',
      body: 'Attendees: Carol, Dan, Eva. Topics: Budget review, HR update, IT infrastructure. Action: Dan to submit revised budget by Thursday.',
      syncedAt: new Date(),
    },
    {
      userId: carol.id,
      title: 'Expense Report Template',
      body: 'Fields required: Date, Category (Travel/Meals/Equipment), Amount, Receipt attached (Y/N), Approver. Submit via expense portal by last day of month.',
      syncedAt: null,
    },
    {
      userId: alice.id,
      title: 'Training Schedule — New Hires',
      body: 'Week 1: Onboarding & compliance. Week 2: Product training. Week 3: Shadowing senior staff. Week 4: Solo tasks with check-ins. Final assessment on Day 30.',
      syncedAt: new Date(),
    },
  ];

  await prisma.note.createMany({ data: notesData, skipDuplicates: true });
  console.log(`✅ Created ${notesData.length} notes`);

  // ─── POS Records ───────────────────────────────────────────────────────────
  const posData = [
    {
      userId: alice.id,
      rawText:
        'Receipt #1042 | Date: 2024-03-01 | Items: Milk x2 $3.50, Bread $2.00, Eggs $4.75 | Subtotal: $10.25 | Tax: $0.82 | Total: $11.07 | Payment: Card',
      parsedJson: {
        receiptNumber: '1042',
        date: '2024-03-01',
        items: [
          { name: 'Milk', qty: 2, price: 1.75 },
          { name: 'Bread', qty: 1, price: 2.0 },
          { name: 'Eggs', qty: 1, price: 4.75 },
        ],
        subtotal: 10.25,
        tax: 0.82,
        total: 11.07,
        paymentMethod: 'Card',
      },
    },
    {
      userId: alice.id,
      rawText:
        'Invoice #INV-2024-0055 | Vendor: Office Supplies Ltd | Items: A4 Paper 5 reams @ $8.00, Pens 20-pack @ $6.50 | Total: $46.50 | Due: 2024-03-31',
      parsedJson: {
        invoiceNumber: 'INV-2024-0055',
        vendor: 'Office Supplies Ltd',
        items: [
          { name: 'A4 Paper', qty: 5, unitPrice: 8.0 },
          { name: 'Pens 20-pack', qty: 1, unitPrice: 6.5 },
        ],
        total: 46.5,
        dueDate: '2024-03-31',
      },
    },
    {
      userId: bob.id,
      rawText:
        'POS Sale #S-8821 | Store: Main St Branch | Date: 2024-03-05 | Cashier: Tom | Item: Widget Pro x3 @ $29.99 | Discount: 10% | Total: $80.97',
      parsedJson: {
        saleNumber: 'S-8821',
        store: 'Main St Branch',
        date: '2024-03-05',
        cashier: 'Tom',
        items: [{ name: 'Widget Pro', qty: 3, unitPrice: 29.99 }],
        discount: 0.1,
        total: 80.97,
      },
    },
    {
      userId: bob.id,
      rawText:
        'Refund Receipt #R-441 | Original Sale: S-8800 | Date: 2024-03-07 | Reason: Defective | Refunded: $29.99 | Method: Store Credit',
      parsedJson: {
        refundNumber: 'R-441',
        originalSale: 'S-8800',
        date: '2024-03-07',
        reason: 'Defective',
        refundAmount: 29.99,
        method: 'Store Credit',
      },
    },
    {
      userId: carol.id,
      rawText:
        'Daily Sales Summary | Store: Downtown | Date: 2024-03-10 | Transactions: 142 | Gross Sales: $4,820.50 | Returns: $310.00 | Net: $4,510.50 | Top SKU: SKU-042',
      parsedJson: {
        store: 'Downtown',
        date: '2024-03-10',
        transactions: 142,
        grossSales: 4820.5,
        returns: 310.0,
        netSales: 4510.5,
        topSku: 'SKU-042',
      },
    },
  ];

  await prisma.posRecord.createMany({ data: posData, skipDuplicates: true });
  console.log(`✅ Created ${posData.length} POS records`);

  console.log('🎉 Seed complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
