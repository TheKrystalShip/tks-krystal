import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RatingSummary, Review } from "@thekrystalship/krystal";

describe("Review", () => {
  it("names its author, says its rating out of the maximum and shows its words", () => {
    render(<Review author="Alex" rating={9} when="5 days ago">Best soundtrack of the year.</Review>);
    expect(screen.getByRole("article")).toBeTruthy();
    expect(screen.getByText("Alex")).toBeTruthy();
    expect(screen.getByRole("img", { name: "9 out of 10" })).toBeTruthy();
    expect(screen.getByText("5 days ago")).toBeTruthy();
    expect(screen.getByText("Best soundtrack of the year.")).toBeTruthy();
  });

  it("takes its words for the rating, the maximum and the edited mark from props", () => {
    render(<Review author="Bea" rating={4} max={5} ratingLabel="4 stars of 5" edited editedLabel="changed" />);
    expect(screen.getByRole("img", { name: "4 stars of 5" })).toBeTruthy();
    expect(screen.getByText("changed")).toBeTruthy();
  });

  it("covers concealed words behind a disclosure the reader opens, keeping the rating in view", async () => {
    render(<Review author="Jo" rating={6} concealed concealLabel="Spoilers ahead">The twist is the ending.</Review>);
    const cover = screen.getByRole("button", { name: "Spoilers ahead" });
    expect(cover.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("img", { name: "6 out of 10" })).toBeTruthy();
    await userEvent.setup().click(cover);
    expect(cover.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("The twist is the ending.")).toBeTruthy();
  });

  it("is one button with onOpen, its actions apart, and concealed words only their cover", async () => {
    const onOpen = vi.fn();
    const onEdit = vi.fn();
    render(
      <Review author="Jo" rating={6} concealed onOpen={onOpen} actions={<button type="button" onClick={onEdit}>Edit</button>}>
        The twist is the ending.
      </Review>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Jo, 6 out of 10" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("The twist is the ending.")).toBeNull();
    expect(screen.getByText("Contains spoilers")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Contains spoilers" })).toBeNull();
  });

  it("draws a rating alone with no body, and its subject above the head", () => {
    const { container } = render(<Review author="Mika" rating={7} subject={<span>Lemon cake</span>} />);
    expect(container.querySelector(".k-review__body")).toBeNull();
    expect(screen.getByText("Lemon cake")).toBeTruthy();
  });

  it("marks the reader's own review", () => {
    render(<Review author="Sam" rating={8} mine />);
    expect(screen.getByRole("article").className).toContain("k-review--mine");
  });
});

describe("RatingSummary", () => {
  it("says the mean out of the maximum and how many it is from", () => {
    render(<RatingSummary value={7.5} count={4} />);
    expect(screen.getByRole("img", { name: "7.5 out of 10" })).toBeTruthy();
    expect(screen.getByText("from 4 ratings")).toBeTruthy();
  });

  it("takes its count's words from the site and holds its action", () => {
    render(<RatingSummary value={8} count={1} countLabel={(n) => `from ${n} friend`} action={<button type="button">Write a review</button>} />);
    expect(screen.getByText("from 1 friend")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Write a review" })).toBeTruthy();
  });

  it("says it has none, keeping the action, when nothing is rated", () => {
    render(<RatingSummary count={0} emptyLabel="Nobody has rated it" action={<button type="button">Rate it</button>} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Nobody has rated it")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rate it" })).toBeTruthy();
  });
});
