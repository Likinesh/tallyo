/** Built-in merchant keyword dictionary mapping normalized merchant substrings to seed category names. */
export const MERCHANT_DICTIONARY: readonly { pattern: string; categoryName: string }[] = [
  // Groceries (check multi-word grocery brands before single-word food brands like swiggy!)
  { pattern: 'swiggy instamart', categoryName: 'Groceries' },
  { pattern: 'instamart', categoryName: 'Groceries' },
  { pattern: 'bigbasket', categoryName: 'Groceries' },
  { pattern: 'bb daily', categoryName: 'Groceries' },
  { pattern: 'blinkit', categoryName: 'Groceries' },
  { pattern: 'grofers', categoryName: 'Groceries' },
  { pattern: 'zepto', categoryName: 'Groceries' },
  { pattern: 'dmart', categoryName: 'Groceries' },
  { pattern: 'avenue supermarts', categoryName: 'Groceries' },
  { pattern: 'reliance fresh', categoryName: 'Groceries' },
  { pattern: 'smart bazaar', categoryName: 'Groceries' },
  { pattern: 'more supermarket', categoryName: 'Groceries' },
  { pattern: 'spencers', categoryName: 'Groceries' },
  { pattern: 'natures basket', categoryName: 'Groceries' },
  { pattern: 'jiomart', categoryName: 'Groceries' },
  { pattern: 'country delight', categoryName: 'Groceries' },
  { pattern: 'milkbasket', categoryName: 'Groceries' },
  { pattern: 'star bazaar', categoryName: 'Groceries' },
  { pattern: 'spar hypermarket', categoryName: 'Groceries' },
  { pattern: 'ratnadeep', categoryName: 'Groceries' },
  { pattern: 'heritage fresh', categoryName: 'Groceries' },
  { pattern: 'nandini milk', categoryName: 'Groceries' },
  { pattern: 'freshtohome', categoryName: 'Groceries' },
  { pattern: 'supermarket', categoryName: 'Groceries' },
  { pattern: 'kirana', categoryName: 'Groceries' },

  // Food and Dining
  { pattern: 'swiggy', categoryName: 'Food and Dining' },
  { pattern: 'zomato', categoryName: 'Food and Dining' },
  { pattern: 'dominos', categoryName: 'Food and Dining' },
  { pattern: 'starbucks', categoryName: 'Food and Dining' },
  { pattern: 'third wave', categoryName: 'Food and Dining' },
  { pattern: 'mcdonalds', categoryName: 'Food and Dining' },
  { pattern: 'kfc', categoryName: 'Food and Dining' },
  { pattern: 'burger king', categoryName: 'Food and Dining' },
  { pattern: 'cafe coffee day', categoryName: 'Food and Dining' },
  { pattern: 'haldirams', categoryName: 'Food and Dining' },
  { pattern: 'barbeque nation', categoryName: 'Food and Dining' },
  { pattern: 'pizza hut', categoryName: 'Food and Dining' },
  { pattern: 'subway', categoryName: 'Food and Dining' },
  { pattern: 'chaayos', categoryName: 'Food and Dining' },
  { pattern: 'saravana bhavan', categoryName: 'Food and Dining' },
  { pattern: 'mtr restaurant', categoryName: 'Food and Dining' },
  { pattern: 'bikanervala', categoryName: 'Food and Dining' },
  { pattern: 'faasos', categoryName: 'Food and Dining' },
  { pattern: 'behrouz', categoryName: 'Food and Dining' },
  { pattern: 'eatfit', categoryName: 'Food and Dining' },
  { pattern: 'eazydiner', categoryName: 'Food and Dining' },
  { pattern: 'blue tokai', categoryName: 'Food and Dining' },
  { pattern: 'baskin robbins', categoryName: 'Food and Dining' },
  { pattern: 'dunkin', categoryName: 'Food and Dining' },
  { pattern: 'restaurant', categoryName: 'Food and Dining' },
  { pattern: 'cafe', categoryName: 'Food and Dining' },

  // Mobile and Internet (check broadband/fiber before general reliance/tata)
  { pattern: 'jiofiber', categoryName: 'Mobile and Internet' },
  { pattern: 'jio infocomm', categoryName: 'Mobile and Internet' },
  { pattern: 'jio prepaid', categoryName: 'Mobile and Internet' },
  { pattern: 'airtel', categoryName: 'Mobile and Internet' },
  { pattern: 'vodafone', categoryName: 'Mobile and Internet' },
  { pattern: 'act fibernet', categoryName: 'Mobile and Internet' },
  { pattern: 'bsnl broadband', categoryName: 'Mobile and Internet' },
  { pattern: 'tata play fiber', categoryName: 'Mobile and Internet' },
  { pattern: 'hathway', categoryName: 'Mobile and Internet' },
  { pattern: 'excitel', categoryName: 'Mobile and Internet' },
  { pattern: 'spectra broadband', categoryName: 'Mobile and Internet' },
  { pattern: 'you broadband', categoryName: 'Mobile and Internet' },
  { pattern: 'mtnl', categoryName: 'Mobile and Internet' },
  { pattern: 'broadband', categoryName: 'Mobile and Internet' },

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

  // Transport
  { pattern: 'uber', categoryName: 'Transport' },
  { pattern: 'ola', categoryName: 'Transport' },
  { pattern: 'rapido', categoryName: 'Transport' },
  { pattern: 'namma yatri', categoryName: 'Transport' },
  { pattern: 'blusmart', categoryName: 'Transport' },
  { pattern: 'metro', categoryName: 'Transport' },
  { pattern: 'bmtc', categoryName: 'Transport' },
  { pattern: 'fastag', categoryName: 'Transport' },
  { pattern: 'parking', categoryName: 'Transport' },
  { pattern: 'indrive', categoryName: 'Transport' },
  { pattern: 'meru', categoryName: 'Transport' },
  { pattern: 'suburban', categoryName: 'Transport' },
  { pattern: 'chalo bus', categoryName: 'Transport' },
  { pattern: 'porter', categoryName: 'Transport' },

  // Subscriptions (check amazon prime / youtube / google one / icloud before shopping)
  { pattern: 'amazon prime', categoryName: 'Subscriptions' },
  { pattern: 'netflix', categoryName: 'Subscriptions' },
  { pattern: 'spotify', categoryName: 'Subscriptions' },
  { pattern: 'hotstar', categoryName: 'Subscriptions' },
  { pattern: 'sonyliv', categoryName: 'Subscriptions' },
  { pattern: 'zee', categoryName: 'Subscriptions' },
  { pattern: 'youtube premium', categoryName: 'Subscriptions' },
  { pattern: 'google one', categoryName: 'Subscriptions' },
  { pattern: 'icloud', categoryName: 'Subscriptions' },
  { pattern: 'openai', categoryName: 'Subscriptions' },
  { pattern: 'chatgpt', categoryName: 'Subscriptions' },
  { pattern: 'github copilot', categoryName: 'Subscriptions' },
  { pattern: 'notion', categoryName: 'Subscriptions' },
  { pattern: 'microsoft', categoryName: 'Subscriptions' },
  { pattern: 'adobe', categoryName: 'Subscriptions' },
  { pattern: 'jiocinema', categoryName: 'Subscriptions' },
  { pattern: 'audible', categoryName: 'Subscriptions' },
  { pattern: 'kindle unlimited', categoryName: 'Subscriptions' },
  { pattern: 'linkedin premium', categoryName: 'Subscriptions' },
  { pattern: 'figma', categoryName: 'Subscriptions' },
  { pattern: 'dropbox', categoryName: 'Subscriptions' },

  // Personal Care (check nykaa beauty before nykaa fashion)
  { pattern: 'nykaa beauty', categoryName: 'Personal Care' },
  { pattern: 'urban company', categoryName: 'Personal Care' },
  { pattern: 'lakme', categoryName: 'Personal Care' },
  { pattern: 'naturals salon', categoryName: 'Personal Care' },
  { pattern: 'bath and body', categoryName: 'Personal Care' },
  { pattern: 'sephora', categoryName: 'Personal Care' },
  { pattern: 'mama earth', categoryName: 'Personal Care' },
  { pattern: 'kaya skin', categoryName: 'Personal Care' },
  { pattern: 'salon', categoryName: 'Personal Care' },

  // Shopping
  { pattern: 'amazon', categoryName: 'Shopping' },
  { pattern: 'flipkart', categoryName: 'Shopping' },
  { pattern: 'myntra', categoryName: 'Shopping' },
  { pattern: 'ajio', categoryName: 'Shopping' },
  { pattern: 'meesho', categoryName: 'Shopping' },
  { pattern: 'nykaa', categoryName: 'Shopping' },
  { pattern: 'decathlon', categoryName: 'Shopping' },
  { pattern: 'ikea', categoryName: 'Shopping' },
  { pattern: 'croma', categoryName: 'Shopping' },
  { pattern: 'reliance digital', categoryName: 'Shopping' },
  { pattern: 'vijay sales', categoryName: 'Shopping' },
  { pattern: 'westside', categoryName: 'Shopping' },
  { pattern: 'zara', categoryName: 'Shopping' },
  { pattern: 'hennes', categoryName: 'Shopping' },
  { pattern: 'uniqlo', categoryName: 'Shopping' },
  { pattern: 'lenskart', categoryName: 'Shopping' },
  { pattern: 'titan', categoryName: 'Shopping' },
  { pattern: 'apple store', categoryName: 'Shopping' },
  { pattern: 'pepperfry', categoryName: 'Shopping' },
  { pattern: 'firstcry', categoryName: 'Shopping' },

  // Health
  { pattern: 'apollo', categoryName: 'Health' },
  { pattern: 'pharmeasy', categoryName: 'Health' },
  { pattern: 'mg healthcare', categoryName: 'Health' },
  { pattern: 'netmeds', categoryName: 'Health' },
  { pattern: 'medplus', categoryName: 'Health' },
  { pattern: 'practo', categoryName: 'Health' },
  { pattern: 'fortis', categoryName: 'Health' },
  { pattern: 'manipal', categoryName: 'Health' },
  { pattern: 'max healthcare', categoryName: 'Health' },
  { pattern: 'lal pathlabs', categoryName: 'Health' },
  { pattern: 'thyrocare', categoryName: 'Health' },
  { pattern: 'cult fit', categoryName: 'Health' },
  { pattern: 'gold gym', categoryName: 'Health' },
  { pattern: 'dental', categoryName: 'Health' },
  { pattern: 'narayana health', categoryName: 'Health' },
  { pattern: 'pharmacy', categoryName: 'Health' },
  { pattern: 'hospital', categoryName: 'Health' },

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
  { pattern: 'bescom', categoryName: 'Utilities' },
  { pattern: 'msedcl', categoryName: 'Utilities' },
  { pattern: 'mahavitaran', categoryName: 'Utilities' },
  { pattern: 'tata power', categoryName: 'Utilities' },
  { pattern: 'adani electricity', categoryName: 'Utilities' },
  { pattern: 'bwssb', categoryName: 'Utilities' },
  { pattern: 'indane', categoryName: 'Utilities' },
  { pattern: 'hp gas', categoryName: 'Utilities' },
  { pattern: 'bharat gas', categoryName: 'Utilities' },
  { pattern: 'mahanagar gas', categoryName: 'Utilities' },
  { pattern: 'npcl', categoryName: 'Utilities' },
  { pattern: 'electricity', categoryName: 'Utilities' },
  { pattern: 'water bill', categoryName: 'Utilities' },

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
  { pattern: 'udemy', categoryName: 'Education' },
  { pattern: 'coursera', categoryName: 'Education' },
  { pattern: 'unacademy', categoryName: 'Education' },
  { pattern: 'crossword', categoryName: 'Education' },
  { pattern: 'sapna book', categoryName: 'Education' },

  // Gifts and Donations
  { pattern: 'ketto', categoryName: 'Gifts and Donations' },
  { pattern: 'milaap', categoryName: 'Gifts and Donations' },
  { pattern: 'donation', categoryName: 'Gifts and Donations' },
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
