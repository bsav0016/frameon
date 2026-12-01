import {
  ASK_DELAY_MS, EMPTY_REVIEW_STATE, MAX_ASKS, MIN_DAYS_BETWEEN_ASKS, MIN_DAYS_SINCE_FIRST_VIEW, MIN_RATINGS,
  isGoodMoment, maybeAskAfterOwnerView, parseReviewState, shouldAskForReview, type ReviewState,
} from '../review-prompt';

let mockStore: Record<string, string> = {};
const mockIsAvailable = jest.fn();
const mockHasAction = jest.fn();
const mockRequestReview = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => (k in mockStore ? mockStore[k] : null)),
  setItem: jest.fn(async (k: string, v: string) => {
    mockStore[k] = v;
  }),
}));
jest.mock('expo-store-review', () => ({
  isAvailableAsync: (...a: unknown[]) => mockIsAvailable(...a),
  hasAction: (...a: unknown[]) => mockHasAction(...a),
  requestReview: (...a: unknown[]) => mockRequestReview(...a),
}));

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 1);
const state = (over: Partial<ReviewState> = {}): ReviewState => ({ firstViewAt: T0, askedAt: [], ...over });
// Three ratings of 5, 4 and 4: average 4.33.
const GOOD = { count: 3, sum: 13 };

describe('isGoodMoment', () => {
  it('needs three ratings averaging four stars or more', () => {
    expect(MIN_RATINGS).toBe(3);
    expect(isGoodMoment(3, 12)).toBe(true);
    expect(isGoodMoment(10, 40)).toBe(true);
    expect(isGoodMoment(3, 11)).toBe(false);
    expect(isGoodMoment(2, 10)).toBe(false);
    expect(isGoodMoment(0, 0)).toBe(false);
  });
});

describe('shouldAskForReview', () => {
  const later = T0 + MIN_DAYS_SINCE_FIRST_VIEW * DAY;

  it('asks when a well-rated post is open and they have been around five days', () => {
    expect(shouldAskForReview(state(), GOOD.count, GOOD.sum, later)).toBe(true);
  });

  it('does not ask for a post that is not well rated, too early, or before any first view', () => {
    expect(shouldAskForReview(state(), 3, 9, later)).toBe(false);
    expect(shouldAskForReview(state(), GOOD.count, GOOD.sum, later - 1)).toBe(false);
    expect(shouldAskForReview(EMPTY_REVIEW_STATE, GOOD.count, GOOD.sum, later)).toBe(false);
  });

  it('waits 120 days between asks and stops after three asks', () => {
    expect(shouldAskForReview(state({ askedAt: [later] }), 3, 13, later + MIN_DAYS_BETWEEN_ASKS * DAY - 1)).toBe(false);
    expect(shouldAskForReview(state({ askedAt: [later] }), 3, 13, later + MIN_DAYS_BETWEEN_ASKS * DAY)).toBe(true);
    const three = [1, 2, 3].map((i) => T0 + i * 200 * DAY);
    expect(three).toHaveLength(MAX_ASKS);
    expect(shouldAskForReview(state({ askedAt: three }), 3, 13, T0 + 5000 * DAY)).toBe(false);
  });
});

describe('parseReviewState', () => {
  it('reads what it wrote and ignores anything else', () => {
    const s = state({ askedAt: [T0] });
    expect(parseReviewState(JSON.stringify(s))).toEqual(s);
    for (const bad of [null, '', 'nope', '[]', '{}', JSON.stringify({ ...s, askedAt: ['x'] }), JSON.stringify({ ...s, firstViewAt: 'yesterday' })]) {
      expect(parseReviewState(bad)).toEqual(EMPTY_REVIEW_STATE);
    }
  });

  it('keeps only the last three asks', () => {
    expect(parseReviewState(JSON.stringify(state({ askedAt: [1, 2, 3, 4, 5] }))).askedAt).toEqual([3, 4, 5]);
  });
});

describe('maybeAskAfterOwnerView', () => {
  const globals = globalThis as unknown as { __DEV__: boolean };
  let wasDev: boolean;
  beforeEach(() => {
    wasDev = globals.__DEV__;
    globals.__DEV__ = false;
    mockStore = {};
    jest.clearAllMocks();
    mockIsAvailable.mockResolvedValue(true);
    mockHasAction.mockResolvedValue(true);
    mockRequestReview.mockResolvedValue(undefined);
  });
  afterEach(() => {
    globals.__DEV__ = wasDev;
  });

  const stored = () => JSON.parse(mockStore.reviewPrompt) as ReviewState;

  it('remembers the first view and does not ask that day, however well rated the post is', async () => {
    expect(await maybeAskAfterOwnerView(GOOD.count, GOOD.sum, T0, 0)).toBe(false);
    expect(stored()).toEqual({ firstViewAt: T0, askedAt: [] });
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it('keeps the first view date on later views', async () => {
    await maybeAskAfterOwnerView(0, 0, T0, 0);
    await maybeAskAfterOwnerView(0, 0, T0 + 2 * DAY, 0);
    expect(stored().firstViewAt).toBe(T0);
  });

  it('asks once for a well-rated post after five days, records the ask first, then waits', async () => {
    mockStore.reviewPrompt = JSON.stringify({ firstViewAt: T0, askedAt: [] });
    const now = T0 + 6 * DAY;
    expect(await maybeAskAfterOwnerView(GOOD.count, GOOD.sum, now, 0)).toBe(true);
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
    expect(stored().askedAt).toEqual([now]);
    expect(await maybeAskAfterOwnerView(GOOD.count, GOOD.sum, now + DAY, 0)).toBe(false);
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask for a poorly rated post', async () => {
    mockStore.reviewPrompt = JSON.stringify({ firstViewAt: T0, askedAt: [] });
    expect(await maybeAskAfterOwnerView(3, 6, T0 + 6 * DAY, 0)).toBe(false);
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it('does not ask when the store cannot show the dialog, and does not use up the ask', async () => {
    mockStore.reviewPrompt = JSON.stringify({ firstViewAt: T0, askedAt: [] });
    mockHasAction.mockResolvedValue(false);
    expect(await maybeAskAfterOwnerView(GOOD.count, GOOD.sum, T0 + 6 * DAY, 0)).toBe(false);
    expect(stored().askedAt).toEqual([]);
    mockHasAction.mockResolvedValue(true);
    mockIsAvailable.mockResolvedValue(false);
    expect(await maybeAskAfterOwnerView(GOOD.count, GOOD.sum, T0 + 7 * DAY, 0)).toBe(false);
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it('never throws and does nothing in development', async () => {
    mockStore.reviewPrompt = JSON.stringify({ firstViewAt: T0, askedAt: [] });
    mockRequestReview.mockRejectedValue(new Error('store down'));
    await expect(maybeAskAfterOwnerView(GOOD.count, GOOD.sum, T0 + 6 * DAY, 0)).resolves.toBe(false);
    globals.__DEV__ = true;
    mockStore = {};
    expect(await maybeAskAfterOwnerView(GOOD.count, GOOD.sum, T0, 0)).toBe(false);
    expect(mockStore.reviewPrompt).toBeUndefined();
  });

  it('pauses before the dialog so the good news is seen first', async () => {
    expect(ASK_DELAY_MS).toBeGreaterThanOrEqual(1000);
    jest.useFakeTimers();
    try {
      mockStore.reviewPrompt = JSON.stringify({ firstViewAt: T0, askedAt: [] });
      const pending = maybeAskAfterOwnerView(GOOD.count, GOOD.sum, T0 + 6 * DAY, 1500);
      await jest.advanceTimersByTimeAsync(1000);
      expect(mockRequestReview).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(600);
      expect(await pending).toBe(true);
      expect(mockRequestReview).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
