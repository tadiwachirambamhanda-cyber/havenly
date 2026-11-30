// Where a row sits in its white card, so a list that draws rows one by one (FlatList, SectionList) can give the
// first row the card's top edge and corners and the last row the bottom edge and corners.
export function rowCardEdges(index: number, count: number): { first: boolean; last: boolean } {
  return { first: index === 0, last: index === count - 1 };
}
