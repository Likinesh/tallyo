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
  // Food and Dining (25)
  { merchant: 'UPI-SWIGGY-12345@ICICI', expectedCategory: 'Food and Dining' },
  { merchant: 'ZOMATO MEDIA PVT LTD', expectedCategory: 'Food and Dining' },
  { merchant: 'DOMINOS PIZZA INDIA', expectedCategory: 'Food and Dining' },
  { merchant: 'STARBUCKS COFFEE POS', expectedCategory: 'Food and Dining' },
  { merchant: 'THIRD WAVE COFFEE ROASTERS', expectedCategory: 'Food and Dining' },
  { merchant: 'MCDONALDS FAMILY REST', expectedCategory: 'Food and Dining' },
  { merchant: 'KFC RESTAURANT BLR', expectedCategory: 'Food and Dining' },
  { merchant: 'BURGER KING INDIA', expectedCategory: 'Food and Dining' },
  { merchant: 'CAFE COFFEE DAY', expectedCategory: 'Food and Dining' },
  { merchant: 'HALDIRAMS FOODS', expectedCategory: 'Food and Dining' },
  { merchant: 'BARBEQUE NATION', expectedCategory: 'Food and Dining' },
  { merchant: 'PIZZA HUT DELIVERY', expectedCategory: 'Food and Dining' },
  { merchant: 'SUBWAY SANDWICHES', expectedCategory: 'Food and Dining' },
  { merchant: 'CHAAYOS CAFE', expectedCategory: 'Food and Dining' },
  { merchant: 'SARAVANA BHAVAN HOTEL', expectedCategory: 'Food and Dining' },
  { merchant: 'MTR RESTAURANT', expectedCategory: 'Food and Dining' },
  { merchant: 'BIKANERVALA SWEETS', expectedCategory: 'Food and Dining' },
  { merchant: 'FAASOS FOOD', expectedCategory: 'Food and Dining' },
  { merchant: 'BEHROUZ BIRYANI', expectedCategory: 'Food and Dining' },
  { merchant: 'EATFIT MEALS', expectedCategory: 'Food and Dining' },
  { merchant: 'EAZYDINER PAY', expectedCategory: 'Food and Dining' },
  { merchant: 'BLUE TOKAI COFFEE', expectedCategory: 'Food and Dining' },
  { merchant: 'BASKIN ROBBINS', expectedCategory: 'Food and Dining' },
  { merchant: 'KFC INDIA PVT LTD', expectedCategory: 'Food and Dining' },
  { merchant: 'DUNKIN DONUTS', expectedCategory: 'Food and Dining' },

  // Groceries (20)
  { merchant: 'BIGBASKET DAILY', expectedCategory: 'Groceries' },
  { merchant: 'BLINKIT GROFERS', expectedCategory: 'Groceries' },
  { merchant: 'ZEPTO NOW', expectedCategory: 'Groceries' },
  { merchant: 'SWIGGY INSTAMART', expectedCategory: 'Groceries' },
  { merchant: 'DMART AVENUE SUPERMARTS', expectedCategory: 'Groceries' },
  { merchant: 'RELIANCE FRESH MART', expectedCategory: 'Groceries' },
  { merchant: 'RELIANCE SMART BAZAAR', expectedCategory: 'Groceries' },
  { merchant: 'MORE SUPERMARKET', expectedCategory: 'Groceries' },
  { merchant: 'SPENCERS RETAIL', expectedCategory: 'Groceries' },
  { merchant: 'NATURES BASKET', expectedCategory: 'Groceries' },
  { merchant: 'JIOMART GROCERIES', expectedCategory: 'Groceries' },
  { merchant: 'COUNTRY DELIGHT MILK', expectedCategory: 'Groceries' },
  { merchant: 'MILKBASKET', expectedCategory: 'Groceries' },
  { merchant: 'BB DAILY SUBSCRIPTION', expectedCategory: 'Groceries' },
  { merchant: 'STAR BAZAAR', expectedCategory: 'Groceries' },
  { merchant: 'SPAR HYPERMARKET', expectedCategory: 'Groceries' },
  { merchant: 'RATNADEEP SUPERMARKET', expectedCategory: 'Groceries' },
  { merchant: 'HERITAGE FRESH DAIRY', expectedCategory: 'Groceries' },
  { merchant: 'NANDINI MILK PARLOUR', expectedCategory: 'Groceries' },
  { merchant: 'FRESHTOHOME MEATS', expectedCategory: 'Groceries' },

  // Transport (20)
  { merchant: 'UBER INDIA SYSTEMS', expectedCategory: 'Transport' },
  { merchant: 'OLA CABS ANI TECH', expectedCategory: 'Transport' },
  { merchant: 'RAPIDO BIKE TAXI', expectedCategory: 'Transport' },
  { merchant: 'NAMMA YATRI AUTO', expectedCategory: 'Transport' },
  { merchant: 'BLUSMART MOBILITY', expectedCategory: 'Transport' },
  { merchant: 'DELHI METRO RAIL DMRC', expectedCategory: 'Transport' },
  { merchant: 'BMRCL NAMMA METRO', expectedCategory: 'Transport' },
  { merchant: 'MUMBAI METRO', expectedCategory: 'Transport' },
  { merchant: 'BMTC BUS PASS', expectedCategory: 'Transport' },
  { merchant: 'FASTAG TOLL NHAI', expectedCategory: 'Transport' },
  { merchant: 'PARKING AIRPORT', expectedCategory: 'Transport' },
  { merchant: 'UBER TRIP HELP', expectedCategory: 'Transport' },
  { merchant: 'OLA ELECTRIC RIDE', expectedCategory: 'Transport' },
  { merchant: 'INDRIVE RIDE', expectedCategory: 'Transport' },
  { merchant: 'MERU CABS', expectedCategory: 'Transport' },
  { merchant: 'CHENNAI METRO CMRL', expectedCategory: 'Transport' },
  { merchant: 'HYDERABAD METRO LNT', expectedCategory: 'Transport' },
  { merchant: 'UTS INDIAN RAILWAYS SUBURBAN', expectedCategory: 'Transport' },
  { merchant: 'CHALO BUS TICKET', expectedCategory: 'Transport' },
  { merchant: 'PORTER LOGISTICS', expectedCategory: 'Transport' },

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

  // Mobile and Internet (15)
  { merchant: 'RELIANCE JIO INFOCOMM', expectedCategory: 'Mobile and Internet' },
  { merchant: 'BHARTI AIRTEL PREPAID', expectedCategory: 'Mobile and Internet' },
  { merchant: 'AIRTEL XSTREAM FIBER', expectedCategory: 'Mobile and Internet' },
  { merchant: 'VODAFONE IDEA VI', expectedCategory: 'Mobile and Internet' },
  { merchant: 'ACT FIBERNET BROADBAND', expectedCategory: 'Mobile and Internet' },
  { merchant: 'JIOFIBER RECHARGE', expectedCategory: 'Mobile and Internet' },
  { merchant: 'BSNL BROADBAND', expectedCategory: 'Mobile and Internet' },
  { merchant: 'TATA PLAY FIBER', expectedCategory: 'Mobile and Internet' },
  { merchant: 'HATHWAY CABLE INTERNET', expectedCategory: 'Mobile and Internet' },
  { merchant: 'EXCITEL BROADBAND', expectedCategory: 'Mobile and Internet' },
  { merchant: 'AIRTEL POSTPAID BILL', expectedCategory: 'Mobile and Internet' },
  { merchant: 'JIO PREPAID 299', expectedCategory: 'Mobile and Internet' },
  { merchant: 'SPECTRA BROADBAND', expectedCategory: 'Mobile and Internet' },
  { merchant: 'YOU BROADBAND', expectedCategory: 'Mobile and Internet' },
  { merchant: 'MTNL TELECOM', expectedCategory: 'Mobile and Internet' },

  // Shopping (20)
  { merchant: 'AMAZON PAY INDIA', expectedCategory: 'Shopping' },
  { merchant: 'FLIPKART INTERNET', expectedCategory: 'Shopping' },
  { merchant: 'MYNTRA DESIGNS', expectedCategory: 'Shopping' },
  { merchant: 'AJIO RELIANCE RETAIL', expectedCategory: 'Shopping' },
  { merchant: 'MEESHO SHOPPING', expectedCategory: 'Shopping' },
  { merchant: 'NYKAA FASHION', expectedCategory: 'Shopping' },
  { merchant: 'DECATHLON SPORTS INDIA', expectedCategory: 'Shopping' },
  { merchant: 'IKEA INDIA FURNITURE', expectedCategory: 'Shopping' },
  { merchant: 'CROMA ELECTRONICS', expectedCategory: 'Shopping' },
  { merchant: 'RELIANCE DIGITAL', expectedCategory: 'Shopping' },
  { merchant: 'VIJAY SALES', expectedCategory: 'Shopping' },
  { merchant: 'WESTSIDE TRENT', expectedCategory: 'Shopping' },
  { merchant: 'ZARA INDIA', expectedCategory: 'Shopping' },
  { merchant: 'H AND M HENNES', expectedCategory: 'Shopping' },
  { merchant: 'UNIQLO INDIA', expectedCategory: 'Shopping' },
  { merchant: 'LENSKART EYEWEAR', expectedCategory: 'Shopping' },
  { merchant: 'TITAN COMPANY WATCHES', expectedCategory: 'Shopping' },
  { merchant: 'APPLE STORE ONLINE', expectedCategory: 'Shopping' },
  { merchant: 'PEPPERFRY FURNITURE', expectedCategory: 'Shopping' },
  { merchant: 'FIRSTCRY BABY', expectedCategory: 'Shopping' },

  // Health (15)
  { merchant: 'APOLLO PHARMACY', expectedCategory: 'Health' },
  { merchant: 'PHARMEASY MEDS', expectedCategory: 'Health' },
  { merchant: 'TATA 1MG HEALTHCARE', expectedCategory: 'Health' },
  { merchant: 'NETMEDS ONLINE', expectedCategory: 'Health' },
  { merchant: 'MEDPLUS PHARMACY', expectedCategory: 'Health' },
  { merchant: 'PRACTICEO PRACTO CONSULT', expectedCategory: 'Health' },
  { merchant: 'FORTIS HOSPITAL', expectedCategory: 'Health' },
  { merchant: 'MANIPAL HOSPITALS', expectedCategory: 'Health' },
  { merchant: 'MAX HEALTHCARE', expectedCategory: 'Health' },
  { merchant: 'DR LAL PATHLABS', expectedCategory: 'Health' },
  { merchant: 'THYROCARE LABS', expectedCategory: 'Health' },
  { merchant: 'CULT FIT GYM', expectedCategory: 'Health' },
  { merchant: 'GOLD GYM FITNESS', expectedCategory: 'Health' },
  { merchant: 'CLOVE DENTAL CLINIC', expectedCategory: 'Health' },
  { merchant: 'NARAYANA HEALTH', expectedCategory: 'Health' },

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

  // Entertainment & Subscriptions (30)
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
  { merchant: 'NETFLIX COM', expectedCategory: 'Subscriptions' },
  { merchant: 'SPOTIFY INDIA', expectedCategory: 'Subscriptions' },
  { merchant: 'AMAZON PRIME MEMBERSHIP', expectedCategory: 'Subscriptions' },
  { merchant: 'DISNEY HOTSTAR', expectedCategory: 'Subscriptions' },
  { merchant: 'SONYLIV SUBSCRIPTION', expectedCategory: 'Subscriptions' },
  { merchant: 'ZEE5 PREMIUM', expectedCategory: 'Subscriptions' },
  { merchant: 'YOUTUBE PREMIUM', expectedCategory: 'Subscriptions' },
  { merchant: 'GOOGLE ONE STORAGE', expectedCategory: 'Subscriptions' },
  { merchant: 'APPLE ICLOUD STORAGE', expectedCategory: 'Subscriptions' },
  { merchant: 'OPENAI CHATGPT', expectedCategory: 'Subscriptions' },
  { merchant: 'GITHUB COPILOT', expectedCategory: 'Subscriptions' },
  { merchant: 'NOTION LABS', expectedCategory: 'Subscriptions' },
  { merchant: 'MICROSOFT 365', expectedCategory: 'Subscriptions' },
  { merchant: 'ADOBE CREATIVE CLOUD', expectedCategory: 'Subscriptions' },
  { merchant: 'JIOCINEMA PREMIUM', expectedCategory: 'Subscriptions' },
  { merchant: 'AUDIBLE INDIA', expectedCategory: 'Subscriptions' },
  { merchant: 'KINDLE UNLIMITED', expectedCategory: 'Subscriptions' },
  { merchant: 'LINKEDIN PREMIUM', expectedCategory: 'Subscriptions' },
  { merchant: 'FIGMA SUBSCRIPTION', expectedCategory: 'Subscriptions' },
  { merchant: 'DROPBOX PLUS', expectedCategory: 'Subscriptions' },

  // Utilities & Insurance & Education & Personal Care (35)
  { merchant: 'BESCOM ELECTRICITY BILL', expectedCategory: 'Utilities' },
  { merchant: 'MSEDCL MAHAVITARAN', expectedCategory: 'Utilities' },
  { merchant: 'TATA POWER DDL', expectedCategory: 'Utilities' },
  { merchant: 'ADANI ELECTRICITY', expectedCategory: 'Utilities' },
  { merchant: 'BWSSB WATER BILL', expectedCategory: 'Utilities' },
  { merchant: 'INDANE GAS LPG', expectedCategory: 'Utilities' },
  { merchant: 'HP GAS CYLINDER', expectedCategory: 'Utilities' },
  { merchant: 'BHARAT GAS BOOKING', expectedCategory: 'Utilities' },
  { merchant: 'MAHANAGAR GAS PIPELINE', expectedCategory: 'Utilities' },
  { merchant: 'NOIDA POWER NPCL', expectedCategory: 'Utilities' },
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
  { merchant: 'UDEMY COURSES', expectedCategory: 'Education' },
  { merchant: 'COURSERA ORG', expectedCategory: 'Education' },
  { merchant: 'UNACADEMY PLUS', expectedCategory: 'Education' },
  { merchant: 'CROSSWORD BOOKSTORE', expectedCategory: 'Education' },
  { merchant: 'SAPNA BOOK HOUSE', expectedCategory: 'Education' },
  { merchant: 'NYKAA BEAUTY COSMETICS', expectedCategory: 'Personal Care' },
  { merchant: 'URBAN COMPANY SALON', expectedCategory: 'Personal Care' },
  { merchant: 'LAKME SALON', expectedCategory: 'Personal Care' },
  { merchant: 'NATURALS SALON', expectedCategory: 'Personal Care' },
  { merchant: 'BATH AND BODY WORKS', expectedCategory: 'Personal Care' },
  { merchant: 'SEPHORA INDIA', expectedCategory: 'Personal Care' },
  { merchant: 'MAMA EARTH PERSONAL', expectedCategory: 'Personal Care' },
  { merchant: 'KAYA SKIN CLINIC', expectedCategory: 'Personal Care' },
  { merchant: 'KETTO DONATION', expectedCategory: 'Gifts and Donations' },
  { merchant: 'MILAAP CHARITY', expectedCategory: 'Gifts and Donations' },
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
      { id: 'c-food', name: 'Food and Dining' },
      { id: 'c-groc', name: 'Groceries' },
      { id: 'c-shop', name: 'Shopping' },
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
