// Reordering a playlist, without changing the list given.

// Moves the item at `from` so it ends up at index `to`.
export function moved(list, from, to) {
  const result = [...list];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

// Shuffles the list (Fisher–Yates), with `first` (if given and in the list)
// put first, so what is playing stays at the top and the rest follows in a
// new random order.
export function shuffled(list, first, random = Math.random) {
  const rest = list.filter(item => item !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return list.includes(first) ? [first, ...rest] : rest;
}
