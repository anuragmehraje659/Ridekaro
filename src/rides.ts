export type Ride = {
  id: string;
  from: string;
  to: string;
  date: string;
  time: string;
  price: number;
  driver: string;
  rating: number;
  car: string;
  seatsLeft: number;
};

// Demo rides. Real app mein ye data apne backend/API se aayega.
export const RIDES: Ride[] = [
  { id: '1', from: 'Ludhiana', to: 'Chandigarh', date: '2026-12-30', time: '08:00', price: 250, driver: 'Harpreet', rating: 4.8, car: 'Swift Dzire', seatsLeft: 3 },
  { id: '2', from: 'Ludhiana', to: 'Chandigarh', date: '2026-12-30', time: '11:30', price: 300, driver: 'Simran', rating: 4.9, car: 'Hyundai Aura', seatsLeft: 2 },
  { id: '3', from: 'Amritsar', to: 'Jalandhar', date: '2026-12-30', time: '09:15', price: 220, driver: 'Gurpreet', rating: 4.7, car: 'Maruti Baleno', seatsLeft: 4 },
  { id: '4', from: 'Delhi', to: 'Jaipur', date: '2026-12-31', time: '07:00', price: 550, driver: 'Rahul', rating: 4.8, car: 'Toyota Innova', seatsLeft: 5 },
  { id: '5', from: 'Chandigarh', to: 'Delhi', date: '2026-12-31', time: '06:30', price: 600, driver: 'Aman', rating: 4.9, car: 'Honda City', seatsLeft: 3 },
];
