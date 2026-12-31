import { expect, it } from "vitest";

import { toCsv } from "./csv";

it("quotes separators and leaves empty cells empty", () => {
  expect(toCsv(["Name", "Score"], [['Rao, "Ana"', 4.2], ["Bo", null]])).toBe('Name,Score\r\n"Rao, ""Ana""",4.2\r\nBo,');
});

it("never lets a name become a formula", () => {
  expect(toCsv(["Name"], [['=HYPERLINK("http://x")'], ["@cmd"], ["-1"]]).split("\r\n").slice(1)).toEqual([
    `"'=HYPERLINK(""http://x"")"`,
    "'@cmd",
    "'-1",
  ]);
  expect(toCsv(["n"], [[-1]])).toBe("n\r\n-1"); // real numbers stay numbers
});
