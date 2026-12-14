import { describe, expect, it } from 'vitest';

import { introducesUnsupportedNumericClaims } from './numeric-claim-validation.js';

describe('numeric claim validation', () => {
  it('accepts equivalent numeric, decimal, and currency formats', () => {
    const known =
      'Budget is ₹30,000. Delivery in six weeks. Support 1,00,000 visitors.';

    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Keep the INR 30,000 budget across a 6-week launch window.',
      ),
    ).toBe(false);
    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Fits Rs. 30,000.00 and serves 100,000 visitors within 6 weeks.',
      ),
    ).toBe(false);
    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Scope respects the ₹30k and 30,000 cap.',
      ),
    ).toBe(false);
    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Proposal 1 fits a 6\u2011week, ₹30\u202fk cap and six\u2011week schedule.',
      ),
    ).toBe(false);
  });

  it('ignores harmless structural numbering while keeping factual claims validated', () => {
    const known = 'Budget is ₹30,000. Delivery in 6 weeks.';

    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Option 1: Phase 1 launches core pages; Phase-2 and Proposal 1 stay within ₹30,000.\n1. Core site\n2. Photo gallery',
      ),
    ).toBe(false);

    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Offer 5\u20136 featured cakes for ₹30,000.',
      ),
    ).toBe(true);

    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Option 1 delivers Phase 1 for ₹45,000 in 6 weeks.',
      ),
    ).toBe(true);

    expect(
      introducesUnsupportedNumericClaims(
        known,
        'Step 1 completes in 2 phases.',
      ),
    ).toBe(true);
  });

  it('rejects different currencies, amounts, units, and deadlines', () => {
    const known = 'Budget is ₹30,000. Delivery in 6 weeks. Build 5 pages.';

    expect(
      introducesUnsupportedNumericClaims(known, 'Budget is $30,000.'),
    ).toBe(true);
    expect(
      introducesUnsupportedNumericClaims(known, 'Budget is EUR 30,000.'),
    ).toBe(true);
    expect(
      introducesUnsupportedNumericClaims(known, 'Budget is ₹40,000.'),
    ).toBe(true);
    expect(
      introducesUnsupportedNumericClaims(known, 'Deliver in 6 days.'),
    ).toBe(true);
    expect(
      introducesUnsupportedNumericClaims(known, 'Deliver in 6 months.'),
    ).toBe(true);
    expect(introducesUnsupportedNumericClaims(known, 'Build 5 screens.')).toBe(
      true,
    );
    expect(
      introducesUnsupportedNumericClaims(known, 'Budget is ₹30,000 per month.'),
    ).toBe(true);
  });

  it('does not treat unstated currencies or prose words as supported numbers', () => {
    expect(
      introducesUnsupportedNumericClaims(
        'Budget is 30000.',
        'Budget is ₹30,000.',
      ),
    ).toBe(true);
    expect(
      introducesUnsupportedNumericClaims(
        'Anyone can view one of the pages.',
        'Deliver 1 core workflow.',
      ),
    ).toBe(true);
  });
});
