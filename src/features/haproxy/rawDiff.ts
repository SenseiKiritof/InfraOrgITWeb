export type RawDiffLine = { type: "same" | "add" | "remove"; text: string };

function splitLines(value: string): string[] {
  return value === "" ? [] : value.split("\n");
}

/** Line diff (LCS) sufficient for a HAProxy configuration of a few hundred lines. */
export function diffRawLines(before: string, after: string): RawDiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);
  const rows = a.length;
  const cols = b.length;
  const lcs: number[][] = Array.from({ length: rows + 1 }, () =>
    new Array<number>(cols + 1).fill(0),
  );
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const result: RawDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (a[i] === b[j]) {
      result.push({ type: "same", text: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      result.push({ type: "remove", text: a[i] });
      i++;
    } else {
      result.push({ type: "add", text: b[j] });
      j++;
    }
  }
  while (i < rows) {
    result.push({ type: "remove", text: a[i] });
    i++;
  }
  while (j < cols) {
    result.push({ type: "add", text: b[j] });
    j++;
  }
  return result;
}
