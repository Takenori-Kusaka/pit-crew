// The shipping fee of one parcel in yen, by its weight in grams.
// [heaviest weight of the band in grams, fee in yen]
const BANDS = [[2000, 700], [5000, 1000], [10000, 1400], [30000, 2200]];

export function shippingFee(weightGrams) {
  const band = BANDS.find(([max]) => weightGrams <= max);
  return band[1];
}
