import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QrCode, ReadyList } from "@thekrystalship/krystal";
import { qrModules } from "@thekrystalship/krystal/lib/qr";

describe("ReadyList", () => {
  it("says how each seat stands in a word, and what a waiting person is doing in its place", () => {
    render(<ReadyList label="Seats" labels={{ host: "DM" }} seats={[
      { name: "Dana", host: true, state: "ready" },
      { name: "Ilse", you: true, state: "ready" },
      { name: "Theo", state: "waiting" },
      { name: "Noor", state: "waiting", doing: "Choosing" },
      { name: "Rafa", state: "absent" },
      { state: "open" },
    ]} />);
    const seats = within(screen.getByRole("list", { name: "Seats" })).getAllByRole("listitem");
    expect(within(seats[0]).getByText("DM")).toBeTruthy();
    expect(within(seats[1]).getByText("You")).toBeTruthy();
    expect(within(seats[1]).getByText("Ready")).toBeTruthy();
    expect(within(seats[2]).getByText("Not ready")).toBeTruthy();
    expect(within(seats[3]).getByText("Choosing")).toBeTruthy();
    expect(within(seats[3]).queryByText("Not ready")).toBeNull();
    expect(within(seats[4]).getByText("Not here")).toBeTruthy();
    expect(within(seats[5]).getByText("Open seat")).toBeTruthy();
  });

  it("opens a seat only where it is given something to open", async () => {
    const open = vi.fn();
    render(<ReadyList seats={[{ name: "Ilse", detail: "Mira", state: "ready", onOpen: open }, { name: "Theo", state: "ready" }]} />);
    await userEvent.click(screen.getByRole("button", { name: /Ilse/ }));
    expect(open).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("button").length).toBe(1);
  });
});

describe("QrCode", () => {
  // The address's code as an independent encoder draws it.
  const CODE = [
    "#######...##...######.#######",
    "#.....#..#.##.....#.#.#.....#",
    "#.###.#.#####.#.#..##.#.###.#",
    "#.###.#.#.......##.#..#.###.#",
    "#.###.#.##...###.####.#.###.#",
    "#.....#.##.#.#####....#.....#",
    "#######.#.#.#.#.#.#.#.#######",
    "........#..###.#..##.........",
    "#.#####..###..##.###..#####..",
    "....##..#.###..######.###...#",
    ".#.##.#.#........#..##.##....",
    "..##.#.#.#....#.#..###.#.#.#.",
    "##.##.##.#.##...####.....##..",
    "##..##...#######...#.####...#",
    "#.#####.##..#####...#.#####..",
    "###..........#.#..#.##..#..#.",
    "##....#.####..##.###.....##..",
    "###.#....#.##..###.######.#.#",
    "#.#.#####.#.......#.#...#.#..",
    "#.#.#.....##..#.#.###......#.",
    "#..####..#.......########.###",
    "........###.####....#...#####",
    "#######..#...########.#.###..",
    "#.....#.#....#....###...#...#",
    "#.###.#.#.#...#####.#####.#.#",
    "#.###.#.#........#.###.#.##..",
    "#.###.#.####.#.##.#..#######.",
    "#.....#....#.#.#....#.####.#.",
    "#######.###.#.######.####.#..",
  ];

  it("holds the text it is given", () => {
    expect(qrModules("https://example.com/join/482913").map((row) => row.map((dark) => (dark ? "#" : ".")).join(""))).toEqual(CODE);
  });

  it("grows with the text and refuses one it cannot hold", () => {
    expect(qrModules("a").length).toBe(21);
    expect(qrModules("a".repeat(213)).length).toBe(57);
    expect(() => qrModules("a".repeat(214))).toThrow(RangeError);
  });

  it("is one image named by its label", () => {
    render(<QrCode value="https://example.com" label="Join code 482913" />);
    expect(screen.getByRole("img", { name: "Join code 482913" })).toBeTruthy();
  });
});
