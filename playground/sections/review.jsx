import { Review, Pill, Menu, MenuItem, IconButton, Shelf } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

const LONG = "Best soundtrack of anything this year. Every song lands on a cut, the lead steals every scene he is in, "
  + "and the twins never feel like a trick. I want to watch it again just for the music, and then once more for the "
  + "diner scene, where the background songs line up with the dialogue.";

function Mine() {
  return (
    <Menu trigger={<IconButton icon="ellipsis-vertical" label="Your review" variant="ghost" size="sm" />}>
      <MenuItem icon="pencil">Edit</MenuItem>
      <MenuItem icon="trash-2">Delete</MenuItem>
    </Menu>
  );
}

const Seen = () => <Pill size="sm" tone="ok" icon="check">Watched</Pill>;

export default function ReviewSection() {
  return (
    <Section id="review" title="Review">
      <Sub title="In a list: the reader's own first, words, a rating alone, concealed words">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 560 }}>
          <Review author="Sam" rating={8} when="2 days ago" edited context={<Seen />} mine actions={<Mine />}>
            The juke joint sequence, where the music pulls in every era at once, is the best scene of the year.
          </Review>
          <Review author="Alex" rating={9} when="5 days ago" context={<Seen />}>{LONG}</Review>
          <Review author="Mika" rating={7} when="3 weeks ago" />
          <Review author="Jo" rating={6} when="1 week ago" context={<Seen />} concealed>
            Loved the first half, but the turn at the juke joint felt like a different film.
          </Review>
        </div>
      </Sub>
      <Sub title="As cards in a Shelf, each opening as a whole (onOpen), clamped to three lines">
        <Shelf title="Reviews" sub="7.5/10 from 4 friends" perView={{ 0: 1.15, 560: 2.3, 900: 3.4 }}>
          <Review author="Sam" rating={8} when="2 days ago" mine clamp={3} onOpen={() => {}} actions={<Mine />}>
            The juke joint sequence is the best scene of the year.
          </Review>
          <Review author="Alex" rating={9} when="5 days ago" clamp={3} onOpen={() => {}}>{LONG}</Review>
          <Review author="Jo" rating={6} when="1 week ago" concealed clamp={3} onOpen={() => {}}>
            Loved the first half, but the turn felt like a different film.
          </Review>
          <Review author="Mika" rating={7} when="3 weeks ago" clamp={3} onOpen={() => {}} />
        </Shelf>
      </Sub>
      <Sub title="subject: a list read away from what is reviewed, out of 5, in other words">
        <div style={{ maxWidth: 480 }}>
          <Review author="Bea" rating={4} max={5} ratingLabel="4 stars of 5" when="yesterday"
            subject={<strong style={{ color: "var(--fg-1)" }}>Lemon drizzle cake</strong>}
            concealLabel="Mentions a secret ingredient" concealed>
            A spoonful of yoghurt in the batter keeps it moist for days.
          </Review>
        </div>
      </Sub>
    </Section>
  );
}
