import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function hmacSha256Hex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Login required');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const razorpaySecret = Deno.env.get('RAZORPAY_KEY_SECRET')!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceKey);

    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) throw new Error('Login required');

    const { bookingId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = await req.json();

    const expectedSignature = await hmacSha256Hex(
      razorpaySecret,
      `${razorpayOrderId}|${razorpayPaymentId}`,
    );
    if (expectedSignature !== razorpaySignature) throw new Error('Payment signature galat hai');

    const { data: booking, error: bookingError } = await adminClient
      .from('bookings')
      .select('id, user_id, razorpay_order_id, status')
      .eq('id', bookingId)
      .single();
    if (bookingError || !booking) throw new Error('Booking nahi mili');
    if (booking.user_id !== userData.user.id) throw new Error('Ye booking tumhari nahi hai');
    if (booking.razorpay_order_id !== razorpayOrderId) throw new Error('Order match nahi hua');

    const { error: updateError } = await adminClient
      .from('bookings')
      .update({
        status: 'booked',
        payment_status: 'paid',
        razorpay_payment_id: razorpayPaymentId,
      })
      .eq('id', bookingId);
    if (updateError) throw updateError;

    return Response.json({ ok: true }, { headers: corsHeaders });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Payment verify nahi hua' },
      { status: 400, headers: corsHeaders },
    );
  }
});
