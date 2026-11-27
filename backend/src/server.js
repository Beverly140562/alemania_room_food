import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { randomBytes } from 'node:crypto';
import { supabase } from './supabase.js';
import { requireAuth, allowRoles } from './middleware.js';

/* =========================================================
   APP SETUP
========================================================= */
const app = express();

app.use(helmet());

const allowedOrigins = [
  'http://localhost:5173',
  'https://alemania-room-food.vercel.app',
];

app.use(cors({
  origin: allowedOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '200kb' }));
app.use(morgan('dev'));

const api = express.Router();

/* =========================================================
   HELPERS
========================================================= */
const asyncRoute = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const fail = (res, error, status = 400) =>
  res.status(status).json({ error: error?.message || String(error) });

const audit = async (actor, action, entityType, entityId, metadata = {}) => {
  await supabase.from('audit_logs').insert({
    actor_id: actor?.id || null,
    action,
    entity_type: entityType,
    entity_id: entityId || null,
    metadata,
  });
};

// Hotel runs on Philippine time (UTC+8, no daylight saving).
// Using UTC day boundaries would put orders from 12:00-8:00 AM on the wrong day.
const HOTEL_TZ = 'Asia/Manila';
const HOTEL_OFFSET = '+08:00';
const hotelToday = () => new Date().toLocaleDateString('en-CA', { timeZone: HOTEL_TZ });

const allowedStaffRoles = ['admin', 'manager', 'kitchen', 'room_service', 'cashier'];
const kitchenRoles = ['kitchen', 'admin', 'manager'];

/* =========================================================
   HEALTH
========================================================= */
api.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'alemania-food-api' });
});

/* =========================================================
   PUBLIC MENU
========================================================= */
api.get('/menu', asyncRoute(async (_req, res) => {
  const { data: categories, error } = await supabase
    .from('categories')
    .select('id,name,description,sort_order')
    .eq('is_active', true)
    .order('sort_order');
  if (error) return fail(res, error, 500);

  const { data: items, error: itemsError } = await supabase
    .from('menu_items')
    .select('id,category_id,name,description,price,image_url,is_available')
    .eq('is_active', true)
    .eq('is_available', true)
    .order('name');
  if (itemsError) return fail(res, itemsError, 500);

  res.json({ categories, items });
}));

api.get('/menu/:itemId', asyncRoute(async (req, res) => {
  const { data, error } = await supabase
    .from('menu_items')
    .select('*')
    .eq('id', req.params.itemId)
    .eq('is_active', true)
    .maybeSingle();
  if (error) return fail(res, error, 500);
  if (!data) return res.status(404).json({ error: 'Menu item not found' });
  res.json(data);
}));

/* =========================================================
   GUEST ORDERS
   The database function computes totals from trusted current prices.
========================================================= */
api.post('/orders', asyncRoute(async (req, res) => {
  const { guest_name, room_number, delivery_location, special_instructions, items } = req.body || {};

  if (!guest_name?.trim() || (!room_number?.trim() && !delivery_location?.trim())) {
    return res.status(400).json({
      error: 'Guest name and room number or approved delivery location are required.',
    });
  }

  if (!Array.isArray(items) || items.length < 1 || items.length > 30) {
    return res.status(400).json({ error: 'Select between 1 and 30 menu items.' });
  }

  const safeItems = items.map(i => ({
    menu_item_id: i.menu_item_id,
    quantity: Number(i.quantity),
    item_notes: String(i.item_notes || '').slice(0, 500),
  }));

  if (safeItems.some(i => !i.menu_item_id || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 20)) {
    return res.status(400).json({ error: 'Each quantity must be a whole number between 1 and 20.' });
  }

  const reference = randomBytes(9).toString('hex').toUpperCase();

  const { data, error } = await supabase.rpc('create_food_order', {
    p_order_reference: reference,
    p_guest_name: guest_name.trim().slice(0, 120),
    p_room_number: room_number?.trim().slice(0, 30) || null,
    p_delivery_location: delivery_location?.trim().slice(0, 160) || null,
    p_special_instructions: special_instructions?.trim().slice(0, 1000) || null,
    p_items: safeItems,
  });
  if (error) return fail(res, error);

  res.status(201).json({
    message: 'Order submitted. Payment is cash on delivery/collection.',
    order: data,
  });
}));

// Track latest order by room number + guest name.
// Must stay ABOVE /orders/:reference so "track" is not read as a reference.
api.get('/orders/track', asyncRoute(async (req, res) => {
  const roomNumber = String(req.query.room_number || '').trim();
  const name = String(req.query.guest_name || '').trim();

  if (!roomNumber) {
    return res.status(400).json({ error: 'Please enter your room number.' });
  }
  if (name.length < 2) {
    return res.status(400).json({ error: 'Please enter the guest name used when ordering.' });
  }

  const { data, error } = await supabase
    .from('orders')
    .select(`
      order_reference,
      guest_name,
      room_number,
      kitchen_status,
      payment_status,
      total,
      created_at,
      delivery_location
    `)
    .eq('room_number', roomNumber)
    .ilike('guest_name', name)
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) return fail(res, error, 500);
  if (!data || data.length === 0) {
    return res.status(404).json({ error: 'No order found for that room number and guest name.' });
  }

  res.json(data[0]);
}));

// Guest lookup: unguessable reference + guest name; returns limited details.
api.get('/orders/:reference', asyncRoute(async (req, res) => {
  const name = String(req.query.guest_name || '').trim();
  if (name.length < 2) {
    return res.status(400).json({ error: 'Enter the guest name used for the order.' });
  }

  const { data, error } = await supabase
    .from('orders')
    .select('order_reference,guest_name,kitchen_status,payment_status,total,created_at,delivery_location,room_number')
    .eq('order_reference', req.params.reference.toUpperCase())
    .ilike('guest_name', name)
    .maybeSingle();

  if (error) return fail(res, error, 500);
  if (!data) {
    return res.status(404).json({ error: 'Order not found. Check the reference and guest name.' });
  }

  res.json(data);
}));

/* =========================================================
   STAFF (any signed-in staff member)
========================================================= */
api.use('/staff', requireAuth);

api.get('/staff/me', (req, res) => {
  res.json({ staff: req.staff });
});

api.get('/staff/orders', asyncRoute(async (req, res) => {
  let query = supabase
    .from('orders')
    .select('*,order_items(*)')
    .order('created_at', { ascending: false })
    .limit(150);

  if (req.query.status) query = query.eq('kitchen_status', req.query.status);

  const { data, error } = await query;
  if (error) return fail(res, error, 500);
  res.json(data);
}));

// Kitchen: Pending -> Processing -> Ready
api.patch('/staff/orders/:id/kitchen-status', allowRoles(...kitchenRoles), asyncRoute(async (req, res) => {
  const next = req.body?.status;
  const allowed = { Pending: 'Processing', Processing: 'Ready' };

  if (!Object.hasOwn(allowed, req.body?.from) || allowed[req.body.from] !== next) {
    return res.status(400).json({
      error: 'Allowed kitchen transitions are Pending → Processing → Ready.',
    });
  }

  const { data: order, error: readErr } = await supabase
    .from('orders')
    .select('id,kitchen_status')
    .eq('id', req.params.id)
    .maybeSingle();
  if (readErr) return fail(res, readErr, 500);
  if (!order || order.kitchen_status !== req.body.from) {
    return res.status(409).json({ error: 'Order status changed; refresh the queue.' });
  }

  const { data, error } = await supabase
    .from('orders')
    .update({ kitchen_status: next })
    .eq('id', order.id)
    .select()
    .single();
  if (error) return fail(res, error);

  await supabase.from('order_status_history').insert({
    order_id: order.id,
    old_status: req.body.from,
    new_status: next,
    changed_by: req.staff.id,
  });
  await audit(req.staff, 'KITCHEN_STATUS_UPDATED', 'orders', order.id, { from: req.body.from, to: next });

  res.json(data);
}));

// Room service: Ready -> Completed
api.patch('/staff/orders/:id/complete', allowRoles('room_service', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const { data: order, error: readErr } = await supabase
    .from('orders')
    .select('id,kitchen_status')
    .eq('id', req.params.id)
    .maybeSingle();
  if (readErr) return fail(res, readErr, 500);
  if (!order || order.kitchen_status !== 'Ready') {
    return res.status(409).json({ error: 'Only Ready orders can be completed.' });
  }

  const { data, error } = await supabase
    .from('orders')
    .update({ kitchen_status: 'Completed', completed_at: new Date().toISOString() })
    .eq('id', order.id)
    .select()
    .single();
  if (error) return fail(res, error);

  await supabase.from('order_status_history').insert({
    order_id: order.id,
    old_status: 'Ready',
    new_status: 'Completed',
    changed_by: req.staff.id,
  });
  await audit(req.staff, 'ORDER_COMPLETED', 'orders', order.id);

  res.json(data);
}));

// Cashier: record cash payment
api.post('/staff/orders/:id/payments', allowRoles('cashier', 'admin', 'manager'), asyncRoute(async (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Enter a valid cash amount.' });
  }

  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .select('id,total,payment_status')
    .eq('id', req.params.id)
    .maybeSingle();
  if (orderErr) return fail(res, orderErr, 500);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.payment_status === 'Paid') {
    return res.status(409).json({ error: 'Order is already marked Paid.' });
  }
  if (Math.round(amount * 100) !== Math.round(Number(order.total) * 100)) {
    return res.status(400).json({ error: 'Cash received must equal the order total for this starter.' });
  }

  const { data: payment, error } = await supabase
    .from('payments')
    .insert({
      order_id: order.id,
      method: 'Cash',
      status: 'Paid',
      amount,
      received_by: req.staff.id,
    })
    .select()
    .single();
  if (error) return fail(res, error);

  const { data: updated, error: updateErr } = await supabase
    .from('orders')
    .update({ payment_status: 'Paid' })
    .eq('id', order.id)
    .select()
    .single();
  if (updateErr) return fail(res, updateErr);

  await audit(req.staff, 'CASH_PAYMENT_RECORDED', 'payments', payment.id, { order_id: order.id, amount });

  res.status(201).json({ payment, order: updated });
}));

/* =========================================================
   ADMIN AREA
   Order matters: sign-in is required for everything under /admin.
   Manager + Admin routes (reports, audit) come FIRST.
   The admin-only guard is then applied to everything below it.
========================================================= */
api.use('/admin', requireAuth);

/* ---------- Manager + Admin: daily report ---------- */
api.get('/admin/reports/daily', allowRoles('manager', 'admin'), asyncRoute(async (req, res) => {
  const date = req.query.date || hotelToday();
  const start = `${date}T00:00:00.000${HOTEL_OFFSET}`;
  const end = `${date}T23:59:59.999${HOTEL_OFFSET}`;

  const { data, error } = await supabase
    .from('orders')
    .select('id,total,kitchen_status,payment_status,created_at')
    .gte('created_at', start)
    .lte('created_at', end);
  if (error) return fail(res, error, 500);

  const orders = data || [];

  res.json({
    date,
    order_count: orders.length,
    order_total: orders.reduce((sum, o) => sum + Number(o.total), 0),
    paid_total: orders
      .filter(o => o.payment_status === 'Paid')
      .reduce((sum, o) => sum + Number(o.total), 0),
    statuses: orders.reduce((acc, o) => {
      acc[o.kitchen_status] = (acc[o.kitchen_status] || 0) + 1;
      return acc;
    }, {}),
  });
}));

/* ---------- Manager + Admin: audit logs ---------- */
api.get('/admin/audit-logs', allowRoles('manager', 'admin'), asyncRoute(async (_req, res) => {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) return fail(res, error, 500);
  res.json(data);
}));

/* ---------- Everything below is ADMIN ONLY ---------- */
api.use('/admin', allowRoles('admin'));

/* ---------- Staff management ---------- */
api.get('/admin/staff', asyncRoute(async (_req, res) => {
  const { data: profiles, error } = await supabase
    .from('staff_profiles')
    .select('id, auth_user_id, display_name, role, is_active, created_at')
    .order('created_at', { ascending: false });
  if (error) return fail(res, error, 500);

  // Emails live in Supabase Authentication, not in staff_profiles
  const { data: authData, error: authError } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (authError) return fail(res, authError, 500);

  const emailMap = new Map((authData.users || []).map(user => [user.id, user.email || '']));

  res.json((profiles || []).map(profile => ({
    ...profile,
    email: emailMap.get(profile.auth_user_id) || '',
  })));
}));

api.post('/admin/staff', asyncRoute(async (req, res) => {
  const { email, password, display_name, role } = req.body || {};

  if (!email?.trim() || !password || !display_name?.trim()) {
    return res.status(400).json({ error: 'Email, password, and display name are required.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  if (!allowedStaffRoles.includes(role)) {
    return res.status(400).json({ error: 'Invalid staff role.' });
  }

  const cleanEmail = email.trim().toLowerCase();

  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email: cleanEmail,
    password,
    email_confirm: true,
  });
  if (authError) return fail(res, authError);

  const { data: profile, error: profileError } = await supabase
    .from('staff_profiles')
    .insert({
      auth_user_id: authData.user.id,
      display_name: display_name.trim(),
      role,
      is_active: true,
    })
    .select()
    .single();

  // Roll back the Auth account if the profile could not be created
  if (profileError) {
    await supabase.auth.admin.deleteUser(authData.user.id);
    return fail(res, profileError);
  }

  await audit(req.staff, 'STAFF_ACCOUNT_CREATED', 'staff_profiles', profile.id, { role, email: cleanEmail });

  res.status(201).json({ ...profile, email: authData.user.email });
}));

api.patch('/admin/staff/:id', asyncRoute(async (req, res) => {
  const { display_name, role, is_active } = req.body || {};
  const updates = {};

  if (display_name !== undefined) {
    if (!display_name.trim()) {
      return res.status(400).json({ error: 'Display name cannot be empty.' });
    }
    updates.display_name = display_name.trim();
  }

  if (role !== undefined) {
    if (!allowedStaffRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid staff role.' });
    }
    updates.role = role;
  }

  if (is_active !== undefined) {
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active must be true or false.' });
    }
    updates.is_active = is_active;
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields provided.' });
  }

  // Prevent an admin from disabling their own profile
  if (req.params.id === req.staff.id && updates.is_active === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  }

  const { data, error } = await supabase
    .from('staff_profiles')
    .update(updates)
    .eq('id', req.params.id)
    .select()
    .maybeSingle();
  if (error) return fail(res, error);
  if (!data) return res.status(404).json({ error: 'Staff profile not found.' });

  await audit(req.staff, 'STAFF_PROFILE_UPDATED', 'staff_profiles', data.id, updates);

  res.json(data);
}));

/* ---------- Categories ---------- */
api.get('/admin/categories', asyncRoute(async (_req, res) => {
  const { data, error } = await supabase.from('categories').select('*').order('sort_order');
  if (error) return fail(res, error, 500);
  res.json(data);
}));

api.post(
  '/admin/categories',
  requireAuth,
  allowRoles('admin'),
  asyncRoute(async (req, res) => {
    const name = String(req.body.name || '').trim();

    if (!name) {
      return res.status(400).json({
        error: 'Category name is required.',
      });
    }

    const { data, error } = await supabase
      .from('categories')
      .insert({
        name,
        sort_order: Number(req.body.sort_order || 0),
      })
      .select()
      .single();

    if (error) {
      return fail(res, error);
    }

    res.status(201).json(data);
  })
);

api.patch('/admin/categories/:id', asyncRoute(async (req, res) => {
  const { data, error } = await supabase
    .from('categories')
    .update(req.body)
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return fail(res, error);

  await audit(req.staff, 'CATEGORY_UPDATED', 'categories', data.id);
  res.json(data);
}));

/* ---------- Menu items ---------- */
api.get('/admin/menu-items', asyncRoute(async (_req, res) => {
  const { data, error } = await supabase.from('menu_items').select('*').order('name');
  if (error) return fail(res, error, 500);
  res.json(data);
}));

api.post('/admin/menu-items', asyncRoute(async (req, res) => {
  const body = req.body || {};

  if (!body.name?.trim() || !body.category_id || !Number.isFinite(Number(body.price)) || Number(body.price) < 0) {
    return res.status(400).json({ error: 'Name, category, and valid nonnegative price are required.' });
  }

  const { data, error } = await supabase
    .from('menu_items')
    .insert({ ...body, name: body.name.trim(), price: Number(body.price) })
    .select()
    .single();
  if (error) return fail(res, error);

  await audit(req.staff, 'MENU_ITEM_CREATED', 'menu_items', data.id);
  res.status(201).json(data);
}));

api.patch('/admin/menu-items/:id', asyncRoute(async (req, res) => {
  const body = { ...req.body };
  if (body.price !== undefined) body.price = Number(body.price);

  const { data, error } = await supabase
    .from('menu_items')
    .update(body)
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return fail(res, error);

  await audit(req.staff, 'MENU_ITEM_UPDATED', 'menu_items', data.id);
  res.json(data);
}));

/* =========================================================
   MOUNT + ERROR HANDLING + START
========================================================= */
app.use('/api', api);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error.' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Food API listening on ${PORT}`));