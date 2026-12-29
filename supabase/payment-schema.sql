-- RideKaro payment setup
-- Pehle schema.sql run karo, phir Supabase SQL Editor mein ye file run karo.

alter table public.bookings
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text;

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings
  add constraint bookings_status_check
  check (status in ('pending_payment', 'booked', 'cancelled'));

alter table public.bookings drop constraint if exists bookings_payment_status_check;
alter table public.bookings
  add constraint bookings_payment_status_check
  check (payment_status in ('pending', 'paid', 'failed', 'refunded', 'unpaid'));

create or replace function public.create_pending_booking(
  p_ride_id uuid,
  p_passenger_name text,
  p_seats integer
)
returns table (booking_id uuid, total_price integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ride public.rides%rowtype;
  v_booking_id uuid;
begin
  if auth.uid() is null then raise exception 'Login required'; end if;
  if p_seats < 1 or p_seats > 4 then raise exception 'Seats 1 se 4 ke beech honi chahiye'; end if;

  select * into v_ride from public.rides where id = p_ride_id for update;
  if not found then raise exception 'Ride nahi mili'; end if;
  if v_ride.seats_left < p_seats then raise exception 'Itni seats available nahi hain'; end if;

  update public.rides set seats_left = seats_left - p_seats where id = p_ride_id;

  insert into public.bookings
    (user_id, ride_id, passenger_name, seats, total_price, status, payment_status)
  values
    (auth.uid(), p_ride_id, p_passenger_name, p_seats, v_ride.price * p_seats,
     'pending_payment', 'pending')
  returning id into v_booking_id;

  return query select v_booking_id, v_ride.price * p_seats;
end;
$$;

-- Cancel pending ya booked dono ke liye seats wapas karega.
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

  if not found then raise exception 'Booking nahi mili'; end if;
  if v_booking.status = 'cancelled' then return; end if;

  update public.bookings
  set status = 'cancelled',
      payment_status = case when payment_status = 'paid' then 'refunded' else 'failed' end
  where id = p_booking_id;

  update public.rides
  set seats_left = least(seats_total, seats_left + v_booking.seats)
  where id = v_booking.ride_id;
end;
$$;

grant execute on function public.create_pending_booking(uuid, text, integer) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
