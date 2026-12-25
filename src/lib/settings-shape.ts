export type Settings = {
  shopName: string;
  address: string;
  phone: string;
  thanks: string;
  paperMm: 58 | 80;
  payNote: string;
  // cash at the till: tap each note handed over and the change is worked out
  cashNotes: boolean;
};

// kept apart from settings.ts so the browser can use it without pulling in the database
export const textLimits = { shopName: 40, address: 120, phone: 40, thanks: 80, payNote: 80 } as const;
