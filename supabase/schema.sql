-- RideKaro database setup
-- Supabase Dashboard > SQL Editor mein ye poora code paste karke Run karo.

create extension if not exists pgcrypto;

create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  from_city text not null,
  to_city text not null,
  ride_date date not null,
  ride_time time not null,
  price integer not null check (price > 0),
  driver_name text not null,
  driver_rating numeric(2,1) not null default 5.0,
  car_name text not null,
  seats_total integer not null check (seats_total > 0),
  seats_left integer not null check (seats_left >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ride_id uuid not null references public.rides(id) on delete cascade,
  passenger_name text not null,
  seats integer not null check (seats > 0),
  total_price integer not null check (total_price >= 0),
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_at timestamptz not null default now()
);

alter table public.rides enable row level security;
alter table public.bookings enable row level security;

drop policy if exists "Logged in users can view rides" on public.rides;
create policy "Logged in users can view rides"
on public.rides for select
to authenticated
using (true);

drop policy if exists "Users can view own bookings" on public.bookings;
create policy "Users can view own bookings"
on public.bookings for select
to authenticated
using (auth.uid() = user_id);

grant select on public.rides to authenticated;
grant select on public.bookings to authenticated;

-- Atomic booking: seats check + booking + seats kam, sab ek saath.
create or replace function public.book_ride(
  p_ride_id uuid,
  p_passenger_name text,
  p_seats integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ride public.rides%rowtype;
  v_booking_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Login required';
  end if;
  if p_seats < 1 or p_seats > 4 then
    raise exception 'Seats 1 se 4 ke beech honi chahiye';
  end if;

  select * into v_ride
  from public.rides
  where id = p_ride_id
  for update;

  if not found then
    raise exception 'Ride nahi mili';
  end if;
  if v_ride.seats_left < p_seats then
    raise exception 'Itni seats available nahi hain';
  end if;

  update public.rides
  set seats_left = seats_left - p_seats
  where id = p_ride_id;

  insert into public.bookings (user_id, ride_id, passenger_name, seats, total_price)
  values (auth.uid(), p_ride_id, p_passenger_name, p_seats, v_ride.price * p_seats)
  returning id into v_booking_id;

  return v_booking_id;
end;
$$;

create or replace function public.cancel_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
begin
  select * into v_booking
  from public.bookings
  where id = p_booking_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Booking nahi mili';
  end if;
  if v_booking.status = 'cancelled' then
    return;
  end if;

  update public.bookings set status = 'cancelled' where id = p_booking_id;
  update public.rides
  set seats_left = least(seats_total, seats_left + v_booking.seats)
  where id = v_booking.ride_id;
end;
$$;

grant execute on function public.book_ride(uuid, text, integer) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;

-- Sample real database rides (baad mein admin panel/driver app se add hongi)
insert into public.rides
  (from_city, to_city, ride_date, ride_time, price, driver_name, driver_rating, car_name, seats_total, seats_left)
values
  ('Ludhiana', 'Chandigarh', current_date + 1, '08:00', 250, 'Harpreet', 4.8, 'Swift Dzire', 4, 3),
  ('Ludhiana', 'Chandigarh', current_date + 1, '11:30', 300, 'Simran', 4.9, 'Hyundai Aura', 4, 2),
  ('Amritsar', 'Jalandhar', current_date + 1, '09:15', 220, 'Gurpreet', 4.7, 'Maruti Baleno', 4, 4),
  ('Delhi', 'Jaipur', current_date + 2, '07:00', 550, 'Rahul', 4.8, 'Toyota Innova', 6, 5),
  ('Chandigarh', 'Delhi', current_date + 2, '06:30', 600, 'Aman', 4.9, 'Honda City', 4, 3)
on conflict do nothing;
