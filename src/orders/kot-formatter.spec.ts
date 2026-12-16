import { formatOrderKot } from './kot-formatter';

describe('formatOrderKot', () => {
  it('renders thermal KOT with variants, addons, spice level, and omits voided lines', () => {
    const text = formatOrderKot({
      restaurantName: 'Mogal Mangalam',
      tableLabel: 'T1 + T2',
      roundNumber: 2,
      placedBy: 'customer',
      createdAt: new Date('2026-12-12T14:00:00Z'),
      notes: 'Allergy: no peanuts',
      items: [
        {
          itemName: 'Paneer Tikka',
          variantName: 'Full',
          addonNames: ['Extra Mint Chutney', 'Butter Brush'],
          quantity: 2,
          spiceLevel: 'spicy',
          notes: 'Well charred',
          isVoided: false,
        },
        {
          itemName: 'Cancelled Soup',
          variantName: null,
          addonNames: [],
          quantity: 1,
          spiceLevel: null,
          notes: null,
          isVoided: true,
        },
      ],
    });

    expect(text).toContain('MOGAL MANGALAM');
    expect(text).toContain('Table : T1 + T2');
    expect(text).toContain('Round : #2 (CUSTOMER)');
    expect(text).toContain('2x Paneer Tikka (Full)');
    expect(text).toContain('   + Extra Mint Chutney');
    expect(text).toContain('   [Spice: spicy]');
    expect(text).toContain('ORDER NOTE: Allergy: no peanuts');
    expect(text).not.toContain('Cancelled Soup');
  });
});
