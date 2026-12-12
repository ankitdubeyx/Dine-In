export interface KotLineItem {
  itemName: string;
  variantName: string | null;
  addonNames: string[];
  quantity: number;
  spiceLevel: string | null;
  notes: string | null;
  isVoided: boolean;
}

export interface KotRenderInput {
  restaurantName: string;
  tableLabel: string;
  roundNumber: number;
  placedBy: string;
  createdAt: Date;
  notes: string | null;
  items: KotLineItem[];
}

const LINE_WIDTH = 42;

export function formatOrderKot(input: KotRenderInput): string {
  const divider = '-'.repeat(LINE_WIDTH);
  const istTime = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: true,
  }).format(input.createdAt);

  const lines: string[] = [
    centerText(input.restaurantName.toUpperCase()),
    centerText('*** KITCHEN ORDER TICKET ***'),
    divider,
    `Table : ${input.tableLabel}`,
    `Round : #${input.roundNumber} (${input.placedBy.toUpperCase()})`,
    `Time  : ${istTime}`,
    divider,
  ];

  for (const item of input.items) {
    if (item.isVoided) continue;
    const title = item.variantName
      ? `${item.quantity}x ${item.itemName} (${item.variantName})`
      : `${item.quantity}x ${item.itemName}`;
    lines.push(title);

    for (const addon of item.addonNames) {
      lines.push(`   + ${addon}`);
    }
    if (item.spiceLevel) {
      lines.push(`   [Spice: ${item.spiceLevel}]`);
    }
    if (item.notes) {
      lines.push(`   Note: ${item.notes}`);
    }
  }

  if (input.notes) {
    lines.push(divider);
    lines.push(`ORDER NOTE: ${input.notes}`);
  }

  lines.push(divider);
  return `${lines.join('\n')}\n`;
}

function centerText(text: string): string {
  if (text.length >= LINE_WIDTH) return text.slice(0, LINE_WIDTH);
  const pad = Math.floor((LINE_WIDTH - text.length) / 2);
  return `${' '.repeat(pad)}${text}`;
}
