// Asks for a store rating at a good moment only: when the person opens one of their own posts and others have rated it
// well, once they have been around for a few days, and rarely. The store limits requests as well (iOS shows the dialog at
// most three times a year), so this is deliberately more careful than it has to be. The state is two things on the phone
// (when they first looked at one of their own posts, and when the store was asked); nothing is sent anywhere.
//
// The rules are pure functions (tested); maybeAskAfterOwnerView wraps AsyncStorage and the store and never throws, so a
// rating prompt can never get in the way of showing a post.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';

/** Ratings a post needs before looking at it counts as a good moment. */
export const MIN_RATINGS = 3;
/** Average stars (1 to 5) those ratings need. */
export const MIN_AVERAGE = 4;
export const MIN_DAYS_SINCE_FIRST_VIEW = 5;
export const MIN_DAYS_BETWEEN_ASKS = 120;
export const MAX_ASKS = 3;
/** Pause after the post appears so the good news is seen before the store's dialog covers it. */
export const ASK_DELAY_MS = 1500;

const DAY_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'reviewPrompt';

export interface ReviewState {
  /** When they first opened one of their own posts (ms since 1970), or null before that. */
  firstViewAt: number | null;
  /** When the store was asked, oldest first (ms since 1970). */
  askedAt: number[];
}

export const EMPTY_REVIEW_STATE: ReviewState = { firstViewAt: null, askedAt: [] };

/** True when a post has enough ratings and they are good: the moment worth asking at. */
export function isGoodMoment(ratingCount: number, ratingSum: number): boolean {
  return ratingCount >= MIN_RATINGS && ratingSum / ratingCount >= MIN_AVERAGE;
}

/** Whether to ask the store for a rating now, given how the post they are looking at has been rated. */
export function shouldAskForReview(state: ReviewState, ratingCount: number, ratingSum: number, now: number): boolean {
  if (!isGoodMoment(ratingCount, ratingSum)) return false;
  if (state.firstViewAt === null || now - state.firstViewAt < MIN_DAYS_SINCE_FIRST_VIEW * DAY_MS) return false;
  if (state.askedAt.length >= MAX_ASKS) return false;
  const last = state.askedAt[state.askedAt.length - 1];
  return last === undefined || now - last >= MIN_DAYS_BETWEEN_ASKS * DAY_MS;
}

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Reads stored data defensively: anything that is not the expected shape is ignored, never thrown on. */
export function parseReviewState(raw: string | null): ReviewState {
  if (!raw) return EMPTY_REVIEW_STATE;
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return EMPTY_REVIEW_STATE;
    if (data.firstViewAt !== null && !isTime(data.firstViewAt)) return EMPTY_REVIEW_STATE;
    if (!Array.isArray(data.askedAt) || !data.askedAt.every(isTime)) return EMPTY_REVIEW_STATE;
    return { firstViewAt: data.firstViewAt, askedAt: data.askedAt.slice(-MAX_ASKS) };
  } catch {
    return EMPTY_REVIEW_STATE;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Call when the signed-in person has one of their own posts open, with that post's rating totals. Remembers when this
 * first happened and, if it is a good moment, asks the store for its rating dialog (the store decides whether it really
 * appears). Resolves to whether the store was asked. Never throws, and does nothing in development.
 */
export async function maybeAskAfterOwnerView(
  ratingCount: number,
  ratingSum: number,
  now: number = Date.now(),
  delayMs: number = ASK_DELAY_MS,
): Promise<boolean> {
  try {
    if (__DEV__) return false;
    let state = parseReviewState(await AsyncStorage.getItem(STORAGE_KEY));
    if (state.firstViewAt === null) {
      state = { ...state, firstViewAt: now };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
    if (!shouldAskForReview(state, ratingCount, ratingSum, now)) return false;
    if (!(await StoreReview.isAvailableAsync()) || !(await StoreReview.hasAction())) return false;
    // Record the ask first, so a crash or a slow dialog cannot lead to asking again straight away.
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, askedAt: [...state.askedAt, now].slice(-MAX_ASKS) }));
    if (delayMs > 0) await sleep(delayMs);
    await StoreReview.requestReview();
    return true;
  } catch {
    return false;
  }
}
