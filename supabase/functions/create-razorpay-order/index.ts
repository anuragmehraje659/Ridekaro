import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Login required');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID')!;
    const razorpaySecret = Deno.env.get('RAZORPAY_KEY_SECRET')!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceKey);

    const { rideId, passengerName, seats } = await req.json();

    const { data: pending, error: bookingError } = await userClient.rpc(
      'create_pending_booking',
      { p_ride_id: rideId, p_passenger_name: passengerName, p_seats: seats },
    );
    if (bookingError) throw bookingError;

    const booking = pending[0];
    const amountPaise = booking.total_price * 100;

    const razorpayResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${razorpayKeyId}:${razorpaySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: booking.booking_id,
        notes: { booking_id: booking.booking_id },
      }),
    });

    const order = await razorpayResponse.json();
    if (!razorpayResponse.ok) throw new Error(order.error?.description ?? 'Razorpay order nahi bana');

    const { error: updateError } = await adminClient
      .from('bookings')
      .update({ razorpay_order_id: order.id })
      .eq('id', booking.booking_id);
    if (updateError) throw updateError;

    return Response.json(
      {
        bookingId: booking.booking_id,
        orderId: order.id,
        amount: amountPaise,
        currency: 'INR',
        keyId: razorpayKeyId,
      },
      { headers: corsHeaders },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Payment start nahi hua' },
      { status: 400, headers: corsHeaders },
    );
  }
});
