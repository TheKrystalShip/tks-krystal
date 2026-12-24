import React from "react";
import { QrCode } from "@thekrystalship/krystal";
import { Section, Sub } from "../kit.jsx";

export default function QrCodeSection() {
  return (
    <Section id="qr-code" title="QrCode">
      <Sub title="An address, no wider than 240 pixels above phone width">
        <QrCode value="https://example.com/join/482913" label="Join code 482913" max={240} />
      </Sub>
    </Section>
  );
}
