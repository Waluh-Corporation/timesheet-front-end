import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WitnessReviewModal } from "./WitnessReviewModal";
import type { WitnessRequestItem } from "@/lib/types";

// Stable mock for Toast
const mockNotify = mock(() => {});
mock.module("@/components/Toast", () => ({
  useToast: () => ({
    notify: mockNotify,
  }),
}));

// Mock witnessAction from beritaAcaraService
const mockWitnessAction = mock(async () => ({ message: "Success" }));
mock.module("@/services/beritaAcaraService", () => ({
  witnessAction: mockWitnessAction,
}));

// Mock getUserSignature from signatureService
const mockGetUserSignature = mock(async () => ({ has_signature: true }));
mock.module("@/services/signatureService", () => ({
  getUserSignature: mockGetUserSignature,
}));

describe("WitnessReviewModal Component", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockNotify.mockClear();
    mockWitnessAction.mockClear();
    mockGetUserSignature.mockReset();
    mockGetUserSignature.mockResolvedValue({ has_signature: true });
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
          requests={[]}
          onActionCompleted={() => {}}
        />
      );
    });

    expect(container.innerHTML).toBe("");
  });

  it("renders empty state when requests is empty and isOpen is true", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={true}
          onClose={() => {}}
          requests={[]}
          onActionCompleted={() => {}}
        />
      );
    });

    expect(document.body.innerHTML).toContain("No Pending Requests");
  });

  it("renders pending requests and triggers approve action", async () => {
    const mockCompleted = mock(() => {});
    const sampleRequests: WitnessRequestItem[] = [
      {
        id: "req-1",
        user_id: 10,
        user_name: "Budi Santoso",
        month: 10,
        year: 2026,
        status: "pending",
        submitted_at: "2026-10-24T10:00:00Z",
        notes: "Please review and sign",
      },
    ];

    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={true}
          onClose={() => {}}
          requests={sampleRequests}
          onActionCompleted={mockCompleted}
        />
      );
    });

    expect(document.body.innerHTML).toContain("Budi Santoso");
    expect(document.body.innerHTML).toContain("October 2026");

    // Find and click approve button
    const buttons = document.body.querySelectorAll("button");
    const approveBtn = Array.from(buttons).find((b) =>
      b.textContent?.includes("Sign & Approve")
    );
    expect(approveBtn).toBeDefined();

    await act(async () => {
      approveBtn?.click();
    });

    expect(mockWitnessAction).toHaveBeenCalledWith("req-1", "approve");
  });

  it("renders Berita Acara activity items and missing-signature warning", async () => {
    mockGetUserSignature.mockResolvedValue({ has_signature: false });
    const sampleRequests: WitnessRequestItem[] = [
      {
        id: "req-2",
        user_id: 11,
        employee_name: "Siti Rahma",
        month: 12,
        year: 2026,
        status: "pending_witness",
        employee_signed_at: "2026-12-28T09:00:00Z",
        items: [
          {
            date: "2026-12-15",
            start_time: "08:00",
            end_time: "17:00",
            notes: "Onsite client deployment",
          },
        ],
      },
    ];

    root = createRoot(container);
    await act(async () => {
      root?.render(
        <WitnessReviewModal
          isOpen={true}
          onClose={() => {}}
          requests={sampleRequests}
          onActionCompleted={() => {}}
        />
      );
    });

    expect(document.body.innerHTML).toContain("Siti Rahma");
    expect(document.body.innerHTML).toContain("Onsite client deployment");
    expect(document.body.innerHTML).toContain("Upload Signature");
  });
});

