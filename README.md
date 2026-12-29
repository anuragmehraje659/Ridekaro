# RideKaro — App Code

Ye ek hi code se **Android, iPhone aur Website** ke liye app banata hai.
Technology: **React Native + Expo**.

## Laptop par chalao

Pehle laptop mein **Node.js LTS** install karo: https://nodejs.org

Phir is folder mein terminal kholkar:

```bash
npm install
npx expo start
```

Terminal mein QR code aayega. Phone mein **Expo Go** app install karke QR scan karo — RideKaro phone par chalegi.
Website ke liye terminal mein `w` dabao, ya:

```bash
npm run web
```

## Website publish karo

```bash
npm run export:web
```

Isse `dist` folder banega. Us folder ko Netlify Drop, Vercel ya apni hosting par upload kar do.

## Android / Play Store

1. Google Play Console developer account banao (one-time US$25 fee).
2. Expo account banao: https://expo.dev
3. Terminal mein:

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile production
```

4. Build ke baad `.aab` file milegi. Play Console mein app create karke ye file upload karo, screenshots, description aur privacy policy add karo, phir review ke liye bhejo.
5. Naye personal accounts par Google pehle closed testing maang sakta hai — Play Console jo steps dikhaye, wahi follow karo.

## iPhone / App Store

1. Apple Developer Program join karo (US$99 per year).
2. Terminal mein:

```bash
eas build --platform ios --profile production
eas submit --platform ios
```

3. App Store Connect mein screenshots, description aur privacy details bhar kar review ke liye bhejo.

## Important

- Abhi rides `src/rides.ts` mein demo data hain.
- Real users ke liye backend chahiye hoga: login, real rides, booking database, payment, driver verification, safety aur support.
- Store par publish karne se pehle app icon, screenshots, privacy policy aur terms ready karna.
- `app.json` mein `com.anurag.ridekaro` tumhara package/bundle ID hai. Publish ke baad ise badalna mushkil hota hai, isliye pehle final kar lo.


## Login + Real Booking setup (Supabase)

Code mein email/password login aur real database booking ready hai.
Live karne ke liye tumhe apna free Supabase project banana hoga:

1. https://supabase.com par account banao aur **New project** create karo.
2. Supabase Dashboard mein **SQL Editor** kholo.
3. Is project ki `supabase/schema.sql` file ka poora code paste karke **Run** karo.
   Isse `rides` aur `bookings` tables, security rules aur sample rides ban jayengi.
4. Supabase mein **Project Settings → API** kholo.
5. `.env.example` ki copy banakar naam `.env` rakho aur apni values daalo:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
```

6. App dobara chalao:

```bash
npm install
npx expo start -c
```

Ab app pehle login screen dikhayegi. Naya account banakar login karne par rides
database se aayengi, booking `bookings` table mein save hogi, seats automatically
kam hongi, aur cancel karne par seats wapas badh jayengi.

### Security note

- `.env` mein sirf **anon public key** daalna.
- **service_role key kabhi app code mein mat daalna.**
- Database security rules (RLS) schema mein already lage hain: har user sirf
  apni bookings dekh sakta hai.


## Payment system setup (Razorpay)

Payment flow ready hai: **Book karo → Payment screen → Razorpay checkout
(UPI/card/netbanking) → signature verify → booking confirm**.
Payment verify hue bina booking confirm nahi hoti.

### 1. Database update karo

Supabase SQL Editor mein `supabase/payment-schema.sql` run karo.

### 2. Razorpay account banao

1. https://razorpay.com par account banao.
2. Dashboard → Settings → API Keys mein pehle **Test Mode** keys banao.
3. `Key Id` aur `Key Secret` copy karo.
   - Key Secret kabhi app code ya GitHub mein mat daalo.

### 3. Supabase secrets lagao

Laptop par Supabase CLI install karke project folder mein:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_ID
supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxxx
supabase secrets set RAZORPAY_KEY_SECRET=your_secret_here
```

### 4. Payment functions deploy karo

```bash
supabase functions deploy create-razorpay-order
supabase functions deploy verify-razorpay-payment
```

### 5. Test payment karo

App chalao, login karo, ride book karo aur Razorpay test UPI/card se payment karo.
Payment success par booking `booked + paid` ho jayegi.

### 6. Live payment

Razorpay KYC complete karke **Live Mode** keys banao, phir step 3 mein test keys
ki jagah live keys set kar do. App code badalne ki zaroorat nahi hai.

### Important safety notes

- Payment order aur signature verification server (Supabase Edge Functions) par
  hota hai, phone par nahi — isliye koi amount badal nahi sakta.
- Cancel par abhi booking `refunded` mark hoti hai; asli paisa wapas bhejne ke
  liye Razorpay refund API wala function alag se add karna hoga.
- Pending payment wali seats kuch time baad auto-release karne ke liye baad mein
  scheduled cleanup add karna chahiye.
