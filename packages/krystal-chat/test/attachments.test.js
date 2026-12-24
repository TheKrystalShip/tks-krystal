import { describe, expect, it } from "vitest";
import { acceptFor, prepareAttachment } from "@thekrystalship/krystal-chat";

const PDF = "application/pdf";
const limits = { images: false, documentTypes: [PDF], maxDocumentBytes: 1024 };
const file = (name, type, size = 8) => new File([new Uint8Array(size).fill(37)], name, { type });

describe("a PDF attached to a message", () => {
  it("is sent as it is where the assistant reads PDFs, by its type or its name", async () => {
    const pdf = file("lease.pdf", PDF);
    expect(await prepareAttachment(pdf, limits)).toEqual({ kind: "document", blob: pdf, name: "lease.pdf", mimeType: PDF });
    expect(await prepareAttachment(file("scan.PDF", ""), limits)).toMatchObject({ kind: "document", mimeType: PDF });
  });

  it("is refused with its size where it is too large, and where the assistant reads none", async () => {
    expect((await prepareAttachment(file("lease.pdf", PDF, 4096), limits)).error).toMatch(/lease\.pdf.*4 KB.*1 KB/);
    expect((await prepareAttachment(file("lease.pdf", PDF), { images: false })).error).toMatch(/can.t read/);
  });

  it("is offered by the picker only where it is read", () => {
    expect(acceptFor(limits).split(",")).toContain(PDF);
    expect(acceptFor({ images: true })).not.toContain(PDF);
  });
});
