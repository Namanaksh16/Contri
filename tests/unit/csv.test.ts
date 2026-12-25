import { describe, expect, it } from "vitest";
import { csvCell, sanitizeCsvValue } from "@/lib/csv";

describe("CSV formula injection protection", () => {
  it("prefixes values starting with dangerous formula characters", () => {
    expect(csvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(csvCell("+1+1")).toBe("'+1+1");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(1,2)")).toBe("\"'@SUM(1,2)\"");
    expect(csvCell("@admin")).toBe("'@admin");
    expect(csvCell("\t=cmd")).toBe("'\t=cmd");
    expect(csvCell("\r=cmd")).toBe("\"'\r=cmd\"");
  });

  it("handles negative numbers and numeric strings safely", () => {
    expect(csvCell(-500)).toBe("'-500");
    expect(csvCell(1200)).toBe("1200");
  });

  it("quotes and escapes after adding the prefix", () => {
    expect(csvCell('=HYPERLINK("http://evil.example","click")')).toBe(
      "\"'=HYPERLINK(\"\"http://evil.example\"\",\"\"click\"\")\"",
    );
    expect(csvCell('=1+1\nnext')).toBe("\"'=1+1\nnext\"");
  });

  it("leaves normal values unchanged", () => {
    expect(csvCell("Dinner at Beach Cafe")).toBe("Dinner at Beach Cafe");
    expect(csvCell("Rahul, Priya")).toBe('"Rahul, Priya"');
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell("")).toBe("");
  });

  it("sanitizeCsvValue checks only the first character", () => {
    expect(sanitizeCsvValue("a=b")).toBe("a=b");
    expect(sanitizeCsvValue("=a")).toBe("'=a");
  });
});
