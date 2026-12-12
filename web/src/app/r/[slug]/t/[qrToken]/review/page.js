"use strict";
'use client';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = VerifiedReviewPage;
const link_1 = __importDefault(require("next/link"));
const navigation_1 = require("next/navigation");
const react_1 = require("react");
const CustomerHeader_1 = require("@/components/CustomerHeader");
const api_1 = require("@/lib/api");
const storage_1 = require("@/lib/storage");
const RATING_LABELS = {
    1: '1 / 5 • Poor',
    2: '2 / 5 • Needs Improvement',
    3: '3 / 5 • Good',
    4: '4 / 5 • Great!',
    5: '5 / 5 • Outstanding!',
};
function VerifiedReviewPage() {
    const params = (0, navigation_1.useParams)();
    const { slug, qrToken } = params;
    const [session, setSession] = (0, react_1.useState)(null);
    const [dishes, setDishes] = (0, react_1.useState)([]);
    const [rating, setRating] = (0, react_1.useState)(5);
    const [comment, setComment] = (0, react_1.useState)('');
    const [dishVotes, setDishVotes] = (0, react_1.useState)({});
    const [submitting, setSubmitting] = (0, react_1.useState)(false);
    const [submitted, setSubmitted] = (0, react_1.useState)(null);
    const [error, setError] = (0, react_1.useState)(null);
    (0, react_1.useEffect)(() => {
        const sess = (0, storage_1.getCustomerSession)(slug, qrToken);
        if (!sess) {
            setError('No active table session found.');
            return;
        }
        setSession(sess);
        (0, api_1.apiFetch)(`/sessions/${sess.sessionId}/orders`, {
            sessionToken: sess.sessionToken,
        })
            .then((orders) => {
            const unique = new Map();
            for (const o of orders) {
                if (o.status === 'rejected' || o.status === 'cancelled')
                    continue;
                for (const item of o.items) {
                    if (item.menuItemId && !item.isVoided) {
                        unique.set(item.menuItemId, item.itemName);
                    }
                }
            }
            setDishes([...unique.entries()].map(([menuItemId, itemName]) => ({
                menuItemId,
                itemName,
            })));
        })
            .catch(() => undefined);
    }, [slug, qrToken]);
    const toggleDishVote = (menuItemId, vote) => {
        setDishVotes((prev) => {
            if (prev[menuItemId] === vote) {
                const copy = { ...prev };
                delete copy[menuItemId];
                return copy;
            }
            return { ...prev, [menuItemId]: vote };
        });
    };
    const handleSubmit = async () => {
        if (!session)
            return;
        setSubmitting(true);
        setError(null);
        try {
            const itemRatings = Object.entries(dishVotes).map(([menuItemId, vote]) => ({
                menuItemId,
                rating: vote === 'up' ? 5 : 2,
            }));
            const res = await (0, api_1.apiFetch)(`/sessions/${session.sessionId}/review`, {
                method: 'POST',
                sessionToken: session.sessionToken,
                body: JSON.stringify({
                    rating,
                    comment: comment.trim() || undefined,
                    itemRatings: itemRatings.length > 0 ? itemRatings : undefined,
                }),
            });
            setSubmitted({ googleReviewUrl: res.googleReviewUrl });
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Unable to submit review');
        }
        finally {
            setSubmitting(false);
        }
    };
    return (<div className="min-h-screen bg-background pb-16">
      <CustomerHeader_1.CustomerHeader slug={slug} qrToken={qrToken} title={`Review${session ? ` • Table ${session.tableNumber}` : ''}`} subtitle={session?.restaurantName} activeTab="review" backHref={`/r/${slug}/t/${qrToken}/bill`}/>

      <main className="max-w-lg mx-auto px-4 pt-5 space-y-5">
        <div className="flex justify-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-secondary-fixed text-on-secondary-fixed shadow-sm">
            <span className="material-symbols-outlined text-[18px] text-secondary">
              verified
            </span>
            <span className="text-xs font-semibold">
              Verified Table {session?.tableNumber ?? ''} Guest
            </span>
          </div>
        </div>

        {submitted ? (<section className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-secondary-fixed text-secondary mx-auto flex items-center justify-center">
              <span className="material-symbols-outlined text-[28px]">
                favorite
              </span>
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-on-surface">
                Thank you for your feedback!
              </h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Your verified review has been recorded.
              </p>
            </div>
            {submitted.googleReviewUrl && (<a href={submitted.googleReviewUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-[48px] px-5 rounded-xl bg-primary text-on-primary font-semibold text-sm items-center justify-center gap-2">
                <span className="material-symbols-outlined text-[18px]">
                  open_in_new
                </span>
                Also Share on Google Reviews
              </a>)}
            <div>
              <link_1.default href={`/r/${slug}/t/${qrToken}/bill`} className="text-xs font-semibold text-primary hover:underline">
                ← Back to your bill
              </link_1.default>
            </div>
          </section>) : (<>
            <section className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-5 shadow-sm flex flex-col items-center text-center gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-on-surface">
                  How was your meal?
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Tap a star to rate your overall experience
                </p>
              </div>

              <div className="flex items-center justify-center gap-2 py-1">
                {[1, 2, 3, 4, 5].map((star) => (<button key={star} type="button" onClick={() => setRating(star)} aria-label={`${star} stars`} className={`w-12 h-12 flex items-center justify-center rounded-full hover:bg-surface-container transition-transform active:scale-95 ${star <= rating ? 'text-primary' : 'text-outline-variant'}`}>
                    <span className="material-symbols-outlined text-[36px]" style={{
                    fontVariationSettings: `'FILL' ${star <= rating ? 1 : 0}`,
                }}>
                      star
                    </span>
                  </button>))}
              </div>

              <span className="px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-xs font-semibold">
                {RATING_LABELS[rating]}
              </span>
            </section>

            <section className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-4 shadow-sm space-y-2">
              <label htmlFor="review-comment" className="flex items-center justify-between text-sm font-semibold text-on-surface">
                <span>Your feedback</span>
                <span className="text-xs font-normal text-on-surface-variant">
                  Optional
                </span>
              </label>
              <textarea id="review-comment" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Share what you loved or how we can improve..." className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary resize-none"/>
            </section>

            {dishes.length > 0 && (<section className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-4 shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-on-surface">
                    Rate your dishes
                  </h3>
                  <span className="text-xs text-on-surface-variant">
                    Optional
                  </span>
                </div>

                <div className="divide-y divide-outline-variant/50">
                  {dishes.map((dish) => {
                    const vote = dishVotes[dish.menuItemId];
                    return (<div key={dish.menuItemId} className="py-2.5 flex items-center justify-between gap-3">
                        <span className="text-sm font-medium text-on-surface truncate">
                          {dish.itemName}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button type="button" onClick={() => toggleDishVote(dish.menuItemId, 'up')} aria-label={`Thumbs up ${dish.itemName}`} className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors ${vote === 'up'
                            ? 'bg-secondary-fixed border-secondary text-secondary'
                            : 'border-outline-variant text-on-surface-variant hover:bg-surface-container'}`}>
                            <span className="material-symbols-outlined text-[18px]">
                              thumb_up
                            </span>
                          </button>
                          <button type="button" onClick={() => toggleDishVote(dish.menuItemId, 'down')} aria-label={`Thumbs down ${dish.itemName}`} className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors ${vote === 'down'
                            ? 'bg-error-container border-error text-error'
                            : 'border-outline-variant text-on-surface-variant hover:bg-surface-container'}`}>
                            <span className="material-symbols-outlined text-[18px]">
                              thumb_down
                            </span>
                          </button>
                        </div>
                      </div>);
                })}
                </div>
              </section>)}

            {error && (<div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
                {error}
              </div>)}

            <button type="button" disabled={submitting} onClick={handleSubmit} className="w-full min-h-[50px] rounded-xl bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary font-semibold text-sm shadow-sm transition-colors">
              {submitting ? 'Submitting Review...' : 'Submit Review'}
            </button>
          </>)}
      </main>
    </div>);
}
//# sourceMappingURL=page.js.map