import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@supabase/supabase-js';
import { RIDES, Ride } from './src/rides';
import { isSupabaseConfigured, supabase } from './src/supabase';

declare const process: { env: Record<string, string | undefined> };

// react-native-webview web par kaam nahi karta, isliye sirf phone par load karo.
const paymentsEnabled = process.env.EXPO_PUBLIC_PAYMENTS_ENABLED === 'true';
const WebView =
  Platform.OS === 'web' ? null : require('react-native-webview').WebView;

type Booking = {
  id: string;
  ride: Ride;
  seats: number;
  name: string;
  status: 'pending_payment' | 'booked' | 'cancelled';
  paymentStatus?: string;
};

function mapRide(row: any): Ride {
  return {
    id: row.id,
    from: row.from_city,
    to: row.to_city,
    date: row.ride_date,
    time: String(row.ride_time).slice(0, 5),
    price: row.price,
    driver: row.driver_name,
    rating: Number(row.driver_rating),
    car: row.car_name,
    seatsLeft: row.seats_left,
  };
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [demoMode, setDemoMode] = useState(!isSupabaseConfigured);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [busy, setBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [appMessage, setAppMessage] = useState('');

  const [from, setFrom] = useState('Ludhiana');
  const [to, setTo] = useState('Chandigarh');
  const [seats, setSeats] = useState(1);
  const [name, setName] = useState('Anurag');
  const [rides, setRides] = useState<Ride[]>(RIDES);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tab, setTab] = useState<'search' | 'bookings'>('search');
  const [paymentRide, setPaymentRide] = useState<Ride | null>(null);
  const [checkout, setCheckout] = useState<any>(null);

  const loadRealData = useCallback(async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { data: rideRows, error: rideError } = await supabase
        .from('rides')
        .select('*')
        .gte('ride_date', new Date().toISOString().slice(0, 10))
        .order('ride_date', { ascending: true })
        .order('ride_time', { ascending: true });
      if (rideError) throw rideError;
      const mappedRides = (rideRows ?? []).map(mapRide);
      setRides(mappedRides);

      const { data: bookingRows, error: bookingError } = await supabase
        .from('bookings')
        .select('id, passenger_name, seats, status, payment_status, rides(*)')
        .order('created_at', { ascending: false });
      if (bookingError) throw bookingError;

      setBookings(
        (bookingRows ?? [])
          .filter((row: any) => row.rides)
          .map((row: any) => ({
            id: row.id,
            ride: mapRide(row.rides),
            seats: row.seats,
            name: row.passenger_name,
            status: row.status,
            paymentStatus: row.payment_status,
          })),
      );
    } catch (error: any) {
      setAppMessage('Data load nahi hua: ' + (error.message ?? 'Dobara try karo.'));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session && !demoMode) loadRealData();
  }, [session, demoMode, loadRealData]);

  const results = useMemo(
    () =>
      rides.filter(
        (ride) =>
          ride.from.toLowerCase().includes(from.trim().toLowerCase()) &&
          ride.to.toLowerCase().includes(to.trim().toLowerCase()) &&
          ride.seatsLeft >= seats,
      ),
    [rides, from, to, seats],
  );

  const signIn = async () => {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setAuthMessage('Login nahi hua: ' + error.message);
  };

  const signUp = async () => {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      setAuthMessage('Account nahi bana: ' + error.message);
    } else if (!data.session) {
      setAuthMessage('Email check karo — confirmation link par click karke phir login karo.');
    }
  };

  const book = async (ride: Ride) => {
    if (!name.trim()) {
      Alert.alert('Naam likho', 'Booking ke liye apna naam likho.');
      return;
    }
    setAppMessage('');
    setPaymentRide(ride);
  };

  const payNow = async () => {
    if (!paymentRide) return;

    if (demoMode || !supabase) {
      setBookings((old) => [
        {
          id: Date.now().toString(),
          ride: paymentRide,
          seats,
          name: name.trim(),
          status: 'booked',
          paymentStatus: 'paid',
        },
        ...old,
      ]);
      setPaymentRide(null);
      Alert.alert('Demo payment ho gaya!', 'Supabase + Razorpay setup ke baad real UPI/card payment chalega.');
      return;
    }

    if (!paymentsEnabled) {
      setBusy(true);
      const { error } = await supabase.rpc('book_ride', {
        p_ride_id: paymentRide.id,
        p_passenger_name: name.trim(),
        p_seats: seats,
      });
      setBusy(false);
      if (error) {
        setAppMessage('Booking nahi hui: ' + error.message);
        return;
      }
      setPaymentRide(null);
      await loadRealData();
      setTab('bookings');
      return;
    }

    setBusy(true);
    const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
      body: { rideId: paymentRide.id, passengerName: name.trim(), seats },
    });
    setBusy(false);

    if (error || data?.error) {
      Alert.alert('Payment start nahi hua', data?.error ?? error?.message ?? 'Dobara try karo.');
      return;
    }
    setCheckout(data);
    if (Platform.OS === 'web') openWebCheckout(data);
  };

  const verifyPayment = async (checkoutData: any, response: any) => {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('verify-razorpay-payment', {
      body: {
        bookingId: checkoutData.bookingId,
        razorpayOrderId: response.razorpay_order_id,
        razorpayPaymentId: response.razorpay_payment_id,
        razorpaySignature: response.razorpay_signature,
      },
    });
    setBusy(false);
    setCheckout(null);
    setPaymentRide(null);
    if (error || data?.error) {
      Alert.alert('Payment verify nahi hua', data?.error ?? error?.message ?? 'Support se contact karo.');
    } else {
      Alert.alert('Payment + booking confirm!', 'Tumhari seat book ho gayi hai.');
    }
    await loadRealData();
  };

  const openWebCheckout = (checkoutData: any) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => {
      const options = {
        key: checkoutData.keyId,
        amount: checkoutData.amount,
        currency: 'INR',
        name: 'RideKaro',
        description: 'Ride booking payment',
        order_id: checkoutData.orderId,
        prefill: { name, email: session?.user.email ?? '' },
        theme: { color: '#7c3aed' },
        handler: (response: any) => verifyPayment(checkoutData, response),
        modal: {
          ondismiss: () => {
            setCheckout(null);
            Alert.alert('Payment band kar diya', 'Booking abhi confirm nahi hui hai.');
            loadRealData();
          },
        },
      };
      new (window as any).Razorpay(options).open();
    };
    document.body.appendChild(script);
  };

  const handleCheckoutMessage = async (event: any) => {
    try {
      const result = JSON.parse(event.nativeEvent.data);
      if (result.type === 'dismissed') {
        setCheckout(null);
        Alert.alert('Payment band kar diya', 'Booking abhi confirm nahi hui hai.');
        await loadRealData();
        return;
      }
      if (result.type !== 'success' || !checkout) return;
      await verifyPayment(checkout, result);
    } catch {
      Alert.alert('Payment mein dikkat aayi', 'Dobara try karo.');
    }
  };

  const cancel = async (booking: Booking) => {
    if (demoMode || !supabase) {
      setBookings((old) => old.filter((item) => item.id !== booking.id));
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('cancel_booking', { p_booking_id: booking.id });
    setBusy(false);
    if (error) Alert.alert('Cancel nahi hua', error.message);
    else await loadRealData();
  };

  if (authLoading) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color="#7c3aed" />
        <Text style={styles.muted}>RideKaro khul rahi hai…</Text>
      </SafeAreaView>
    );
  }

  if (!demoMode && !session) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        <View style={styles.header}>
          <Text style={styles.logo}>🚗 RideKaro</Text>
          <Text style={styles.tagline}>Login karo, ride book karo</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.section}>Login / Naya account</Text>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="tumhara@email.com"
          />
          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Kam se kam 6 characters"
          />
          <Pressable style={styles.bookButton} onPress={signIn} disabled={busy}>
            <Text style={styles.buttonText}>{busy ? 'Wait karo…' : 'Login karo'}</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={signUp} disabled={busy}>
            <Text style={styles.secondaryText}>Naya account banao</Text>
          </Pressable>
          {authMessage ? <Text style={styles.authMessage}>{authMessage}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.logo}>🚗 RideKaro</Text>
        <Text style={styles.tagline}>
          {demoMode ? 'Demo mode — Supabase setup ke baad real booking chalegi' : session?.user.email}
        </Text>
        {!demoMode && (
          <Pressable onPress={() => supabase?.auth.signOut()}>
            <Text style={styles.logout}>Logout</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.tabs}>
        <Pressable style={[styles.tab, tab === 'search' && styles.activeTab]} onPress={() => setTab('search')}>
          <Text style={styles.tabText}>Ride Search</Text>
        </Pressable>
        <Pressable style={[styles.tab, tab === 'bookings' && styles.activeTab]} onPress={() => setTab('bookings')}>
          <Text style={styles.tabText}>Meri Bookings ({bookings.filter((b) => b.status === 'booked').length})</Text>
        </Pressable>
      </View>

      {busy && <ActivityIndicator color="#7c3aed" style={{ marginTop: 12 }} />}
      {appMessage ? <Text style={[styles.authMessage, { marginHorizontal: 16 }]}>{appMessage}</Text> : null}

      {tab === 'search' ? (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>Kahan se?</Text>
            <TextInput style={styles.input} value={from} onChangeText={setFrom} placeholder="From city" />
            <Text style={styles.label}>Kahan jaana hai?</Text>
            <TextInput style={styles.input} value={to} onChangeText={setTo} placeholder="To city" />
            <Text style={styles.label}>Passenger ka naam</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Name" />
            <View style={styles.row}>
              <Text style={styles.label}>Seats: {seats}</Text>
              <View style={styles.row}>
                <Pressable style={styles.smallButton} onPress={() => setSeats(Math.max(1, seats - 1))}>
                  <Text style={styles.buttonText}>−</Text>
                </Pressable>
                <Pressable style={styles.smallButton} onPress={() => setSeats(Math.min(4, seats + 1))}>
                  <Text style={styles.buttonText}>+</Text>
                </Pressable>
              </View>
            </View>
            {!demoMode && (
              <Pressable style={styles.secondaryButton} onPress={loadRealData}>
                <Text style={styles.secondaryText}>Rides refresh karo</Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.section}>{results.length} rides mili</Text>
          <FlatList
            data={results}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.empty}>Is route par ride nahi mili.</Text>}
            renderItem={({ item }) => (
              <View style={styles.ride}>
                <View style={styles.row}>
                  <Text style={styles.route}>{item.from} → {item.to}</Text>
                  <Text style={styles.price}>₹{item.price}</Text>
                </View>
                <Text>{item.date} • {item.time} • {item.seatsLeft} seats bachi</Text>
                <Text>{item.driver} ★ {item.rating} • {item.car}</Text>
                <Pressable style={styles.bookButton} onPress={() => book(item)} disabled={busy}>
                  <Text style={styles.buttonText}>Book karo — ₹{item.price * seats}</Text>
                </Pressable>
              </View>
            )}
          />
        </>
      ) : (
        <FlatList
          data={bookings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>Abhi koi booking nahi hai.</Text>}
          renderItem={({ item }) => (
            <View style={styles.ride}>
              <Text style={styles.route}>{item.ride.from} → {item.ride.to}</Text>
              <Text>{item.name} • {item.seats} seat • ₹{item.ride.price * item.seats}</Text>
              <Text>{item.ride.date} • {item.ride.time} • Driver: {item.ride.driver}</Text>
              <Text style={item.status === 'booked' ? styles.booked : styles.cancelled}>
                {item.status === 'booked' ? (item.paymentStatus === 'paid' ? '✅ Booked • Paid' : '✅ Booked') : item.status === 'pending_payment' ? '⏳ Payment pending' : 'Cancelled'}
              </Text>
              {item.status !== 'cancelled' && (
                <Pressable style={styles.cancelButton} onPress={() => cancel(item)} disabled={busy}>
                  <Text style={styles.cancelText}>Booking cancel karo</Text>
                </Pressable>
              )}
            </View>
          )}
        />
      )}

      <Modal visible={Boolean(paymentRide)} animationType="slide" onRequestClose={() => setPaymentRide(null)}>
        <SafeAreaView style={styles.screen}>
          <View style={styles.header}>
            <Text style={styles.logo}>Payment</Text>
            <Text style={styles.tagline}>UPI, card ya netbanking — Razorpay secure checkout</Text>
          </View>

          {checkout && Platform.OS === 'web' ? (
            <View style={styles.card}>
              <Text style={styles.section}>Razorpay checkout khul raha hai…</Text>
              <Text style={styles.muted}>Payment complete karo, booking apne aap confirm ho jayegi.</Text>
            </View>
          ) : checkout && WebView ? (
            <WebView
              originWhitelist={['*']}
              source={{
                html: `<!doctype html><html><body>
                  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
                  <script>
                    var options = {
                      key: ${JSON.stringify(checkout.keyId)},
                      amount: ${checkout.amount},
                      currency: 'INR',
                      name: 'RideKaro',
                      description: 'Ride booking payment',
                      order_id: ${JSON.stringify(checkout.orderId)},
                      prefill: { name: ${JSON.stringify(name)}, email: ${JSON.stringify(session?.user.email ?? '')} },
                      theme: { color: '#7c3aed' },
                      handler: function (response) {
                        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'success', ...response }));
                      },
                      modal: {
                        ondismiss: function () {
                          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'dismissed' }));
                        }
                      }
                    };
                    new Razorpay(options).open();
                  </script>
                </body></html>`,
              }}
              onMessage={handleCheckoutMessage}
            />
          ) : paymentRide ? (
            <View style={styles.card}>
              <Text style={styles.route}>{paymentRide.from} → {paymentRide.to}</Text>
              <Text>{paymentRide.date} • {paymentRide.time}</Text>
              <Text>{name} • {seats} seat</Text>
              <Text style={styles.price}>Total: ₹{paymentRide.price * seats}</Text>
              <Text style={styles.muted}>
                {demoMode
                  ? 'Abhi demo payment hai. Real payment ke liye README mein Razorpay setup follow karo.'
                  : paymentsEnabled
                    ? 'Pay dabane par secure Razorpay checkout khulega.'
                    : 'Abhi payment band hai — booking seedha confirm hogi, paisa baad mein.'}
              </Text>
              <Pressable style={styles.bookButton} onPress={payNow} disabled={busy}>
                <Text style={styles.buttonText}>
                  {busy ? 'Wait karo…' : paymentsEnabled || demoMode ? `Pay karo ₹${paymentRide.price * seats}` : 'Booking confirm karo'}
                </Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={() => setPaymentRide(null)}>
                <Text style={styles.secondaryText}>Abhi nahi</Text>
              </Pressable>
              {appMessage ? <Text style={styles.authMessage}>{appMessage}</Text> : null}
            </View>
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f0ff' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  muted: { color: '#6b7280' },
  authMessage: { color: '#b91c1c', marginTop: 12, fontWeight: '600' },
  header: { backgroundColor: '#4c1d95', padding: 24, paddingTop: 36 },
  logo: { color: 'white', fontSize: 34, fontWeight: '800' },
  tagline: { color: '#ddd6fe', fontSize: 16, marginTop: 4 },
  logout: { color: 'white', fontWeight: '800', marginTop: 12, textDecorationLine: 'underline' },
  tabs: { flexDirection: 'row', gap: 10, padding: 16, paddingBottom: 0 },
  tab: { flex: 1, backgroundColor: '#ddd6fe', padding: 12, borderRadius: 14, alignItems: 'center' },
  activeTab: { backgroundColor: '#7c3aed' },
  tabText: { fontWeight: '700', color: '#2e1065' },
  card: { backgroundColor: 'white', margin: 16, padding: 16, borderRadius: 20 },
  label: { fontWeight: '700', color: '#4c1d95', marginTop: 8, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#c4b5fd', borderRadius: 12, padding: 12, fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  smallButton: { backgroundColor: '#7c3aed', width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 18, fontWeight: '800', color: '#4c1d95', marginHorizontal: 16 },
  list: { padding: 16, gap: 12 },
  ride: { backgroundColor: 'white', padding: 16, borderRadius: 18, gap: 6 },
  route: { fontSize: 19, fontWeight: '800', color: '#2e1065', flex: 1 },
  price: { fontSize: 20, fontWeight: '800', color: '#7c3aed' },
  bookButton: { backgroundColor: '#7c3aed', padding: 14, borderRadius: 14, alignItems: 'center', marginTop: 8 },
  secondaryButton: { borderWidth: 1, borderColor: '#7c3aed', padding: 13, borderRadius: 14, alignItems: 'center', marginTop: 10 },
  secondaryText: { color: '#7c3aed', fontWeight: '800' },
  buttonText: { color: 'white', fontWeight: '800', fontSize: 16 },
  cancelButton: { borderWidth: 1, borderColor: '#dc2626', padding: 12, borderRadius: 14, alignItems: 'center', marginTop: 8 },
  cancelText: { color: '#dc2626', fontWeight: '800' },
  booked: { color: '#15803d', fontWeight: '800' },
  cancelled: { color: '#dc2626', fontWeight: '800' },
  empty: { textAlign: 'center', color: '#6b7280', marginTop: 30 },
});
