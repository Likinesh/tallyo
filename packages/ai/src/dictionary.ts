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
  { pattern: 'jiofiber', categoryName: 'Mobile & Internet' },
  { pattern: 'jio infocomm', categoryName: 'Mobile & Internet' },
  { pattern: 'jio prepaid', categoryName: 'Mobile & Internet' },
  { pattern: 'airtel', categoryName: 'Mobile & Internet' },
  { pattern: 'vodafone', categoryName: 'Mobile & Internet' },
  { pattern: 'act fibernet', categoryName: 'Mobile & Internet' },
  { pattern: 'bsnl broadband', categoryName: 'Mobile & Internet' },
  { pattern: 'tata play fiber', categoryName: 'Mobile & Internet' },
  { pattern: 'hathway', categoryName: 'Mobile & Internet' },
  { pattern: 'excitel', categoryName: 'Mobile & Internet' },
  { pattern: 'spectra broadband', categoryName: 'Mobile & Internet' },
  { pattern: 'you broadband', categoryName: 'Mobile & Internet' },
  { pattern: 'mtnl', categoryName: 'Mobile & Internet' },
  { pattern: 'broadband', categoryName: 'Mobile & Internet' },

  // Fuel
  { pattern: 'indian oil', categoryName: 'Fuel' },
  { pattern: 'iocl', categoryName: 'Fuel' },
  { pattern: 'bharat petroleum', categoryName: 'Fuel' },
  { pattern: 'bpcl', categoryName: 'Fuel' },
  { pattern: 'hindustan petroleum', categoryName: 'Fuel' },
  { pattern: 'hpcl', categoryName: 'Fuel' },
  { pattern: 'shell', categoryName: 'Fuel' },
  { pattern: 'nayara', categoryName: 'Fuel' },
  { pattern: 'jio bp', categoryName: 'Fuel' },
  { pattern: 'hp pay', categoryName: 'Fuel' },
  { pattern: 'petrol', categoryName: 'Fuel' },
  { pattern: 'diesel', categoryName: 'Fuel' },
  { pattern: 'cng', categoryName: 'Fuel' },
  { pattern: 'essar', categoryName: 'Fuel' },
  { pattern: 'ather grid', categoryName: 'Fuel' },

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
  { pattern: 'nykaa beauty', categoryName: 'Personal Services' },
  { pattern: 'urban company', categoryName: 'Personal Services' },
  { pattern: 'lakme', categoryName: 'Personal Services' },
  { pattern: 'naturals salon', categoryName: 'Personal Services' },
  { pattern: 'bath and body', categoryName: 'Personal Services' },
  { pattern: 'sephora', categoryName: 'Personal Services' },
  { pattern: 'mama earth', categoryName: 'Personal Services' },
  { pattern: 'kaya skin', categoryName: 'Personal Services' },
  { pattern: 'salon', categoryName: 'Personal Services' },

  // Shopping
  { pattern: 'amazon', categoryName: 'Shopping & Personal' },
  { pattern: 'flipkart', categoryName: 'Shopping & Personal' },
  { pattern: 'myntra', categoryName: 'Shopping & Personal' },
  { pattern: 'ajio', categoryName: 'Shopping & Personal' },
  { pattern: 'meesho', categoryName: 'Shopping & Personal' },
  { pattern: 'nykaa', categoryName: 'Shopping & Personal' },
  { pattern: 'decathlon', categoryName: 'Shopping & Personal' },
  { pattern: 'ikea', categoryName: 'Shopping & Personal' },
  { pattern: 'croma', categoryName: 'Shopping & Personal' },
  { pattern: 'reliance digital', categoryName: 'Shopping & Personal' },
  { pattern: 'vijay sales', categoryName: 'Shopping & Personal' },
  { pattern: 'westside', categoryName: 'Shopping & Personal' },
  { pattern: 'zara', categoryName: 'Shopping & Personal' },
  { pattern: 'hennes', categoryName: 'Shopping & Personal' },
  { pattern: 'uniqlo', categoryName: 'Shopping & Personal' },
  { pattern: 'lenskart', categoryName: 'Shopping & Personal' },
  { pattern: 'titan', categoryName: 'Shopping & Personal' },
  { pattern: 'apple store', categoryName: 'Shopping & Personal' },
  { pattern: 'pepperfry', categoryName: 'Shopping & Personal' },
  { pattern: 'firstcry', categoryName: 'Shopping & Personal' },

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
  { pattern: 'irctc', categoryName: 'Intercity Travel' },
  { pattern: 'indigo', categoryName: 'Intercity Travel' },
  { pattern: 'air india', categoryName: 'Intercity Travel' },
  { pattern: 'makemytrip', categoryName: 'Intercity Travel' },
  { pattern: 'goibibo', categoryName: 'Intercity Travel' },
  { pattern: 'cleartrip', categoryName: 'Intercity Travel' },
  { pattern: 'redbus', categoryName: 'Intercity Travel' },
  { pattern: 'abhibus', categoryName: 'Intercity Travel' },
  { pattern: 'oyo', categoryName: 'Intercity Travel' },
  { pattern: 'airbnb', categoryName: 'Intercity Travel' },
  { pattern: 'booking com', categoryName: 'Intercity Travel' },
  { pattern: 'akasa air', categoryName: 'Intercity Travel' },
  { pattern: 'spicejet', categoryName: 'Intercity Travel' },
  { pattern: 'taj hotels', categoryName: 'Intercity Travel' },
  { pattern: 'ixigo', categoryName: 'Intercity Travel' },

  // Entertainment
  { pattern: 'bookmyshow', categoryName: 'Entertainment' },
  { pattern: 'pvr', categoryName: 'Entertainment' },
  { pattern: 'inox', categoryName: 'Entertainment' },
  { pattern: 'cinepolis', categoryName: 'Entertainment' },
  { pattern: 'steam', categoryName: 'Entertainment' },
  { pattern: 'playstation', categoryName: 'Entertainment' },
  { pattern: 'paytm insider', categoryName: 'Entertainment' },
  { pattern: 'wonderla', categoryName: 'Entertainment' },
  { pattern: 'imagicaa', categoryName: 'Entertainment' },
  { pattern: 'xbox', categoryName: 'Entertainment' },
  { pattern: 'nintendo', categoryName: 'Entertainment' },

  // Utilities
  { pattern: 'bescom', categoryName: 'Utilities & Connectivity' },
  { pattern: 'msedcl', categoryName: 'Utilities & Connectivity' },
  { pattern: 'mahavitaran', categoryName: 'Utilities & Connectivity' },
  { pattern: 'tata power', categoryName: 'Utilities & Connectivity' },
  { pattern: 'adani electricity', categoryName: 'Utilities & Connectivity' },
  { pattern: 'bwssb', categoryName: 'Utilities & Connectivity' },
  { pattern: 'indane', categoryName: 'Utilities & Connectivity' },
  { pattern: 'hp gas', categoryName: 'Utilities & Connectivity' },
  { pattern: 'bharat gas', categoryName: 'Utilities & Connectivity' },
  { pattern: 'mahanagar gas', categoryName: 'Utilities & Connectivity' },
  { pattern: 'npcl', categoryName: 'Utilities & Connectivity' },
  { pattern: 'electricity', categoryName: 'Utilities & Connectivity' },
  { pattern: 'water bill', categoryName: 'Utilities & Connectivity' },

  // Insurance
  { pattern: 'lic of india', categoryName: 'Insurance & Protection' },
  { pattern: 'hdfc ergo', categoryName: 'Insurance & Protection' },
  { pattern: 'icici lombard', categoryName: 'Insurance & Protection' },
  { pattern: 'acko', categoryName: 'Insurance & Protection' },
  { pattern: 'digit insurance', categoryName: 'Insurance & Protection' },
  { pattern: 'policybazaar', categoryName: 'Insurance & Protection' },
  { pattern: 'insurance', categoryName: 'Insurance & Protection' },
  { pattern: 'tata aia', categoryName: 'Insurance & Protection' },

  // Education
  { pattern: 'udemy', categoryName: 'Education & Learning' },
  { pattern: 'coursera', categoryName: 'Education & Learning' },
  { pattern: 'unacademy', categoryName: 'Education & Learning' },
  { pattern: 'crossword', categoryName: 'Education & Learning' },
  { pattern: 'sapna book', categoryName: 'Education & Learning' },

  // Gifts and Donations
  { pattern: 'ketto', categoryName: 'Gifts & Social' },
  { pattern: 'milaap', categoryName: 'Gifts & Social' },
  { pattern: 'donation', categoryName: 'Gifts & Social' },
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
