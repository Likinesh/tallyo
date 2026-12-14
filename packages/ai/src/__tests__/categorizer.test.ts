import { describe, expect, it } from 'vitest';
import {
  OnDeviceClassifier,
  categorizeMerchant,
  evaluateDictionaryAccuracy,
  normalizeMerchant,
  type CategorizationInput,
} from '../index.js';

// 200+ labeled Indian merchant strings spanning realistic UPI/POS/bank formats
const MERCHANT_200_FIXTURE: readonly { merchant: string; expectedCategory: string }[] = [
  // Food & Dining (25)
  { merchant: 'UPI-SWIGGY-12345@ICICI', expectedCategory: 'Food & Dining' },
  { merchant: 'ZOMATO MEDIA PVT LTD', expectedCategory: 'Food & Dining' },
  { merchant: 'DOMINOS PIZZA INDIA', expectedCategory: 'Food & Dining' },
  { merchant: 'STARBUCKS COFFEE POS', expectedCategory: 'Food & Dining' },
  { merchant: 'THIRD WAVE COFFEE ROASTERS', expectedCategory: 'Food & Dining' },
  { merchant: 'MCDONALDS FAMILY REST', expectedCategory: 'Food & Dining' },
  { merchant: 'KFC RESTAURANT BLR', expectedCategory: 'Food & Dining' },
  { merchant: 'BURGER KING INDIA', expectedCategory: 'Food & Dining' },
  { merchant: 'CAFE COFFEE DAY', expectedCategory: 'Food & Dining' },
  { merchant: 'HALDIRAMS FOODS', expectedCategory: 'Food & Dining' },
  { merchant: 'BARBEQUE NATION', expectedCategory: 'Food & Dining' },
  { merchant: 'PIZZA HUT DELIVERY', expectedCategory: 'Food & Dining' },
  { merchant: 'SUBWAY SANDWICHES', expectedCategory: 'Food & Dining' },
  { merchant: 'CHAAYOS CAFE', expectedCategory: 'Food & Dining' },
  { merchant: 'SARAVANA BHAVAN HOTEL', expectedCategory: 'Food & Dining' },
  { merchant: 'MTR RESTAURANT', expectedCategory: 'Food & Dining' },
  { merchant: 'BIKANERVALA SWEETS', expectedCategory: 'Food & Dining' },
  { merchant: 'FAASOS FOOD', expectedCategory: 'Food & Dining' },
  { merchant: 'BEHROUZ BIRYANI', expectedCategory: 'Food & Dining' },
  { merchant: 'EATFIT MEALS', expectedCategory: 'Food & Dining' },
  { merchant: 'EAZYDINER PAY', expectedCategory: 'Food & Dining' },
  { merchant: 'BLUE TOKAI COFFEE', expectedCategory: 'Food & Dining' },
  { merchant: 'BASKIN ROBBINS', expectedCategory: 'Food & Dining' },
  { merchant: 'KFC INDIA PVT LTD', expectedCategory: 'Food & Dining' },
  { merchant: 'DUNKIN DONUTS', expectedCategory: 'Food & Dining' },

  // Groceries & Household (20)
  { merchant: 'BIGBASKET DAILY', expectedCategory: 'Groceries & Household' },
  { merchant: 'BLINKIT GROFERS', expectedCategory: 'Groceries & Household' },
  { merchant: 'ZEPTO NOW', expectedCategory: 'Groceries & Household' },
  { merchant: 'SWIGGY INSTAMART', expectedCategory: 'Groceries & Household' },
  { merchant: 'DMART AVENUE SUPERMARTS', expectedCategory: 'Groceries & Household' },
  { merchant: 'RELIANCE FRESH MART', expectedCategory: 'Groceries & Household' },
  { merchant: 'RELIANCE SMART BAZAAR', expectedCategory: 'Groceries & Household' },
  { merchant: 'MORE SUPERMARKET', expectedCategory: 'Groceries & Household' },
  { merchant: 'SPENCERS RETAIL', expectedCategory: 'Groceries & Household' },
  { merchant: 'NATURES BASKET', expectedCategory: 'Groceries & Household' },
  { merchant: 'JIOMART GROCERIES', expectedCategory: 'Groceries & Household' },
  { merchant: 'COUNTRY DELIGHT MILK', expectedCategory: 'Groceries & Household' },
  { merchant: 'MILKBASKET', expectedCategory: 'Groceries & Household' },
  { merchant: 'BB DAILY SUBSCRIPTION', expectedCategory: 'Groceries & Household' },
  { merchant: 'STAR BAZAAR', expectedCategory: 'Groceries & Household' },
  { merchant: 'SPAR HYPERMARKET', expectedCategory: 'Groceries & Household' },
  { merchant: 'RATNADEEP SUPERMARKET', expectedCategory: 'Groceries & Household' },
  { merchant: 'HERITAGE FRESH DAIRY', expectedCategory: 'Groceries & Household' },
  { merchant: 'NANDINI MILK PARLOUR', expectedCategory: 'Groceries & Household' },
  { merchant: 'FRESHTOHOME MEATS', expectedCategory: 'Groceries & Household' },

  // Transportation (20)
  { merchant: 'UBER INDIA SYSTEMS', expectedCategory: 'Transportation' },
  { merchant: 'OLA CABS ANI TECH', expectedCategory: 'Transportation' },
  { merchant: 'RAPIDO BIKE TAXI', expectedCategory: 'Transportation' },
  { merchant: 'NAMMA YATRI AUTO', expectedCategory: 'Transportation' },
  { merchant: 'BLUSMART MOBILITY', expectedCategory: 'Transportation' },
  { merchant: 'DELHI METRO RAIL DMRC', expectedCategory: 'Transportation' },
  { merchant: 'BMRCL NAMMA METRO', expectedCategory: 'Transportation' },
  { merchant: 'MUMBAI METRO', expectedCategory: 'Transportation' },
  { merchant: 'BMTC BUS PASS', expectedCategory: 'Transportation' },
  { merchant: 'FASTAG TOLL NHAI', expectedCategory: 'Transportation' },
  { merchant: 'PARKING AIRPORT', expectedCategory: 'Transportation' },
  { merchant: 'UBER TRIP HELP', expectedCategory: 'Transportation' },
  { merchant: 'OLA ELECTRIC RIDE', expectedCategory: 'Transportation' },
  { merchant: 'INDRIVE RIDE', expectedCategory: 'Transportation' },
  { merchant: 'MERU CABS', expectedCategory: 'Transportation' },
  { merchant: 'CHENNAI METRO CMRL', expectedCategory: 'Transportation' },
  { merchant: 'HYDERABAD METRO LNT', expectedCategory: 'Transportation' },
  { merchant: 'UTS INDIAN RAILWAYS SUBURBAN', expectedCategory: 'Transportation' },
  { merchant: 'CHALO BUS TICKET', expectedCategory: 'Transportation' },
  { merchant: 'PORTER LOGISTICS', expectedCategory: 'Transportation' },

  // Fuel & Parking (15)
  { merchant: 'INDIAN OIL PETROL PUMP', expectedCategory: 'Fuel & Parking' },
  { merchant: 'IOCL FUEL STATION', expectedCategory: 'Fuel & Parking' },
  { merchant: 'BHARAT PETROLEUM BPCL', expectedCategory: 'Fuel & Parking' },
  { merchant: 'HINDUSTAN PETROLEUM HPCL', expectedCategory: 'Fuel & Parking' },
  { merchant: 'SHELL INDIA PETROL', expectedCategory: 'Fuel & Parking' },
  { merchant: 'NAYARA ENERGY FUEL', expectedCategory: 'Fuel & Parking' },
  { merchant: 'JIO BP FUEL', expectedCategory: 'Fuel & Parking' },
  { merchant: 'HP PAY PETROL', expectedCategory: 'Fuel & Parking' },
  { merchant: 'BPCL SMARTFLEET', expectedCategory: 'Fuel & Parking' },
  { merchant: 'INDIAN OIL DIESEL', expectedCategory: 'Fuel & Parking' },
  { merchant: 'CNG STATION MAHANAGAR', expectedCategory: 'Fuel & Parking' },
  { merchant: 'IGL CNG PUMP', expectedCategory: 'Fuel & Parking' },
  { merchant: 'RELIANCE PETROLEUM', expectedCategory: 'Fuel & Parking' },
  { merchant: 'ESSAR PETROL PUMP', expectedCategory: 'Fuel & Parking' },
  { merchant: 'ATHER GRID EV CHARGING', expectedCategory: 'Fuel & Parking' },

  // Mobile & Broadband (15)
  { merchant: 'RELIANCE JIO INFOCOMM', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'BHARTI AIRTEL PREPAID', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'AIRTEL XSTREAM FIBER', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'VODAFONE IDEA VI', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'ACT FIBERNET BROADBAND', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'JIOFIBER RECHARGE', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'BSNL BROADBAND', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'TATA PLAY FIBER', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'HATHWAY CABLE INTERNET', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'EXCITEL BROADBAND', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'AIRTEL POSTPAID BILL', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'JIO PREPAID 299', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'SPECTRA BROADBAND', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'YOU BROADBAND', expectedCategory: 'Mobile & Broadband' },
  { merchant: 'MTNL TELECOM', expectedCategory: 'Mobile & Broadband' },

  // Shopping & Personal Care (20)
  { merchant: 'AMAZON PAY INDIA', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'FLIPKART INTERNET', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'MYNTRA DESIGNS', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'AJIO RELIANCE RETAIL', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'MEESHO SHOPPING', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'NYKAA FASHION', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'DECATHLON SPORTS INDIA', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'IKEA INDIA FURNITURE', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'CROMA ELECTRONICS', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'RELIANCE DIGITAL', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'VIJAY SALES', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'WESTSIDE TRENT', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'ZARA INDIA', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'H AND M HENNES', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'UNIQLO INDIA', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'LENSKART EYEWEAR', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'TITAN COMPANY WATCHES', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'APPLE STORE ONLINE', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'PEPPERFRY FURNITURE', expectedCategory: 'Shopping & Personal Care' },
  { merchant: 'FIRSTCRY BABY', expectedCategory: 'Shopping & Personal Care' },

  // Health & Medical (15)
  { merchant: 'APOLLO PHARMACY', expectedCategory: 'Health & Medical' },
  { merchant: 'PHARMEASY MEDS', expectedCategory: 'Health & Medical' },
  { merchant: 'TATA 1MG HEALTHCARE', expectedCategory: 'Health & Medical' },
  { merchant: 'NETMEDS ONLINE', expectedCategory: 'Health & Medical' },
  { merchant: 'MEDPLUS PHARMACY', expectedCategory: 'Health & Medical' },
  { merchant: 'PRACTICEO PRACTO CONSULT', expectedCategory: 'Health & Medical' },
  { merchant: 'FORTIS HOSPITAL', expectedCategory: 'Health & Medical' },
  { merchant: 'MANIPAL HOSPITALS', expectedCategory: 'Health & Medical' },
  { merchant: 'MAX HEALTHCARE', expectedCategory: 'Health & Medical' },
  { merchant: 'DR LAL PATHLABS', expectedCategory: 'Health & Medical' },
  { merchant: 'THYROCARE LABS', expectedCategory: 'Health & Medical' },
  { merchant: 'CULT FIT GYM', expectedCategory: 'Health & Medical' },
  { merchant: 'GOLD GYM FITNESS', expectedCategory: 'Health & Medical' },
  { merchant: 'CLOVE DENTAL CLINIC', expectedCategory: 'Health & Medical' },
  { merchant: 'NARAYANA HEALTH', expectedCategory: 'Health & Medical' },

  // Travel (15)
  { merchant: 'IRCTC RAIL CONNECT', expectedCategory: 'Travel' },
  { merchant: 'INDIGO AIRLINES 6E', expectedCategory: 'Travel' },
  { merchant: 'AIR INDIA EXPRESS', expectedCategory: 'Travel' },
  { merchant: 'MAKEMYTRIP INDIA', expectedCategory: 'Travel' },
  { merchant: 'GOIBIBO TRAVEL', expectedCategory: 'Travel' },
  { merchant: 'CLEARTRIP PVT LTD', expectedCategory: 'Travel' },
  { merchant: 'REDBUS TICKETING', expectedCategory: 'Travel' },
  { merchant: 'ABHIBUS SERVICES', expectedCategory: 'Travel' },
  { merchant: 'OYO ROOMS HOTEL', expectedCategory: 'Travel' },
  { merchant: 'AIRBNB PAYMENTS', expectedCategory: 'Travel' },
  { merchant: 'BOOKING COM HOTEL', expectedCategory: 'Travel' },
  { merchant: 'AKASA AIR', expectedCategory: 'Travel' },
  { merchant: 'SPICEJET AIRLINES', expectedCategory: 'Travel' },
  { merchant: 'TAJ HOTELS IHCL', expectedCategory: 'Travel' },
  { merchant: 'IXIGO TRAVEL', expectedCategory: 'Travel' },

  // Entertainment & Digital Subscriptions (30)
  { merchant: 'BOOKMYSHOW CINEMA', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'PVR INOX CINEMAS', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'CINEPOLIS INDIA', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'STEAM GAMES VALVE', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'PLAYSTATION STORE', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'PAYTM INSIDER EVENTS', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'WONDERLA AMUSEMENT', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'IMAGICAA PARK', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'XBOX GAME PASS', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'NINTENDO ESHOP', expectedCategory: 'Movies, Events & Games' },
  { merchant: 'NETFLIX COM', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'SPOTIFY INDIA', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'AMAZON PRIME MEMBERSHIP', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'DISNEY HOTSTAR', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'SONYLIV SUBSCRIPTION', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'ZEE5 PREMIUM', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'YOUTUBE PREMIUM', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'GOOGLE ONE STORAGE', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'APPLE ICLOUD STORAGE', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'OPENAI CHATGPT', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'GITHUB COPILOT', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'NOTION LABS', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'MICROSOFT 365', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'ADOBE CREATIVE CLOUD', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'JIOCINEMA PREMIUM', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'AUDIBLE INDIA', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'KINDLE UNLIMITED', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'LINKEDIN PREMIUM', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'FIGMA SUBSCRIPTION', expectedCategory: 'Digital Subscriptions' },
  { merchant: 'DROPBOX PLUS', expectedCategory: 'Digital Subscriptions' },

  // Utilities, insurance, education, and personal services (35)
  { merchant: 'BESCOM ELECTRICITY BILL', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'MSEDCL MAHAVITARAN', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'TATA POWER DDL', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'ADANI ELECTRICITY', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'BWSSB WATER BILL', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'INDANE GAS LPG', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'HP GAS CYLINDER', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'BHARAT GAS BOOKING', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'MAHANAGAR GAS PIPELINE', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'NOIDA POWER NPCL', expectedCategory: 'Electricity, Water & Gas' },
  { merchant: 'LIC OF INDIA PREMIUM', expectedCategory: 'Insurance' },
  { merchant: 'HDFC ERGO INSURANCE', expectedCategory: 'Insurance' },
  { merchant: 'ICICI LOMBARD', expectedCategory: 'Insurance' },
  { merchant: 'ACKO GENERAL INSURANCE', expectedCategory: 'Insurance' },
  { merchant: 'DIGIT INSURANCE', expectedCategory: 'Insurance' },
  { merchant: 'STAR HEALTH INSURANCE', expectedCategory: 'Insurance' },
  { merchant: 'POLICYBAZAAR', expectedCategory: 'Insurance' },
  { merchant: 'MAX LIFE INSURANCE', expectedCategory: 'Insurance' },
  { merchant: 'SBI LIFE INSURANCE', expectedCategory: 'Insurance' },
  { merchant: 'TATA AIA LIFE', expectedCategory: 'Insurance' },
  { merchant: 'UDEMY COURSES', expectedCategory: 'Courses & Books' },
  { merchant: 'COURSERA ORG', expectedCategory: 'Courses & Books' },
  { merchant: 'UNACADEMY PLUS', expectedCategory: 'Courses & Books' },
  { merchant: 'CROSSWORD BOOKSTORE', expectedCategory: 'Courses & Books' },
  { merchant: 'SAPNA BOOK HOUSE', expectedCategory: 'Courses & Books' },
  { merchant: 'NYKAA BEAUTY COSMETICS', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'URBAN COMPANY SALON', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'LAKME SALON', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'NATURALS SALON', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'BATH AND BODY WORKS', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'SEPHORA INDIA', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'MAMA EARTH PERSONAL', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'KAYA SKIN CLINIC', expectedCategory: 'Salon, Laundry & Repairs' },
  { merchant: 'KETTO DONATION', expectedCategory: 'Donations' },
  { merchant: 'MILAAP CHARITY', expectedCategory: 'Donations' },
];

describe('merchant normalizer, dictionary, and categorization pipeline (T3.1, T3.2)', () => {
  it('normalizes noisy bank/UPI strings cleanly', () => {
    expect(normalizeMerchant('UPI-SWIGGY-123456 PVT LTD')).toBe('swiggy');
    expect(normalizeMerchant('  POS  ZOMATO   INDIA  LIMITED  ')).toBe('zomato');
  });

  it('achieves >= 90% top-1 accuracy on 200+ labeled merchant fixture', () => {
    expect(MERCHANT_200_FIXTURE.length).toBeGreaterThanOrEqual(200);
    const result = evaluateDictionaryAccuracy(MERCHANT_200_FIXTURE);
    expect(result.accuracy).toBeGreaterThanOrEqual(0.9);
  });

  it('follows pipeline order: user rules -> 12m history -> dictionary -> on-device classifier', async () => {
    const categories = [
      { id: 'c-food', name: 'Food & Dining' },
      { id: 'c-groc', name: 'Groceries & Household' },
      { id: 'c-shop', name: 'Shopping & Personal Care' },
    ];

    // 1. User rule wins over dictionary
    const resRule = await categorizeMerchant({
      merchant: 'Amazon Fresh',
      amountMinor: -50000,
      occurredOn: '2026-12-06',
      categories,
      userRules: [{ pattern: 'amazon fresh', categoryId: 'c-groc' }],
      history: [],
    });
    expect(resRule.categoryId).toBe('c-groc');
    expect(resRule.source).toBe('user_rule');
    expect(resRule.confidence).toBe(1);

    // 2. History >= 80% of >= 3 past transactions in last 12 months
    const history: CategorizationInput['history'] = [
      { merchant: 'Local Corner Store', categoryId: 'c-groc', occurredOn: '2026-11-01' },
      { merchant: 'Local Corner Store', categoryId: 'c-groc', occurredOn: '2026-11-10' },
      { merchant: 'Local Corner Store', categoryId: 'c-groc', occurredOn: '2026-11-20' },
    ];
    const resHist = await categorizeMerchant({
      merchant: 'Local Corner Store 42',
      amountMinor: -12000,
      occurredOn: '2026-12-06',
      categories,
      userRules: [],
      history,
    });
    expect(resHist.categoryId).toBe('c-groc');
    expect(resHist.source).toBe('history');

    // 3. On-device TF-IDF logistic classifier trains from corrected samples and generalizes
    const classifier = new OnDeviceClassifier();
    classifier.train([
      { merchant: 'darshini tiffin center', categoryId: 'c-food' },
      { merchant: 'udupi tiffin hotel', categoryId: 'c-food' },
      { merchant: 'sagar tiffin darshini', categoryId: 'c-food' },
      { merchant: 'shree kirana bhandar', categoryId: 'c-groc' },
      { merchant: 'ganesh kirana store', categoryId: 'c-groc' },
      { merchant: 'lakshmi kirana mart', categoryId: 'c-groc' },
    ]);
    const serialized = classifier.exportWeights();
    const restored = OnDeviceClassifier.fromWeights(serialized);
    const pred = restored.predict('new udupi tiffin');
    expect(pred?.categoryId).toBe('c-food');
  });
});
