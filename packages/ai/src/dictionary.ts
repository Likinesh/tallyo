/** Built-in merchant keyword dictionary mapping normalized merchant substrings to canonical category names. */
export const MERCHANT_DICTIONARY: readonly { pattern: string; categoryName: string }[] = [
  // Groceries & Household (check multi-word grocery brands before single-word food brands like swiggy!)
  { pattern: 'swiggy instamart', categoryName: 'Groceries & Household' },
  { pattern: 'instamart', categoryName: 'Groceries & Household' },
  { pattern: 'bigbasket', categoryName: 'Groceries & Household' },
  { pattern: 'bb daily', categoryName: 'Groceries & Household' },
  { pattern: 'blinkit', categoryName: 'Groceries & Household' },
  { pattern: 'grofers', categoryName: 'Groceries & Household' },
  { pattern: 'zepto', categoryName: 'Groceries & Household' },
  { pattern: 'dmart', categoryName: 'Groceries & Household' },
  { pattern: 'avenue supermarts', categoryName: 'Groceries & Household' },
  { pattern: 'reliance fresh', categoryName: 'Groceries & Household' },
  { pattern: 'smart bazaar', categoryName: 'Groceries & Household' },
  { pattern: 'more supermarket', categoryName: 'Groceries & Household' },
  { pattern: 'spencers', categoryName: 'Groceries & Household' },
  { pattern: 'natures basket', categoryName: 'Groceries & Household' },
  { pattern: 'jiomart', categoryName: 'Groceries & Household' },
  { pattern: 'country delight', categoryName: 'Groceries & Household' },
  { pattern: 'milkbasket', categoryName: 'Groceries & Household' },
  { pattern: 'star bazaar', categoryName: 'Groceries & Household' },
  { pattern: 'spar hypermarket', categoryName: 'Groceries & Household' },
  { pattern: 'ratnadeep', categoryName: 'Groceries & Household' },
  { pattern: 'heritage fresh', categoryName: 'Groceries & Household' },
  { pattern: 'nandini milk', categoryName: 'Groceries & Household' },
  { pattern: 'freshtohome', categoryName: 'Groceries & Household' },
  { pattern: 'supermarket', categoryName: 'Groceries & Household' },
  { pattern: 'kirana', categoryName: 'Groceries & Household' },

  // Food & Dining
  { pattern: 'swiggy', categoryName: 'Food & Dining' },
  { pattern: 'zomato', categoryName: 'Food & Dining' },
  { pattern: 'dominos', categoryName: 'Food & Dining' },
  { pattern: 'starbucks', categoryName: 'Food & Dining' },
  { pattern: 'third wave', categoryName: 'Food & Dining' },
  { pattern: 'mcdonalds', categoryName: 'Food & Dining' },
  { pattern: 'kfc', categoryName: 'Food & Dining' },
  { pattern: 'burger king', categoryName: 'Food & Dining' },
  { pattern: 'cafe coffee day', categoryName: 'Food & Dining' },
  { pattern: 'haldirams', categoryName: 'Food & Dining' },
  { pattern: 'barbeque nation', categoryName: 'Food & Dining' },
  { pattern: 'pizza hut', categoryName: 'Food & Dining' },
  { pattern: 'subway', categoryName: 'Food & Dining' },
  { pattern: 'chaayos', categoryName: 'Food & Dining' },
  { pattern: 'saravana bhavan', categoryName: 'Food & Dining' },
  { pattern: 'mtr restaurant', categoryName: 'Food & Dining' },
  { pattern: 'bikanervala', categoryName: 'Food & Dining' },
  { pattern: 'faasos', categoryName: 'Food & Dining' },
  { pattern: 'behrouz', categoryName: 'Food & Dining' },
  { pattern: 'eatfit', categoryName: 'Food & Dining' },
  { pattern: 'eazydiner', categoryName: 'Food & Dining' },
  { pattern: 'blue tokai', categoryName: 'Food & Dining' },
  { pattern: 'baskin robbins', categoryName: 'Food & Dining' },
  { pattern: 'dunkin', categoryName: 'Food & Dining' },
  { pattern: 'restaurant', categoryName: 'Food & Dining' },
  { pattern: 'cafe', categoryName: 'Food & Dining' },

  // Mobile & Internet (check broadband/fiber before general reliance/tata)
  { pattern: 'jiofiber', categoryName: 'Mobile & Broadband' },
  { pattern: 'jio infocomm', categoryName: 'Mobile & Broadband' },
  { pattern: 'jio prepaid', categoryName: 'Mobile & Broadband' },
  { pattern: 'airtel', categoryName: 'Mobile & Broadband' },
  { pattern: 'vodafone', categoryName: 'Mobile & Broadband' },
  { pattern: 'act fibernet', categoryName: 'Mobile & Broadband' },
  { pattern: 'bsnl broadband', categoryName: 'Mobile & Broadband' },
  { pattern: 'tata play fiber', categoryName: 'Mobile & Broadband' },
  { pattern: 'hathway', categoryName: 'Mobile & Broadband' },
  { pattern: 'excitel', categoryName: 'Mobile & Broadband' },
  { pattern: 'spectra broadband', categoryName: 'Mobile & Broadband' },
  { pattern: 'you broadband', categoryName: 'Mobile & Broadband' },
  { pattern: 'mtnl', categoryName: 'Mobile & Broadband' },
  { pattern: 'broadband', categoryName: 'Mobile & Broadband' },

  // Fuel & Parking
  { pattern: 'indian oil', categoryName: 'Fuel & Parking' },
  { pattern: 'iocl', categoryName: 'Fuel & Parking' },
  { pattern: 'bharat petroleum', categoryName: 'Fuel & Parking' },
  { pattern: 'bpcl', categoryName: 'Fuel & Parking' },
  { pattern: 'hindustan petroleum', categoryName: 'Fuel & Parking' },
  { pattern: 'hpcl', categoryName: 'Fuel & Parking' },
  { pattern: 'shell', categoryName: 'Fuel & Parking' },
  { pattern: 'nayara', categoryName: 'Fuel & Parking' },
  { pattern: 'jio bp', categoryName: 'Fuel & Parking' },
  { pattern: 'hp pay', categoryName: 'Fuel & Parking' },
  { pattern: 'petrol', categoryName: 'Fuel & Parking' },
  { pattern: 'diesel', categoryName: 'Fuel & Parking' },
  { pattern: 'cng', categoryName: 'Fuel & Parking' },
  { pattern: 'essar', categoryName: 'Fuel & Parking' },
  { pattern: 'ather grid', categoryName: 'Fuel & Parking' },

  // Transportation
  { pattern: 'uber', categoryName: 'Transportation' },
  { pattern: 'ola', categoryName: 'Transportation' },
  { pattern: 'rapido', categoryName: 'Transportation' },
  { pattern: 'namma yatri', categoryName: 'Transportation' },
  { pattern: 'blusmart', categoryName: 'Transportation' },
  { pattern: 'metro', categoryName: 'Transportation' },
  { pattern: 'bmtc', categoryName: 'Transportation' },
  { pattern: 'fastag', categoryName: 'Transportation' },
  { pattern: 'parking', categoryName: 'Transportation' },
  { pattern: 'indrive', categoryName: 'Transportation' },
  { pattern: 'meru', categoryName: 'Transportation' },
  { pattern: 'suburban', categoryName: 'Transportation' },
  { pattern: 'chalo bus', categoryName: 'Transportation' },
  { pattern: 'porter', categoryName: 'Transportation' },

  // Subscriptions (check amazon prime / youtube / google one / icloud before shopping)
  { pattern: 'amazon prime', categoryName: 'Digital Subscriptions' },
  { pattern: 'netflix', categoryName: 'Digital Subscriptions' },
  { pattern: 'spotify', categoryName: 'Digital Subscriptions' },
  { pattern: 'hotstar', categoryName: 'Digital Subscriptions' },
  { pattern: 'sonyliv', categoryName: 'Digital Subscriptions' },
  { pattern: 'zee', categoryName: 'Digital Subscriptions' },
  { pattern: 'youtube premium', categoryName: 'Digital Subscriptions' },
  { pattern: 'google one', categoryName: 'Digital Subscriptions' },
  { pattern: 'icloud', categoryName: 'Digital Subscriptions' },
  { pattern: 'openai', categoryName: 'Digital Subscriptions' },
  { pattern: 'chatgpt', categoryName: 'Digital Subscriptions' },
  { pattern: 'github copilot', categoryName: 'Digital Subscriptions' },
  { pattern: 'notion', categoryName: 'Digital Subscriptions' },
  { pattern: 'microsoft', categoryName: 'Digital Subscriptions' },
  { pattern: 'adobe', categoryName: 'Digital Subscriptions' },
  { pattern: 'jiocinema', categoryName: 'Digital Subscriptions' },
  { pattern: 'audible', categoryName: 'Digital Subscriptions' },
  { pattern: 'kindle unlimited', categoryName: 'Digital Subscriptions' },
  { pattern: 'linkedin premium', categoryName: 'Digital Subscriptions' },
  { pattern: 'figma', categoryName: 'Digital Subscriptions' },
  { pattern: 'dropbox', categoryName: 'Digital Subscriptions' },

  // Personal Care (check nykaa beauty before nykaa fashion)
  { pattern: 'nykaa beauty', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'urban company', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'lakme', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'naturals salon', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'bath and body', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'sephora', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'mama earth', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'kaya skin', categoryName: 'Salon, Laundry & Repairs' },
  { pattern: 'salon', categoryName: 'Salon, Laundry & Repairs' },

  // Shopping
  { pattern: 'amazon', categoryName: 'Shopping & Personal Care' },
  { pattern: 'flipkart', categoryName: 'Shopping & Personal Care' },
  { pattern: 'myntra', categoryName: 'Shopping & Personal Care' },
  { pattern: 'ajio', categoryName: 'Shopping & Personal Care' },
  { pattern: 'meesho', categoryName: 'Shopping & Personal Care' },
  { pattern: 'nykaa', categoryName: 'Shopping & Personal Care' },
  { pattern: 'decathlon', categoryName: 'Shopping & Personal Care' },
  { pattern: 'ikea', categoryName: 'Shopping & Personal Care' },
  { pattern: 'croma', categoryName: 'Shopping & Personal Care' },
  { pattern: 'reliance digital', categoryName: 'Shopping & Personal Care' },
  { pattern: 'vijay sales', categoryName: 'Shopping & Personal Care' },
  { pattern: 'westside', categoryName: 'Shopping & Personal Care' },
  { pattern: 'zara', categoryName: 'Shopping & Personal Care' },
  { pattern: 'hennes', categoryName: 'Shopping & Personal Care' },
  { pattern: 'uniqlo', categoryName: 'Shopping & Personal Care' },
  { pattern: 'lenskart', categoryName: 'Shopping & Personal Care' },
  { pattern: 'titan', categoryName: 'Shopping & Personal Care' },
  { pattern: 'apple store', categoryName: 'Shopping & Personal Care' },
  { pattern: 'pepperfry', categoryName: 'Shopping & Personal Care' },
  { pattern: 'firstcry', categoryName: 'Shopping & Personal Care' },

  // Health
  { pattern: 'apollo', categoryName: 'Health & Medical' },
  { pattern: 'pharmeasy', categoryName: 'Health & Medical' },
  { pattern: 'mg healthcare', categoryName: 'Health & Medical' },
  { pattern: 'netmeds', categoryName: 'Health & Medical' },
  { pattern: 'medplus', categoryName: 'Health & Medical' },
  { pattern: 'practo', categoryName: 'Health & Medical' },
  { pattern: 'fortis', categoryName: 'Health & Medical' },
  { pattern: 'manipal', categoryName: 'Health & Medical' },
  { pattern: 'max healthcare', categoryName: 'Health & Medical' },
  { pattern: 'lal pathlabs', categoryName: 'Health & Medical' },
  { pattern: 'thyrocare', categoryName: 'Health & Medical' },
  { pattern: 'cult fit', categoryName: 'Health & Medical' },
  { pattern: 'gold gym', categoryName: 'Health & Medical' },
  { pattern: 'dental', categoryName: 'Health & Medical' },
  { pattern: 'narayana health', categoryName: 'Health & Medical' },
  { pattern: 'pharmacy', categoryName: 'Health & Medical' },
  { pattern: 'hospital', categoryName: 'Health & Medical' },

  // Travel
  { pattern: 'irctc', categoryName: 'Travel' },
  { pattern: 'indigo', categoryName: 'Travel' },
  { pattern: 'air india', categoryName: 'Travel' },
  { pattern: 'makemytrip', categoryName: 'Travel' },
  { pattern: 'goibibo', categoryName: 'Travel' },
  { pattern: 'cleartrip', categoryName: 'Travel' },
  { pattern: 'redbus', categoryName: 'Travel' },
  { pattern: 'abhibus', categoryName: 'Travel' },
  { pattern: 'oyo', categoryName: 'Travel' },
  { pattern: 'airbnb', categoryName: 'Travel' },
  { pattern: 'booking com', categoryName: 'Travel' },
  { pattern: 'akasa air', categoryName: 'Travel' },
  { pattern: 'spicejet', categoryName: 'Travel' },
  { pattern: 'taj hotels', categoryName: 'Travel' },
  { pattern: 'ixigo', categoryName: 'Travel' },

  // Entertainment
  { pattern: 'bookmyshow', categoryName: 'Movies, Events & Games' },
  { pattern: 'pvr', categoryName: 'Movies, Events & Games' },
  { pattern: 'inox', categoryName: 'Movies, Events & Games' },
  { pattern: 'cinepolis', categoryName: 'Movies, Events & Games' },
  { pattern: 'steam', categoryName: 'Movies, Events & Games' },
  { pattern: 'playstation', categoryName: 'Movies, Events & Games' },
  { pattern: 'paytm insider', categoryName: 'Movies, Events & Games' },
  { pattern: 'wonderla', categoryName: 'Movies, Events & Games' },
  { pattern: 'imagicaa', categoryName: 'Movies, Events & Games' },
  { pattern: 'xbox', categoryName: 'Movies, Events & Games' },
  { pattern: 'nintendo', categoryName: 'Movies, Events & Games' },

  // Utilities
  { pattern: 'bescom', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'msedcl', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'mahavitaran', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'tata power', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'adani electricity', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'bwssb', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'indane', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'hp gas', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'bharat gas', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'mahanagar gas', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'npcl', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'electricity', categoryName: 'Electricity, Water & Gas' },
  { pattern: 'water bill', categoryName: 'Electricity, Water & Gas' },

  // Insurance
  { pattern: 'lic of india', categoryName: 'Insurance' },
  { pattern: 'hdfc ergo', categoryName: 'Insurance' },
  { pattern: 'icici lombard', categoryName: 'Insurance' },
  { pattern: 'acko', categoryName: 'Insurance' },
  { pattern: 'digit insurance', categoryName: 'Insurance' },
  { pattern: 'policybazaar', categoryName: 'Insurance' },
  { pattern: 'insurance', categoryName: 'Insurance' },
  { pattern: 'tata aia', categoryName: 'Insurance' },

  // Education
  { pattern: 'udemy', categoryName: 'Courses & Books' },
  { pattern: 'coursera', categoryName: 'Courses & Books' },
  { pattern: 'unacademy', categoryName: 'Courses & Books' },
  { pattern: 'crossword', categoryName: 'Courses & Books' },
  { pattern: 'sapna book', categoryName: 'Courses & Books' },

  // Gifts and Donations
  { pattern: 'ketto', categoryName: 'Donations' },
  { pattern: 'milaap', categoryName: 'Donations' },
  { pattern: 'donation', categoryName: 'Donations' },
];

/** Normalize a noisy merchant or narration string for matching and classification. */
export function normalizeMerchant(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/@[a-z0-9._-]+/g, ' ')
    .replace(/\b(upi|pos|neft|imps|rtgs|pvt|ltd|limited|llp|india|systems|inc|com)\b/g, ' ')
    .replace(/[0-9]+/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Look up a category name from the built-in merchant dictionary. */
export function lookupDictionaryCategory(merchant: string): string | null {
  const normalized = normalizeMerchant(merchant);
  if (!normalized) return null;

  for (const entry of MERCHANT_DICTIONARY) {
    if (normalized.includes(entry.pattern)) {
      return entry.categoryName;
    }
  }
  return null;
}

/** Evaluate built-in dictionary top-1 accuracy on a labeled merchant dataset (CI regression gate). */
export function evaluateDictionaryAccuracy(
  dataset: readonly { merchant: string; expectedCategory: string }[],
): { total: number; correct: number; accuracy: number; misses: string[] } {
  let correct = 0;
  const misses: string[] = [];

  for (const row of dataset) {
    const predicted = lookupDictionaryCategory(row.merchant);
    if (predicted === row.expectedCategory) {
      correct++;
    } else {
      misses.push(`${row.merchant} -> ${predicted ?? 'null'} (expected ${row.expectedCategory})`);
    }
  }

  return {
    total: dataset.length,
    correct,
    accuracy: dataset.length > 0 ? correct / dataset.length : 0,
    misses,
  };
}
