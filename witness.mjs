export function chooseWitness(cases) {
  // First find row where row.local.slice(0,4) differs from row.utc.slice(0,4)
  const firstDiff = cases.find(row =>
    row.local?.slice(0, 4) !== row.utc?.slice(0, 4)
  );

  // If no first difference, find one differing in first 7 chars
  if (firstDiff) return firstDiff;
  const secondDiff = cases.find(row =>
    row.local?.slice(0, 7) !== row.utc?.slice(0, 7)
  );
  if (secondDiff) return secondDiff;

  // If no second difference, find row where row.local differs from row.utc
  const thirdDiff = cases.find(row =>
    row.local !== row.utc
  );

  // Return null if no differences found
  return thirdDiff || null;
}
