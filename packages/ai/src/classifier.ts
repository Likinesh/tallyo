import { normalizeMerchant } from './dictionary.js';

/** Exportable JSON weights for the on-device TF-IDF + logistic regression classifier. */
export interface ClassifierWeights {
  categories: string[];
  vocabulary: string[];
  idf: number[];
  weights: number[][]; // [categoryIndex][featureIndex]
  biases: number[];
}

function tokenize(text: string): string[] {
  const norm = normalizeMerchant(text);
  if (!norm) return [];
  const words = norm.split(' ').filter((w) => w.length >= 2);
  const tokens = [...words];
  for (let i = 0; i < words.length - 1; i++) {
    tokens.push(`${words[i]}_${words[i + 1]}`);
  }
  return tokens;
}

function softmax(logits: readonly number[]): number[] {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - maxLogit));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => (sum > 0 ? e / sum : 0));
}

/** Lightweight on-device TF-IDF + multinomial logistic regression classifier. */
export class OnDeviceClassifier {
  private model: ClassifierWeights | null = null;

  /** Restore a classifier from previously exported JSON weights. */
  static fromWeights(weights: ClassifierWeights): OnDeviceClassifier {
    const instance = new OnDeviceClassifier();
    instance.model = weights;
    return instance;
  }

  /** Train on labeled merchant -> categoryId examples locally using mini-batch gradient descent. */
  train(
    samples: readonly { merchant: string; categoryId: string }[],
    options?: { epochs?: number; learningRate?: number },
  ): ClassifierWeights {
    const categories = [...new Set(samples.map((s) => s.categoryId))];
    const vocabMap = new Map<string, number>();
    const docFreq = new Map<string, number>();

    const tokenized = samples.map((s) => {
      const toks = tokenize(s.merchant);
      const unique = new Set(toks);
      for (const tok of unique) {
        docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
        if (!vocabMap.has(tok)) {
          vocabMap.set(tok, vocabMap.size);
        }
      }
      return { toks, catIdx: categories.indexOf(s.categoryId) };
    });

    const vocabulary = [...vocabMap.keys()];
    const numDocs = Math.max(1, samples.length);
    const idf = vocabulary.map(
      (tok) => Math.log((1 + numDocs) / (1 + (docFreq.get(tok) ?? 0))) + 1,
    );

    const vectors = tokenized.map(({ toks, catIdx }) => {
      const counts = new Map<number, number>();
      for (const tok of toks) {
        const idx = vocabMap.get(tok);
        if (idx !== undefined) {
          counts.set(idx, (counts.get(idx) ?? 0) + 1);
        }
      }
      const vec = new Array<number>(vocabulary.length).fill(0);
      for (const [idx, count] of counts.entries()) {
        vec[idx] = (count / Math.max(1, toks.length)) * (idf[idx] ?? 1);
      }
      return { vec, catIdx };
    });

    const weights = categories.map(() => new Array<number>(vocabulary.length).fill(0));
    const biases = new Array<number>(categories.length).fill(0);
    const epochs = options?.epochs ?? 80;
    const lr = options?.learningRate ?? 0.5;

    for (let ep = 0; ep < epochs; ep++) {
      for (const { vec, catIdx } of vectors) {
        const logits = categories.map((_, c) => {
          const wRow = weights[c] ?? [];
          let sum = biases[c] ?? 0;
          for (let j = 0; j < vec.length; j++) {
            sum += (wRow[j] ?? 0) * (vec[j] ?? 0);
          }
          return sum;
        });
        const probs = softmax(logits);
        for (let c = 0; c < categories.length; c++) {
          const target = c === catIdx ? 1 : 0;
          const err = (probs[c] ?? 0) - target;
          biases[c] = (biases[c] ?? 0) - lr * err;
          const wRow = weights[c];
          if (wRow) {
            for (let j = 0; j < vec.length; j++) {
              const v = vec[j] ?? 0;
              if (v !== 0) {
                wRow[j] = (wRow[j] ?? 0) - lr * err * v;
              }
            }
          }
        }
      }
    }

    this.model = { categories, vocabulary, idf, weights, biases };
    return this.model;
  }

  /** Export trained JSON weights for local persistence. */
  exportWeights(): ClassifierWeights {
    if (!this.model) {
      return { categories: [], vocabulary: [], idf: [], weights: [], biases: [] };
    }
    return this.model;
  }

  /** Predict top category and softmax probability confidence for a merchant string. */
  predict(merchant: string): { categoryId: string; confidence: number } | null {
    if (!this.model || this.model.categories.length === 0) return null;
    const toks = tokenize(merchant);
    if (toks.length === 0) return null;

    const vocabIndex = new Map<string, number>();
    this.model.vocabulary.forEach((v, idx) => vocabIndex.set(v, idx));

    const counts = new Map<number, number>();
    let matchedAny = false;
    for (const tok of toks) {
      const idx = vocabIndex.get(tok);
      if (idx !== undefined) {
        matchedAny = true;
        counts.set(idx, (counts.get(idx) ?? 0) + 1);
      }
    }
    if (!matchedAny) return null;

    const vec = new Array<number>(this.model.vocabulary.length).fill(0);
    for (const [idx, count] of counts.entries()) {
      vec[idx] = (count / toks.length) * (this.model.idf[idx] ?? 1);
    }

    const logits = this.model.categories.map((_, c) => {
      const wRow = this.model?.weights[c] ?? [];
      let sum = this.model?.biases[c] ?? 0;
      for (let j = 0; j < vec.length; j++) {
        sum += (wRow[j] ?? 0) * (vec[j] ?? 0);
      }
      return sum;
    });
    const probs = softmax(logits);
    let bestIdx = 0;
    let bestProb = probs[0] ?? 0;
    for (let i = 1; i < probs.length; i++) {
      const p = probs[i] ?? 0;
      if (p > bestProb) {
        bestProb = p;
        bestIdx = i;
      }
    }

    const categoryId = this.model.categories[bestIdx];
    return categoryId ? { categoryId, confidence: bestProb } : null;
  }
}
