import { useState } from "react";
import { Button, Cluster, DataState, List, ListRow, Live, NavItem, Stack, StatTile, StatTiles, Toggle } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

export default function LiveSection() {
  const [on, setOn] = useState(true);
  return (
    <Section id="live" title="Live">
      <Sub title="A region on and off">
        <Stack gap={3}>
          <Toggle on={on} onChange={setOn} label="Online" />
          <Live on={on}>
            <Stack gap={3}>
              <StatTiles>
                <StatTile label="Players" icon="users" value={12} tone="ok" />
                <StatTile label="CPU" icon="cpu" value={41} unit="%" tone="info" />
              </StatTiles>
              <List>
                <ListRow title="Valheim" sub="Running" actions={<Button size="sm" icon="square">Stop</Button>} />
              </List>
            </Stack>
          </Live>
        </Stack>
      </Sub>
      <Sub title="Never answered: the skeleton held still">
        <Live on={false}>
          <DataState loading skeletonLines={3}>never</DataState>
        </Live>
      </Sub>
      <Sub title="A place that needs the network">
        <Cluster gap={2}>
          <NavItem icon="library" label="Library" onClick={() => {}} />
          <NavItem icon="compass" label="Discover" disabled onClick={() => {}} />
        </Cluster>
      </Sub>
    </Section>
  );
}
