const PAINTS = ['#eaca49', '#91cbf6', '#ef8ca8', '#a6e58f', '#a99be8', '#fca165'] as const;

export function kartPaint(id: number): string {
  return PAINTS[(id - 1) % PAINTS.length];
}
