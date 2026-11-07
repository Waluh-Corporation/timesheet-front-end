import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WitnessReviewModal } from "./WitnessReviewModal";
import type { BeritaAcaraReviewResponse } from "@/lib/types";

// Mock toast
const mockNotify = mock(() => {});
mock.module("@/components/Toast", () => ({
  useToast: () => ({
    notify: mockNotify,
  }),
}));

// Mock beritaAcaraService
const mockGetBeritaAcaraReview = mock(async (_id: string | number): Promise<BeritaAcaraReviewResponse> => {
  return {
    submission_id: "sub-123",
    status: "pending_witness",
    month: 10,
    year: 2026,
    notes: "Overtime due to critical release deployment",
    preview_pdf_url: "/api/v1/berita-acara/sub-123/preview/pdf",
    signing_challenge: "mock-signing-challenge-456",
    allowed_credentials: [
      { id: "cred-allowed-1", type: "public-key", transports: ["internal"] },
    ],
    applicant: {
      user_id: 101,
      name: "Budi Santoso",
      npp: "12345",
      department: "Engineering",
      signature_url: "https://s3.example.com/signatures/101.png",
      employee_non_repudiation: true,
    },
    witness: {
      user_id: 102,
      name: "Dewi Sartika",
      signature_url: "https://s3.example.com/signatures/102.png",
      has_signature: true,
      has_passkey: true,
    },
    incidents: [
      {
        date: "2026-10-15",
        day: "Thursday",
        start_time: "08:30",
        end_time: "17:30",
        activity: "System deployment",
        notes: "Badge reader offline",
      },
    ],
  };
});

const mockWitnessAction = mock(async () => ({ message: "Success" }));

mock.module("@/services/beritaAcaraService", () => ({
  getBeritaAcaraReview: mockGetBeritaAcaraReview,
  witnessAction: mockWitnessAction,
}));

// Mock webauthn assertDocumentSigning
const mockAssertDocumentSigning = mock(async (_challenge: string, _creds?: any) => ({
  credential_id: "cred-allowed-1",
  authenticator_data: "auth-data-123",
  client_data_json: "client-json-123",
  signature: "sig-123",
  user_handle: "user-123",
}));

mock.module("@/lib/webauthn", () => ({
  assertDocumentSigning: mockAssertDocumentSigning,
  passkeysSupported: () => true,
}));

describe("WitnessReviewModal Component", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockNotify.mockClear();
    mockGetBeritaAcaraReview.mockClear();
    mockWitnessAction.mockClear();
    mockAssertDocumentSigning.mockClear();
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
  });

  it("does not render when isOpen is false", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={false}
          onClose={() => {}}
          submissionId="sub-123"
        />
      );
    });

    expect(container.innerHTML).toBe("");
  });

  it("renders review details, PDF preview iframe, incidents, and dual signature cards", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={true}
          onClose={() => {}}
          submissionId="sub-123"
        />
      );
    });

    // Wait for async fetch
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const html = document.body.innerHTML;
    expect(html).toContain("Witness Review - Attendance Incident Report");
    expect(html).toContain("Passkey Hardware Secured (Non-Repudiation Ready)");
    expect(html).toContain("Budi Santoso");
    expect(html).toContain("Dewi Sartika");
    expect(html).toContain("Badge reader offline");
    expect(html).toContain("2026-10-15");

    // Check iframe
    const iframe = document.body.querySelector('iframe[data-testid="pdf-preview-iframe"]') as HTMLIFrameElement;
    expect(iframe).toBeDefined();
    expect(iframe?.src).toContain("/api/v1/berita-acara/sub-123/preview/pdf");
  });

  it("triggers passkey signing and forwards assertion payload when Sign & Approve is clicked", async () => {
    const mockCompleted = mock(() => {});
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={true}
          onClose={() => {}}
          submissionId="sub-123"
          onActionCompleted={mockCompleted}
        />
      );
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const buttons = document.body.querySelectorAll("button");
    const approveBtn = Array.from(buttons).find((b) =>
      b.textContent?.includes("Sign & Approve")
    );
    expect(approveBtn).toBeDefined();

    await act(async () => {
      approveBtn?.click();
    });

    expect(mockAssertDocumentSigning).toHaveBeenCalledWith(
      "mock-signing-challenge-456",
      expect.anything()
    );
    expect(mockWitnessAction).toHaveBeenCalledWith(
      "sub-123",
      "approve",
      undefined,
      expect.objectContaining({ credential_id: "cred-allowed-1" })
    );
    expect(mockCompleted).toHaveBeenCalled();
  });

  it("gracefully falls back to standard approval when passkey assertion fails or is canceled", async () => {
    mockAssertDocumentSigning.mockImplementationOnce(async () => {
      throw new Error("User canceled authenticator dialog");
    });

    const mockCompleted = mock(() => {});
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={true}
          onClose={() => {}}
          submissionId="sub-123"
          onActionCompleted={mockCompleted}
        />
      );
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const buttons = document.body.querySelectorAll("button");
    const approveBtn = Array.from(buttons).find((b) =>
      b.textContent?.includes("Sign & Approve")
    );

    await act(async () => {
      approveBtn?.click();
    });

    expect(mockAssertDocumentSigning).toHaveBeenCalled();
    // Fallback sends undefined assertion
    expect(mockWitnessAction).toHaveBeenCalledWith(
      "sub-123",
      "approve",
      undefined,
      undefined
    );
    expect(mockCompleted).toHaveBeenCalled();
  });

  it("handles rejection workflow with notes", async () => {
    const mockCompleted = mock(() => {});
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={true}
          onClose={() => {}}
          submissionId="sub-123"
          onActionCompleted={mockCompleted}
        />
      );
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Click "Reject / Request Revision"
    const rejectToggleBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Reject / Request Revision")
    );
    expect(rejectToggleBtn).toBeDefined();

    await act(async () => {
      rejectToggleBtn?.click();
    });

    // Find textarea
    const textarea = document.body.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea).toBeDefined();

    await act(async () => {
      textarea.value = "Please correct the time on Oct 15";
      const changeEvent = new (window as any).Event("change", { bubbles: true });
      textarea.dispatchEvent(changeEvent);
      const reactPropsKey = Object.keys(textarea).find((k) => k.startsWith("__reactProps"));
      if (reactPropsKey) {
        (textarea as any)[reactPropsKey]?.onChange?.({ target: { value: "Please correct the time on Oct 15" } });
      }
    });

    // Click "Send Rejection"
    const sendRejectBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Send Rejection")
    );
    expect(sendRejectBtn).toBeDefined();

    await act(async () => {
      sendRejectBtn?.click();
    });

    expect(mockWitnessAction).toHaveBeenCalledWith(
      "sub-123",
      "reject",
      "Please correct the time on Oct 15"
    );
    expect(mockCompleted).toHaveBeenCalled();
  });
});
