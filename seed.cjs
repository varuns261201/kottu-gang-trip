// Builds the initial database the first time the server starts.
const crypto = require('crypto');
const it = require('./seed-itinerary.json');

const id = () => crypto.randomUUID();
const PEOPLE = ['Varun', 'Vaibhav', 'Vibhu', 'Zubair', 'Gagan'];
const ALL = PEOPLE;
const FOUR = ['Varun', 'Vaibhav', 'Vibhu', 'Zubair'];
const ISO = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'];
const TOWN = ['Sigiriya', 'Kandy', 'Ella', 'Ella', 'Hiriketiya', 'Ahangama', 'Galle', 'Colombo', 'Colombo'];

module.exports = function seed() {
  const days = [], events = [];
  it.days.forEach((d, i) => {
    const dayId = id();
    days.push({ id: dayId, date: ISO[i], label: d.short, title: d.title, route: d.route, stay: d.stay, note: d.note, town: TOWN[i] });
    d.events.forEach((e, j) => events.push({ id: id(), dayId, order: j, time: e[0], title: e[1], details: e[2] || '', map: e[3] || '', optional: e[4] === 'optional' }));
  });

  const places = it.places.map(p => ({ id: id(), name: p[0], area: p[1], category: p[2], notes: p[3], visited: false }));

  const maps = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  const stays = [
    { checkIn: '2026-12-28', nights: 1, town: 'Sigiriya', name: 'Nethmi Homestay', link: '', map: maps('Nethmi Homestay, 78/1 T B Thennakoon Mawatha, Sigiriya'), bookedBy: 'Varun', via: 'Agoda', notes: 'Late check-in (after midnight). Ask them to keep a meal.' },
    { checkIn: '2026-12-29', nights: 1, town: 'Kandy', name: 'Kandy Airbnb', link: '', map: maps('7.2657051245898145,80.61237084227618'), bookedBy: 'Vaibhav', via: 'Airbnb', notes: '' },
    { checkIn: '2026-12-30', nights: 2, town: 'Ella', name: 'Ella Airbnb', link: '', map: maps('6.872416019439697,81.0483169555664'), bookedBy: 'Varun', via: 'Airbnb', notes: 'NYE night here' },
    { checkIn: '2027-01-01', nights: 1, town: 'Hiriketiya', name: 'Hiriketiya Airbnb', link: '', map: maps('5.9748759,80.6957441'), bookedBy: 'Vaibhav', via: 'Airbnb', notes: 'LKR 3,000 balance to pay at check-in' },
    { checkIn: '2027-01-02', nights: 1, town: 'Ahangama', name: 'Ahangama Airbnb', link: '', map: '', bookedBy: 'Varun', via: 'Airbnb', notes: '' },
    { checkIn: '2027-01-03', nights: 1, town: 'Galle', name: 'Galle Airbnb', link: '', map: maps('6.041847,80.2081935'), bookedBy: 'Varun', via: 'Airbnb', notes: 'Private pool – confirm party is allowed' },
    { checkIn: '2027-01-04', nights: 1, town: 'Colombo', name: 'Not booked yet', link: '', map: '', bookedBy: '', via: '', notes: 'Early airport run 03:15' },
  ].map(s => ({ id: id(), ...s }));

  const ex = (date, town, description, amount, currency, paidBy, split, category, notes = '') =>
    ({ id: id(), date, town, description, amount, currency, paidBy, split, category, notes });
  const expenses = [
    ...FOUR.map(p => ex('2026-12-28', 'Before trip', `Flight – ${p}`, 23900, 'INR', p, [p], 'Flights', 'Assumed each paid own flight')),
    ex('2026-12-28', 'Before trip', 'Flight – Gagan (part)', 4700, 'INR', 'Vibhu', ['Gagan'], 'Flights'),
    ex('2026-12-28', 'Before trip', 'Flight – Gagan (part)', 23149, 'INR', 'Varun', ['Gagan'], 'Flights'),
    ex('2026-12-28', 'Before trip', 'Train to Chennai', 1005, 'INR', 'Vaibhav', FOUR, 'Transport'),
    ex('2027-01-05', 'Before trip', 'Train back to Bangalore', 823, 'INR', 'Vaibhav', ALL, 'Transport'),
    ex('2026-12-28', 'Before trip', 'Ravana', 45299, 'INR', 'Varun', ALL, 'Transport'),
    ex('2026-12-28', 'Before trip', 'Car', 11160, 'INR', 'Varun', ALL, 'Transport'),
    ex('2026-12-28', 'Before trip', 'Car – markup', 390, 'INR', 'Varun', ALL, 'Transport'),
    ex('2026-12-28', 'Sigiriya', 'Stay – Nethmi Homestay (Agoda)', 25.2, 'USD', 'Vaibhav', ALL, 'Stay', 'Booked by Varun on Vaibhav card'),
    ex('2026-12-29', 'Kandy', 'Stay – Kandy Airbnb', 3066, 'INR', 'Vaibhav', ALL, 'Stay'),
    ex('2026-12-30', 'Ella', 'Stay – Ella Airbnb (2 nights)', 7693, 'INR', 'Varun', ALL, 'Stay'),
    ex('2027-01-01', 'Hiriketiya', 'Stay – Hiriketiya advance', 10000, 'LKR', 'Vaibhav', ALL, 'Stay'),
    ex('2027-01-01', 'Hiriketiya', 'Stay – Hiriketiya balance at check-in', 3000, 'LKR', 'Vaibhav', ALL, 'Stay', 'Not paid yet – change payer if someone else pays'),
    ex('2027-01-02', 'Ahangama', 'Stay – Ahangama Airbnb', 3634, 'INR', 'Vaibhav', ALL, 'Stay', 'Booked by Varun on Vaibhav card'),
    ex('2027-01-03', 'Galle', 'Stay – Galle Airbnb', 4697, 'INR', 'Varun', ALL, 'Stay'),
  ];

  const g = q => maps(q + ', Sri Lanka');
  const food = [
    ['Kandy', 'Empire Café', 'Rice and curry, iced coffee', 'Near the Temple of the Tooth'],
    ['Nuwara Eliya', 'Grand Indian (Grand Hotel)', 'North Indian thali', 'Good lunch stop on 30 Dec'],
    ['Ella', 'Café Chill', 'Sri Lankan curry, kottu', 'Busy on NYE – book ahead'],
    ['Hiriketiya', 'Dots Bay House', 'Brunch bowls, coffee', 'Right on the bay'],
    ['Galle', "Pedlar's Inn Café", 'Coffee, ice cream', 'Inside Galle Fort'],
    ['Colombo', 'Ministry of Crab', 'Garlic chilli crab', 'Dutch Hospital – reserve; pricey'],
  ].map(([town, name, mustTry, notes]) => ({ id: id(), town, name, mustTry, link: g(name + ' ' + town), notes: notes + ' (suggested – verify)', addedBy: 'Claude', tried: false }));

  const todos = [
    ['Book Colombo stay (4 Jan)', 'Varun', '2026-12-10T20:00'],
    ['Check on eSIM for all 5', 'Varun', '2026-12-20T20:00'],
    ['Sri Lanka ETA approved for everyone', '', '2026-12-15T20:00'],
    ['Reserve NYE table in Ella', '', '2026-12-20T20:00'],
    ['Confirm rental car pickup, licence/permit, insurance and return', '', '2026-12-20T20:00'],
    ['Confirm Secret Jungle Party date/tickets (1 Jan)', '', '2026-12-26T20:00'],
    ['Book Unawatuna scuba/snorkel (3 Jan)', '', '2026-12-26T20:00'],
    ['Pay LKR 3,000 at Hiriketiya check-in', 'Vaibhav', '2027-01-01T14:00'],
    ['Download offline maps', '', '2026-12-27T20:00'],
    ['Pack: passport, cash, sunscreen, swimwear, torch, temple clothes + socks', '', '2026-12-27T20:00'],
    ['Confirm airport run 03:15 and car return', '', '2027-01-04T18:00'],
  ].map(([title, assignee, due]) => ({ id: id(), title, assignee, due, done: false, notes: '' }));

  return {
    version: 1,
    settings: { people: PEOPLE, rates: { INR: 1, USD: 90, LKR: 0.29 }, tripName: 'Sri Lanka 2026' },
    collections: { days, events, stays, places, food, expenses, todos },
  };
};
