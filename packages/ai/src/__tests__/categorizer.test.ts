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

  // Fuel (15)
  { merchant: 'INDIAN OIL PETROL PUMP', expectedCategory: 'Fuel' },
  { merchant: 'IOCL FUEL STATION', expectedCategory: 'Fuel' },
  { merchant: 'BHARAT PETROLEUM BPCL', expectedCategory: 'Fuel' },
  { merchant: 'HINDUSTAN PETROLEUM HPCL', expectedCategory: 'Fuel' },
  { merchant: 'SHELL INDIA PETROL', expectedCategory: 'Fuel' },
  { merchant: 'NAYARA ENERGY FUEL', expectedCategory: 'Fuel' },
  { merchant: 'JIO BP FUEL', expectedCategory: 'Fuel' },
  { merchant: 'HP PAY PETROL', expectedCategory: 'Fuel' },
  { merchant: 'BPCL SMARTFLEET', expectedCategory: 'Fuel' },
  { merchant: 'INDIAN OIL DIESEL', expectedCategory: 'Fuel' },
  { merchant: 'CNG STATION MAHANAGAR', expectedCategory: 'Fuel' },
  { merchant: 'IGL CNG PUMP', expectedCategory: 'Fuel' },
  { merchant: 'RELIANCE PETROLEUM', expectedCategory: 'Fuel' },
  { merchant: 'ESSAR PETROL PUMP', expectedCategory: 'Fuel' },
  { merchant: 'ATHER GRID EV CHARGING', expectedCategory: 'Fuel' },

  // Mobile & Internet (15)
  { merchant: 'RELIANCE JIO INFOCOMM', expectedCategory: 'Mobile & Internet' },
  { merchant: 'BHARTI AIRTEL PREPAID', expectedCategory: 'Mobile & Internet' },
  { merchant: 'AIRTEL XSTREAM FIBER', expectedCategory: 'Mobile & Internet' },
  { merchant: 'VODAFONE IDEA VI', expectedCategory: 'Mobile & Internet' },
  { merchant: 'ACT FIBERNET BROADBAND', expectedCategory: 'Mobile & Internet' },
  { merchant: 'JIOFIBER RECHARGE', expectedCategory: 'Mobile & Internet' },
  { merchant: 'BSNL BROADBAND', expectedCategory: 'Mobile & Internet' },
  { merchant: 'TATA PLAY FIBER', expectedCategory: 'Mobile & Internet' },
  { merchant: 'HATHWAY CABLE INTERNET', expectedCategory: 'Mobile & Internet' },
  { merchant: 'EXCITEL BROADBAND', expectedCategory: 'Mobile & Internet' },
  { merchant: 'AIRTEL POSTPAID BILL', expectedCategory: 'Mobile & Internet' },
  { merchant: 'JIO PREPAID 299', expectedCategory: 'Mobile & Internet' },
  { merchant: 'SPECTRA BROADBAND', expectedCategory: 'Mobile & Internet' },
  { merchant: 'YOU BROADBAND', expectedCategory: 'Mobile & Internet' },
  { merchant: 'MTNL TELECOM', expectedCategory: 'Mobile & Internet' },

  // Shopping & Personal (20)
  { merchant: 'AMAZON PAY INDIA', expectedCategory: 'Shopping & Personal' },
  { merchant: 'FLIPKART INTERNET', expectedCategory: 'Shopping & Personal' },
  { merchant: 'MYNTRA DESIGNS', expectedCategory: 'Shopping & Personal' },
  { merchant: 'AJIO RELIANCE RETAIL', expectedCategory: 'Shopping & Personal' },
  { merchant: 'MEESHO SHOPPING', expectedCategory: 'Shopping & Personal' },
  { merchant: 'NYKAA FASHION', expectedCategory: 'Shopping & Personal' },
  { merchant: 'DECATHLON SPORTS INDIA', expectedCategory: 'Shopping & Personal' },
  { merchant: 'IKEA INDIA FURNITURE', expectedCategory: 'Shopping & Personal' },
  { merchant: 'CROMA ELECTRONICS', expectedCategory: 'Shopping & Personal' },
  { merchant: 'RELIANCE DIGITAL', expectedCategory: 'Shopping & Personal' },
  { merchant: 'VIJAY SALES', expectedCategory: 'Shopping & Personal' },
  { merchant: 'WESTSIDE TRENT', expectedCategory: 'Shopping & Personal' },
  { merchant: 'ZARA INDIA', expectedCategory: 'Shopping & Personal' },
  { merchant: 'H AND M HENNES', expectedCategory: 'Shopping & Personal' },
  { merchant: 'UNIQLO INDIA', expectedCategory: 'Shopping & Personal' },
  { merchant: 'LENSKART EYEWEAR', expectedCategory: 'Shopping & Personal' },
  { merchant: 'TITAN COMPANY WATCHES', expectedCategory: 'Shopping & Personal' },
  { merchant: 'APPLE STORE ONLINE', expectedCategory: 'Shopping & Personal' },
  { merchant: 'PEPPERFRY FURNITURE', expectedCategory: 'Shopping & Personal' },
  { merchant: 'FIRSTCRY BABY', expectedCategory: 'Shopping & Personal' },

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

  // Intercity Travel (15)
  { merchant: 'IRCTC RAIL CONNECT', expectedCategory: 'Intercity Travel' },
  { merchant: 'INDIGO AIRLINES 6E', expectedCategory: 'Intercity Travel' },
  { merchant: 'AIR INDIA EXPRESS', expectedCategory: 'Intercity Travel' },
  { merchant: 'MAKEMYTRIP INDIA', expectedCategory: 'Intercity Travel' },
  { merchant: 'GOIBIBO TRAVEL', expectedCategory: 'Intercity Travel' },
  { merchant: 'CLEARTRIP PVT LTD', expectedCategory: 'Intercity Travel' },
  { merchant: 'REDBUS TICKETING', expectedCategory: 'Intercity Travel' },
  { merchant: 'ABHIBUS SERVICES', expectedCategory: 'Intercity Travel' },
  { merchant: 'OYO ROOMS HOTEL', expectedCategory: 'Intercity Travel' },
  { merchant: 'AIRBNB PAYMENTS', expectedCategory: 'Intercity Travel' },
  { merchant: 'BOOKING COM HOTEL', expectedCategory: 'Intercity Travel' },
  { merchant: 'AKASA AIR', expectedCategory: 'Intercity Travel' },
  { merchant: 'SPICEJET AIRLINES', expectedCategory: 'Intercity Travel' },
  { merchant: 'TAJ HOTELS IHCL', expectedCategory: 'Intercity Travel' },
  { merchant: 'IXIGO TRAVEL', expectedCategory: 'Intercity Travel' },

  // Entertainment & Digital Subscriptions (30)
  { merchant: 'BOOKMYSHOW CINEMA', expectedCategory: 'Entertainment' },
  { merchant: 'PVR INOX CINEMAS', expectedCategory: 'Entertainment' },
  { merchant: 'CINEPOLIS INDIA', expectedCategory: 'Entertainment' },
  { merchant: 'STEAM GAMES VALVE', expectedCategory: 'Entertainment' },
  { merchant: 'PLAYSTATION STORE', expectedCategory: 'Entertainment' },
  { merchant: 'PAYTM INSIDER EVENTS', expectedCategory: 'Entertainment' },
  { merchant: 'WONDERLA AMUSEMENT', expectedCategory: 'Entertainment' },
  { merchant: 'IMAGICAA PARK', expectedCategory: 'Entertainment' },
  { merchant: 'XBOX GAME PASS', expectedCategory: 'Entertainment' },
  { merchant: 'NINTENDO ESHOP', expectedCategory: 'Entertainment' },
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
  { merchant: 'BESCOM ELECTRICITY BILL', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'MSEDCL MAHAVITARAN', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'TATA POWER DDL', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'ADANI ELECTRICITY', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'BWSSB WATER BILL', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'INDANE GAS LPG', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'HP GAS CYLINDER', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'BHARAT GAS BOOKING', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'MAHANAGAR GAS PIPELINE', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'NOIDA POWER NPCL', expectedCategory: 'Utilities & Connectivity' },
  { merchant: 'LIC OF INDIA PREMIUM', expectedCategory: 'Insurance & Protection' },
  { merchant: 'HDFC ERGO INSURANCE', expectedCategory: 'Insurance & Protection' },
  { merchant: 'ICICI LOMBARD', expectedCategory: 'Insurance & Protection' },
  { merchant: 'ACKO GENERAL INSURANCE', expectedCategory: 'Insurance & Protection' },
  { merchant: 'DIGIT INSURANCE', expectedCategory: 'Insurance & Protection' },
  { merchant: 'STAR HEALTH INSURANCE', expectedCategory: 'Insurance & Protection' },
  { merchant: 'POLICYBAZAAR', expectedCategory: 'Insurance & Protection' },
  { merchant: 'MAX LIFE INSURANCE', expectedCategory: 'Insurance & Protection' },
  { merchant: 'SBI LIFE INSURANCE', expectedCategory: 'Insurance & Protection' },
  { merchant: 'TATA AIA LIFE', expectedCategory: 'Insurance & Protection' },
  { merchant: 'UDEMY COURSES', expectedCategory: 'Education & Learning' },
  { merchant: 'COURSERA ORG', expectedCategory: 'Education & Learning' },
  { merchant: 'UNACADEMY PLUS', expectedCategory: 'Education & Learning' },
  { merchant: 'CROSSWORD BOOKSTORE', expectedCategory: 'Education & Learning' },
  { merchant: 'SAPNA BOOK HOUSE', expectedCategory: 'Education & Learning' },
  { merchant: 'NYKAA BEAUTY COSMETICS', expectedCategory: 'Personal Services' },
  { merchant: 'URBAN COMPANY SALON', expectedCategory: 'Personal Services' },
  { merchant: 'LAKME SALON', expectedCategory: 'Personal Services' },
  { merchant: 'NATURALS SALON', expectedCategory: 'Personal Services' },
  { merchant: 'BATH AND BODY WORKS', expectedCategory: 'Personal Services' },
  { merchant: 'SEPHORA INDIA', expectedCategory: 'Personal Services' },
  { merchant: 'MAMA EARTH PERSONAL', expectedCategory: 'Personal Services' },
  { merchant: 'KAYA SKIN CLINIC', expectedCategory: 'Personal Services' },
  { merchant: 'KETTO DONATION', expectedCategory: 'Gifts & Social' },
  { merchant: 'MILAAP CHARITY', expectedCategory: 'Gifts & Social' },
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
      { id: 'c-shop', name: 'Shopping & Personal' },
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
