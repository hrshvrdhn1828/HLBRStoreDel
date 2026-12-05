/**
 * In-memory stand-in for DynamoDB, used only when DEV_MODE=true (see src/lib/dev-mode.ts).
 * Lets the app run end-to-end on a laptop with no AWS account. Data resets on server restart.
 */
import bcrypt from 'bcryptjs';
import { DEV_RIDER, DEV_RIDER_2 } from '@/lib/dev-mode';
import { MAX_PASSCODE_ATTEMPTS } from '@/lib/constants';
import type { Order, OrderStatus, Rider } from '@/types';

const seedRiders = () => new Map<string, Rider>([
  [
    DEV_RIDER.employeeId,
    {
      employeeId: DEV_RIDER.employeeId,
      passwordHash: bcrypt.hashSync(DEV_RIDER.password, 10),
      name: DEV_RIDER.name,
      storeId: DEV_RIDER.storeId,
      createdAt: new Date().toISOString(),
    },
  ],
  [
    DEV_RIDER_2.employeeId,
    {
      employeeId: DEV_RIDER_2.employeeId,
      passwordHash: bcrypt.hashSync(DEV_RIDER.password, 10),
      name: DEV_RIDER_2.name,
      storeId: DEV_RIDER_2.storeId,
      createdAt: new Date().toISOString(),
    },
  ],
]);

const minutesAgo = (m: number) => new Date(Date.now() - 1000 * 60 * m).toISOString();

const seedOrders = () => new Map<string, Order>(
  (
    [
      {
        orderId: 'dev-order-1',
        storeId: 'UPLKO0001',
        orderNumber: 'UPLKO0001081026001',
        mobileNumber: '919876543210',
        customerName: 'Priya',
        items: [{ productId: 'p1', name: 'Masala Chai', price: 20, qty: 2 }],
        floor: '3rd Floor',
        unitNo: 'Acme Corp, Unit 402',
        itemsTotal: 40,
        deliveryFee: 0,
        orderTotal: 40,
        status: 'dispatched',
        dispatchedAt: minutesAgo(3),
        assignedTo: DEV_RIDER.employeeId,
        deliveryPasscode: '4821',
        createdAt: minutesAgo(30),
      },
      {
        orderId: 'dev-order-2',
        storeId: 'UPLKO0001',
        orderNumber: 'UPLKO0001081026002',
        mobileNumber: '919876543211',
        customerName: 'Rahul',
        items: [{ productId: 'p3', name: 'Veg Sandwich', price: 60, qty: 1 }],
        floor: '5th Floor',
        unitNo: '501',
        itemsTotal: 60,
        deliveryFee: 5,
        orderTotal: 65,
        status: 'dispatched',
        assignedTo: DEV_RIDER_2.employeeId, // someone else's order
        deliveryPasscode: '1357',
        createdAt: minutesAgo(90),
      },
      {
        orderId: 'dev-order-3',
        storeId: 'UPLKO0001',
        orderNumber: 'UPLKO0001081026003',
        mobileNumber: '919876543212',
        customerName: 'Anita',
        items: [{ productId: 'p2', name: 'Cold Coffee', price: 80, qty: 1 }],
        floor: '2nd Floor',
        unitNo: 'Unit 210',
        itemsTotal: 80,
        deliveryFee: 5,
        orderTotal: 85,
        status: 'delivered',
        deliveryPasscode: '9090',
        deliveredAt: minutesAgo(20),
        deliveredBy: DEV_RIDER.employeeId,
        createdAt: minutesAgo(120),
      },
      {
        // Dispatched before assignment existed: no assignedTo, so any executive can take it.
        orderId: 'dev-order-5',
        storeId: 'UPLKO0001',
        orderNumber: 'UPLKO0001081026004',
        mobileNumber: '919876543214',
        customerName: 'Meera',
        items: [{ productId: 'p1', name: 'Masala Chai', price: 20, qty: 3 }],
        floor: '1st Floor',
        unitNo: 'Unit 108',
        itemsTotal: 60,
        deliveryFee: 5,
        orderTotal: 65,
        status: 'dispatched',
        deliveryPasscode: '7777',
        createdAt: minutesAgo(60),
      },
      {
        orderId: 'dev-order-6',
        storeId: 'UPLKO0001',
        orderNumber: 'UPLKO0001081026005',
        mobileNumber: '919876543215',
        customerName: 'Karan',
        items: [{ productId: 'p1', name: 'Masala Chai', price: 20, qty: 1 }],
        floor: '6th Floor',
        unitNo: 'Unit 601',
        itemsTotal: 20,
        deliveryFee: 5,
        orderTotal: 25,
        status: 'delivered',
        assignedTo: DEV_RIDER_2.employeeId,
        deliveryPasscode: '3131',
        deliveredAt: minutesAgo(15),
        deliveredBy: DEV_RIDER_2.employeeId,
        createdAt: minutesAgo(100),
      },
      {
        // Not dispatched and nobody assigned — must never show up in the rider panel.
        orderId: 'dev-order-4',
        storeId: 'UPLKO0001',
        orderNumber: 'UPLKO0001081026006',
        mobileNumber: '919876543213',
        customerName: 'Vikram',
        items: [{ productId: 'p1', name: 'Masala Chai', price: 20, qty: 1 }],
        floor: '4th Floor',
        unitNo: 'Unit 305',
        itemsTotal: 20,
        deliveryFee: 5,
        orderTotal: 25,
        status: 'packed',
        deliveryPasscode: '2468',
        createdAt: minutesAgo(10),
      },
      {
        // Assigned to DEV-1 but not dispatched yet: shows as "Assigned".
        orderId: 'dev-order-7',
        storeId: 'UPLKO0001',
        orderNumber: 'UPLKO0001081026007',
        mobileNumber: '919876543217',
        customerName: 'Sana',
        items: [{ productId: 'p2', name: 'Cold Coffee', price: 80, qty: 1 }],
        floor: '7th Floor',
        unitNo: 'Unit 702',
        itemsTotal: 80,
        deliveryFee: 5,
        orderTotal: 85,
        status: 'packed',
        assignedTo: DEV_RIDER.employeeId,
        deliveryPasscode: '6262',
        createdAt: minutesAgo(8),
      },
      {
        // Another store's dispatched order, assigned to nobody: must never show up or be deliverable here.
        orderId: 'dev-order-other-store',
        storeId: 'UPLKO0002',
        orderNumber: 'UPLKO0002081026001',
        mobileNumber: '919876543216',
        customerName: 'Other Store Customer',
        items: [{ productId: 'p1', name: 'Masala Chai', price: 20, qty: 1 }],
        floor: '1st Floor',
        unitNo: '101',
        itemsTotal: 20,
        deliveryFee: 0,
        orderTotal: 20,
        status: 'dispatched',
        deliveryPasscode: '5555',
        createdAt: minutesAgo(5),
      },
    ] satisfies Order[]
  ).map((order) => [order.orderId, order])
);

// Next dev/Turbopack can load this module once per bundle (pages vs. route handlers), each with
// its own copy of the Maps. Parking the state on globalThis keeps them all looking at the same data.
const globalForMock = globalThis as unknown as {
  __hlbrDelMock?: { riders: Map<string, Rider>; orders: Map<string, Order> };
};
const state = (globalForMock.__hlbrDelMock ??= { riders: seedRiders(), orders: seedOrders() });
const { riders, orders } = state;

export const mockStore = {
  getRider(employeeId: string): Rider | null {
    return riders.get(employeeId) ?? null;
  },

  listOrdersByStatus(storeId: string, statuses: OrderStatus[]): Order[] {
    return [...orders.values()]
      .filter((o) => o.storeId === storeId && statuses.includes(o.status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  listOrdersSince(storeId: string, since: string): Order[] {
    return [...orders.values()].filter((o) => o.storeId === storeId && o.createdAt >= since);
  },

  saveReturn(orderId: string, rev: number, next: NonNullable<Order['parcelReturn']>): boolean {
    const order = orders.get(orderId);
    if (order?.parcelReturn?.rev !== rev || order.parcelReturn.received) return false;
    orders.set(orderId, { ...order, parcelReturn: next });
    return true;
  },

  getOrder(orderId: string): Order | null {
    return orders.get(orderId) ?? null;
  },

  consumePasscodeAttempt(orderId: string): boolean {
    const order = orders.get(orderId);
    if (!order) return false;
    const used = order.passcodeAttempts ?? 0;
    if (used >= MAX_PASSCODE_ATTEMPTS) return false;
    orders.set(orderId, { ...order, passcodeAttempts: used + 1 });
    return true;
  },

  recordPayment(orderId: string, payments: Order['payments']): boolean {
    const order = orders.get(orderId);
    if (!order || order.payments?.paymentStatus === 'paid') return false;
    orders.set(orderId, { ...order, payments });
    return true;
  },

  markArrived(orderId: string, riderId: string, photoKey: string, at: string, seconds?: number): boolean {
    const order = orders.get(orderId);
    if (!order || order.status !== 'dispatched' || order.arrivedAt) return false;
    orders.set(orderId, { ...order, arrivedAt: at, arrivedBy: riderId, arrivalPhotoKey: photoKey, deliverySeconds: seconds, passRequest: undefined });
    return true;
  },

  requestPass(orderId: string, asked: NonNullable<Order['passRequest']>): boolean {
    const order = orders.get(orderId);
    if (!order || order.status !== 'dispatched' || order.assignedTo !== asked.from || order.arrivedAt || order.passRequest) return false;
    orders.set(orderId, { ...order, passRequest: asked });
    return true;
  },

  markHandover(orderId: string, handover: { at: string; photoKey: string }): boolean {
    const order = orders.get(orderId);
    if (!order?.passRequest || order.passRequest.handover || order.arrivedAt) return false;
    orders.set(orderId, { ...order, passRequest: { ...order.passRequest, handover } });
    return true;
  },

  clearPassRequest(orderId: string): boolean {
    const order = orders.get(orderId);
    if (!order?.passRequest) return false;
    orders.set(orderId, { ...order, passRequest: undefined });
    return true;
  },

  acceptPass(orderId: string, pass: NonNullable<Order['passes']>[number], onward?: Order['passRequest']): boolean {
    const order = orders.get(orderId);
    if (!order?.passRequest || order.status !== 'dispatched' || order.assignedTo !== pass.from || order.arrivedAt) return false;
    orders.set(orderId, { ...order, assignedTo: pass.to, passes: [...(order.passes ?? []), pass], passRequest: onward });
    return true;
  },

  setDoorFlag(orderId: string, riderId: string, flagged: boolean): boolean {
    const order = orders.get(orderId);
    if (!order || order.status !== 'dispatched' || !order.arrivedAt || order.issue || (order.assignedTo && order.assignedTo !== riderId)) return false;
    orders.set(orderId, { ...order, doorFlag: flagged ? { by: riderId, at: new Date().toISOString() } : undefined });
    return true;
  },

  markDelivered(orderId: string, riderId: string): boolean {
    const order = orders.get(orderId);
    if (!order || order.status !== 'dispatched' || order.issue?.state === 'replace') return false;
    orders.set(orderId, {
      ...order,
      issue: order.issue?.state === 'replacing' ? { ...order.issue, state: 'replaced' } : order.issue,
      doorFlag: undefined,
      status: 'delivered',
      passRequest: undefined,
      deliveredAt: new Date().toISOString(),
      deliveredBy: riderId,
    });
    return true;
  },
};
