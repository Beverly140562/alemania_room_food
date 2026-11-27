-- Alemania Plaza Hotel food ordering / room service database
create extension if not exists pgcrypto;

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id),
  name text not null,
  description text,
  price numeric(10,2) not null check (price >= 0),
  image_url text,
  is_available boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists menu_items_category_idx on public.menu_items(category_id);

create table if not exists public.staff_profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null,
  role text not null check (role in ('kitchen','room_service','cashier','admin','manager')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_reference text not null unique,
  guest_name text not null,
  room_number text,
  delivery_location text,
  special_instructions text,
  subtotal numeric(10,2) not null check (subtotal >= 0),
  service_fee numeric(10,2) not null default 0 check (service_fee >= 0),
  total numeric(10,2) not null check (total >= 0),
  kitchen_status text not null default 'Pending' check (kitchen_status in ('Pending','Processing','Ready','Completed')),
  payment_status text not null default 'Unpaid' check (payment_status in ('Unpaid','Paid','Refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists orders_status_created_idx on public.orders(kitchen_status,created_at desc);
create index if not exists orders_created_idx on public.orders(created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id),
  item_name_snapshot text not null,
  unit_price_snapshot numeric(10,2) not null,
  quantity integer not null check (quantity > 0),
  line_total numeric(10,2) not null,
  item_notes text
);
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_by uuid references public.staff_profiles(id),
  changed_at timestamptz not null default now(),
  note text
);
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  method text not null check (method='Cash'),
  status text not null check (status in ('Paid','Refunded')),
  amount numeric(10,2) not null check (amount > 0),
  received_by uuid references public.staff_profiles(id),
  received_at timestamptz not null default now(),
  note text
);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.staff_profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);

-- Atomic order creation. The browser never sends price or total values.

CREATE OR REPLACE FUNCTION public.create_food_order(
  p_order_reference text,
  p_guest_name text,
  p_room_number text,
  p_delivery_location text,
  p_special_instructions text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid;
  v_subtotal numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_menu public.menu_items%rowtype;
  v_qty integer;
BEGIN
  IF jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1 THEN
    RAISE EXCEPTION 'At least one item is required';
  END IF;

  INSERT INTO orders (
    order_reference,
    guest_name,
    room_number,
    delivery_location,
    special_instructions,
    subtotal,
    total
  )
  VALUES (
    p_order_reference,
    p_guest_name,
    p_room_number,
    p_delivery_location,
    p_special_instructions,
    0,
    0
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN
    SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::integer;

    IF v_qty < 1 OR v_qty > 20 THEN
      RAISE EXCEPTION 'Invalid item quantity';
    END IF;

    SELECT *
    INTO v_menu
    FROM menu_items
    WHERE id = (v_item->>'menu_item_id')::uuid
      AND is_active = true
      AND is_available = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'A selected menu item is unavailable';
    END IF;

    -- Save the menu image together with the order item
    INSERT INTO order_items (
      order_id,
      menu_item_id,
      item_name_snapshot,
      unit_price_snapshot,
      quantity,
      line_total,
      item_notes,
      image_url_snapshot
    )
    VALUES (
      v_order_id,
      v_menu.id,
      v_menu.name,
      v_menu.price,
      v_qty,
      v_menu.price * v_qty,
      left(coalesce(v_item->>'item_notes', ''), 500),
      v_menu.image_url
    );

    v_subtotal := v_subtotal + (v_menu.price * v_qty);
  END LOOP;

  v_total := v_subtotal;

  UPDATE orders
  SET
    subtotal = v_subtotal,
    total = v_total
  WHERE id = v_order_id;

  INSERT INTO order_status_history (
    order_id,
    old_status,
    new_status,
    note
  )
  VALUES (
    v_order_id,
    NULL,
    'Pending',
    'Guest order submitted'
  );

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_reference', p_order_reference,
    'subtotal', v_subtotal,
    'total', v_total,
    'kitchen_status', 'Pending',
    'payment_status', 'Unpaid'
  );
END;
$function$;


-- Supabase REST access is disabled for anonymous/authenticated roles in this starter.
-- API uses the service-role key only in the backend. Keep RLS enabled for defense in depth.
alter table categories enable row level security;
alter table menu_items enable row level security;
alter table staff_profiles enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_status_history enable row level security;
alter table payments enable row level security;
alter table audit_logs enable row level security;

-- Create staff account in Supabase Auth, then insert its auth UUID:
-- insert into staff_profiles(auth_user_id,display_name,role) values ('AUTH-UUID','Kitchen Staff','kitchen');
-- Seed starter category:
insert into categories(name,description,sort_order) values ('Main Course','Hotel food menu',1)
on conflict(name) do nothing;
