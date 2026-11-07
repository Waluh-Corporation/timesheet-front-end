"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  IconShieldCheck,
  IconShield,
  IconFileText,
  IconCheck,
  IconX,
  IconLoader2,
  IconAlertCircle,
  IconSignature,
  IconEye,
  IconRefresh,
} from "@tabler/icons-react";
import { Modal } from "@/components/tabler";
import { useToast } from "@/components/Toast";
import {
  getBeritaAcaraReview,
  witnessAction,
} from "@/services/beritaAcaraService";
import { assertDocumentSigning } from "@/lib/webauthn";
import type {
  BeritaAcaraReviewResponse,
  WebAuthnAssertionPayload,
} from "@/lib/types";

export interface WitnessReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  submissionId: string | number;
  onActionCompleted?: () => void;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function WitnessReviewModal({
  isOpen,
  onClose,
  submissionId,
  onActionCompleted,
}: Readonly<WitnessReviewModalProps>) {
  const { notify } = useToast();
  const [reviewData, setReviewData] = useState<BeritaAcaraReviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [rejectNotes, setRejectNotes] = useState("");
  const [showPdfPreview, setShowPdfPreview] = useState(true);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const fetchReview = useCallback(async () => {
    if (!submissionId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getBeritaAcaraReview(submissionId);
      setReviewData(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load review details";
      setError(msg);
      notify(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [submissionId, notify]);

  useEffect(() => {
    if (isOpen && submissionId) {
      fetchReview();
      setIsRejecting(false);
      setRejectNotes("");
      setFallbackNotice(null);
      setShowPdfPreview(true);
    } else {
      setReviewData(null);
    }
  }, [isOpen, submissionId, fetchReview]);

  const applicant = reviewData?.applicant || reviewData?.employee;
  const applicantName = applicant?.name || "Requester";
  const applicantDept = applicant?.department;
  const applicantNpp = applicant?.npp;
  const applicantSignatureUrl = applicant?.signature_url;
  const isEmployeeNonRepudiation = Boolean(applicant?.employee_non_repudiation);

  const witness = reviewData?.witness;
  const witnessName = witness?.name || witness?.witness_name || "Designated Witness";
  const hasWitnessPasskey = Boolean(
    witness?.has_witness_passkey ??
    witness?.has_passkey ??
    reviewData?.has_witness_passkey
  );

  const handleSignAndApprove = async () => {
    if (!reviewData) return;
    setProcessing(true);
    setFallbackNotice(null);

    let assertionPayload: WebAuthnAssertionPayload | undefined = undefined;

    if (hasWitnessPasskey && reviewData.signing_challenge) {
      try {
        assertionPayload = await assertDocumentSigning(
          reviewData.signing_challenge,
          reviewData.allowed_credentials
        );
      } catch (err: unknown) {
        console.warn("Passkey assertion skipped or failed, proceeding with fallback standard signing:", err);
        assertionPayload = undefined;
        setFallbackNotice("Passkey biometric prompt was canceled or unavailable. Submitting standard approval.");
      }
    }

    try {
      await witnessAction(submissionId, "approve", undefined, assertionPayload);
      notify(
        assertionPayload
          ? "Berita Acara endorsed with hardware passkey non-repudiation! 🔐"
          : "Berita Acara endorsed and approved as witness! ✍️",
        "success"
      );
      onActionCompleted?.();
      onClose();
    } catch (err: unknown) {
      notify(
        err instanceof Error ? err.message : "Failed to endorse Berita Acara",
        "error"
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    const notes = rejectNotes.trim();
    if (!notes) {
      notify("Please provide revision notes explaining the rejection reason", "error");
      return;
    }
    setProcessing(true);
    try {
      await witnessAction(submissionId, "reject", notes);
      notify("Berita Acara rejected with revision notes", "info");
      onActionCompleted?.();
      onClose();
    } catch (err: unknown) {
      notify(
        err instanceof Error ? err.message : "Failed to reject Berita Acara",
        "error"
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <div className="avatar avatar-xs bg-primary-lt rounded text-primary">
            <IconShieldCheck size={18} />
          </div>
          <span className="fw-bold">Witness Review - Attendance Incident Report</span>
          {hasWitnessPasskey ? (
            <span
              className="badge bg-success-lt d-inline-flex align-items-center gap-1"
              title="Witness has registered hardware passkey credentials"
            >
              <IconShieldCheck size={14} />
              Passkey Hardware Secured (Non-Repudiation Ready)
            </span>
          ) : (
            <span
              className="badge bg-secondary-lt d-inline-flex align-items-center gap-1"
              title="Standard approval without WebAuthn hardware assertion"
            >
              <IconShield size={14} />
              Standard Signatory (Fallback Mode)
            </span>
          )}
        </div>
      }
      footer={
        <div className="d-flex align-items-center justify-content-between w-100 flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={onClose}
            disabled={processing}
          >
            Close
          </button>

          {!isRejecting ? (
            <div className="d-flex align-items-center gap-2 ms-auto">
              <button
                type="button"
                className="btn btn-outline-danger d-inline-flex align-items-center gap-1"
                onClick={() => setIsRejecting(true)}
                disabled={processing || loading || !reviewData}
              >
                <IconX size={16} />
                <span>Reject / Request Revision</span>
              </button>
              <button
                type="button"
                className="btn btn-primary d-inline-flex align-items-center gap-1"
                onClick={handleSignAndApprove}
                disabled={processing || loading || !reviewData}
              >
                {processing ? (
                  <>
                    <IconLoader2 size={16} className="animate-spin" />
                    <span>Signing...</span>
                  </>
                ) : (
                  <>
                    <IconCheck size={16} />
                    <span>Sign & Approve</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="d-flex align-items-center gap-2 ms-auto">
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setIsRejecting(false)}
                disabled={processing}
              >
                Cancel Rejection
              </button>
              <button
                type="button"
                className="btn btn-danger d-inline-flex align-items-center gap-1"
                onClick={handleReject}
                disabled={processing || !rejectNotes.trim()}
              >
                {processing ? (
                  <IconLoader2 size={16} className="animate-spin" />
                ) : (
                  <IconX size={16} />
                )}
                <span>Send Rejection</span>
              </button>
            </div>
          )}
        </div>
      }
    >
      <div className="d-flex flex-column gap-3">
        {loading && (
          <div className="d-flex flex-column align-items-center justify-content-center py-5">
            <IconLoader2 className="animate-spin text-primary mb-2" size={32} />
            <div className="text-secondary small">Loading Berita Acara review data...</div>
          </div>
        )}

        {error && !loading && (
          <div className="alert alert-danger d-flex align-items-center justify-content-between">
            <div className="d-flex align-items-center gap-2">
              <IconAlertCircle size={20} className="text-danger flex-shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
              onClick={fetchReview}
            >
              <IconRefresh size={14} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {fallbackNotice && (
          <div className="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-0">
            <IconAlertCircle size={18} className="text-warning flex-shrink-0" />
            <span>{fallbackNotice}</span>
          </div>
        )}

        {reviewData && !loading && (
          <>
            {/* Top Toolbar: PDF Preview Button */}
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
              <div className="text-secondary small">
                Submitted for period:{" "}
                <strong className="text-body">
                  {MONTH_NAMES[(reviewData.month || 1) - 1]} {reviewData.year}
                </strong>
                {reviewData.submitted_at && (
                  <span>
                    {" "}• {new Date(reviewData.submitted_at).toLocaleDateString("en-US", { dateStyle: "medium" })}
                  </span>
                )}
              </div>
              {reviewData.preview_pdf_url && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                  onClick={() => setShowPdfPreview(!showPdfPreview)}
                >
                  <IconEye size={14} />
                  <span>{showPdfPreview ? "Hide Document Preview" : "Instant PDF Preview"}</span>
                </button>
              )}
            </div>

            {/* Embedded PDF Preview Iframe */}
            {showPdfPreview && reviewData.preview_pdf_url && (
              <div className="card border shadow-sm">
                <div className="card-header py-2 d-flex align-items-center justify-content-between bg-body-tertiary">
                  <div className="d-flex align-items-center gap-1 small text-secondary">
                    <IconFileText size={16} className="text-primary" />
                    <span className="fw-medium text-body">Instant PDF Document Preview</span>
                  </div>
                  <a
                    href={reviewData.preview_pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-link btn-sm p-0 text-decoration-none small"
                  >
                    Open in new tab &rarr;
                  </a>
                </div>
                <div className="card-body p-0">
                  <iframe
                    src={reviewData.preview_pdf_url}
                    title="Berita Acara PDF Preview"
                    data-testid="pdf-preview-iframe"
                    className="w-100 border-0 rounded-bottom"
                    style={{ height: "420px", display: "block" }}
                  />
                </div>
              </div>
            )}

            {/* Daily Attendance Incidents Table */}
            <div className="card shadow-sm">
              <div className="card-header py-2 bg-body-tertiary d-flex align-items-center justify-content-between">
                <span className="fw-semibold small text-body">
                  Attendance Incident Log ({reviewData.incidents?.length || 0} items)
                </span>
                <span className="badge bg-blue-lt">
                  Total Incidents: {reviewData.incidents?.length || 0}
                </span>
              </div>
              <div className="table-responsive" style={{ maxHeight: "240px" }}>
                <table className="table table-sm table-vcenter card-table table-hover mb-0">
                  <thead>
                    <tr>
                      <th style={{ width: "40px" }}>#</th>
                      <th>Date</th>
                      <th>Day</th>
                      <th>Time Range</th>
                      <th>Activity</th>
                      <th>Incident Justification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(!reviewData.incidents || reviewData.incidents.length === 0) ? (
                      <tr>
                        <td colSpan={6} className="text-center py-3 text-secondary small">
                          No attendance incidents recorded for this period.
                        </td>
                      </tr>
                    ) : (
                      reviewData.incidents.map((inc, idx) => (
                        <tr key={`${inc.date}-${idx}`}>
                          <td className="text-secondary small">{idx + 1}</td>
                          <td className="fw-medium small">{inc.date}</td>
                          <td className="small text-secondary">{inc.day || "-"}</td>
                          <td className="small text-monospace">
                            {inc.start_time || "-"} - {inc.end_time || "-"}
                          </td>
                          <td className="small">{inc.activity || "-"}</td>
                          <td className="small text-body">{inc.notes || "-"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {reviewData.notes && (
                <div className="card-footer py-2 bg-body-tertiary small text-secondary">
                  <strong>Requester Submission Notes:</strong> {reviewData.notes}
                </div>
              )}
            </div>

            {/* Dual Signature Preview Card: Witness on LEFT, Requester on RIGHT */}
            <div className="card shadow-sm">
              <div className="card-header py-2 bg-body-tertiary">
                <span className="fw-semibold small text-body">Signatory Verification Status</span>
              </div>
              <div className="card-body py-3">
                <div className="row g-3">
                  {/* Left Column: Witness Signatory */}
                  <div className="col-12 col-md-6 border-end-md">
                    <div className="d-flex flex-column h-100 p-3 rounded bg-body-tertiary">
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <span className="badge bg-primary-lt">Witness Signatory (Saksi)</span>
                        {hasWitnessPasskey ? (
                          <span className="badge bg-success-lt small d-inline-flex align-items-center gap-1">
                            <IconShieldCheck size={12} />
                            Passkey Ready
                          </span>
                        ) : (
                          <span className="badge bg-secondary-lt small">Standard</span>
                        )}
                      </div>
                      <div className="fw-bold fs-3 text-body mb-1">{witnessName}</div>
                      <div className="text-secondary small mb-3">Designated Monthly Witness</div>
                      <div
                        className="d-flex flex-column align-items-center justify-content-center p-3 border border-dashed rounded bg-white mt-auto"
                        style={{ minHeight: "110px" }}
                      >
                        {reviewData.witness?.signature_url ? (
                          <img
                            src={reviewData.witness.signature_url}
                            alt="Witness Signature Specimen"
                            style={{ maxHeight: "70px", maxWidth: "100%", objectFit: "contain" }}
                          />
                        ) : (
                          <div className="text-secondary small d-flex flex-column align-items-center gap-1">
                            <IconSignature size={24} className="opacity-50" />
                            <span>Awaiting Witness Signature</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Requester / Employee Signatory */}
                  <div className="col-12 col-md-6">
                    <div className="d-flex flex-column h-100 p-3 rounded bg-body-tertiary">
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <span className="badge bg-info-lt">Requester Signatory (Pemohon)</span>
                        {isEmployeeNonRepudiation && (
                          <span className="badge bg-success-lt small d-inline-flex align-items-center gap-1">
                            <IconShieldCheck size={12} />
                            Non-Repudiation Verified
                          </span>
                        )}
                      </div>
                      <div className="fw-bold fs-3 text-body mb-1">{applicantName}</div>
                      <div className="text-secondary small mb-3">
                        {applicantDept ? `${applicantDept} • ` : ""}
                        {applicantNpp ? `NPP: ${applicantNpp}` : "Employee"}
                      </div>
                      <div
                        className="d-flex flex-column align-items-center justify-content-center p-3 border border-dashed rounded bg-white mt-auto"
                        style={{ minHeight: "110px" }}
                      >
                        {applicantSignatureUrl ? (
                          <img
                            src={applicantSignatureUrl}
                            alt="Requester Signature Specimen"
                            style={{ maxHeight: "70px", maxWidth: "100%", objectFit: "contain" }}
                          />
                        ) : (
                          <div className="text-secondary small d-flex flex-column align-items-center gap-1">
                            <IconCheck size={24} className="text-success" />
                            <span>Signed upon submission</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Rejection Revision Notes Input */}
            {isRejecting && (
              <div className="card border-danger-subtle bg-danger-subtle bg-opacity-10 shadow-sm">
                <div className="card-body p-3">
                  <label htmlFor="rejection-notes-textarea" className="form-label text-danger fw-bold small mb-1">
                    Rejection / Revision Reason for {applicantName}:
                  </label>
                  <textarea
                    id="rejection-notes-textarea"
                    className="form-control mb-2"
                    rows={3}
                    placeholder="e.g. Please clarify the missing times on the 10th and provide supporting activity notes..."
                    value={rejectNotes}
                    onChange={(e) => setRejectNotes(e.target.value)}
                    disabled={processing}
                  />
                  <div className="text-secondary small">
                    The requester will be notified to revise the incident report according to these notes.
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
export default WitnessReviewModal;
