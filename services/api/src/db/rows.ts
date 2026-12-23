/** The row a statement must return (a key row read back in its own transaction, a RETURNING of a locked row). */
export function onlyRow<T>(rows: readonly T[], what: string): T {
  const [row] = rows;
  if (row === undefined) throw new Error(`${what}: expected a row, got none`);
  return row;
}
