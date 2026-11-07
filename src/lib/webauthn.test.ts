import { describe, it, expect, mock } from "bun:test";
import {
  bufToBase64url,
  base64urlToBuf,
  passkeysSupported,
  assertDocumentSigning,
} from "./webauthn";

function setMockCredentials(mockGet: any) {
  Object.defineProperty(globalThis.navigator, "credentials", {
    value: { get: mockGet },
    configurable: true,
    writable: true,
  });
}

function clearMockCredentials() {
  Object.defineProperty(globalThis.navigator, "credentials", {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

describe("webauthn utilities and document signing assertion", () => {
  describe("buffer and base64url conversions", () => {
    it("converts ArrayBuffer to base64url and back to ArrayBuffer identically", () => {
      const originalBytes = new Uint8Array([72, 101, 108, 108, 111, 32, 87, 111, 114, 108, 100, 255, 0, 128]);
      const base64url = bufToBase64url(originalBytes.buffer);

      // Verify no standard base64 characters that are unsafe (+, /, =)
      expect(base64url).not.toContain("+");
      expect(base64url).not.toContain("/");
      expect(base64url).not.toContain("=");

      const decodedBuf = base64urlToBuf(base64url);
      const decodedBytes = new Uint8Array(decodedBuf);

      expect(decodedBytes.length).toBe(originalBytes.length);
      for (let i = 0; i < originalBytes.length; i++) {
        expect(decodedBytes[i]).toBe(originalBytes[i]);
      }
    });

    it("handles null and undefined safely in bufToBase64url", () => {
      expect(bufToBase64url(null)).toBe("");
      expect(bufToBase64url(undefined)).toBe("");
    });

    it("handles null, undefined, and invalid base64 safely in base64urlToBuf", () => {
      expect(base64urlToBuf(null).byteLength).toBe(0);
      expect(base64urlToBuf(undefined).byteLength).toBe(0);
      expect(base64urlToBuf("" as any).byteLength).toBe(0);
      expect(base64urlToBuf(new ArrayBuffer(4)).byteLength).toBe(4);
    });
  });

  describe("passkeysSupported", () => {
    it("detects support based on window.PublicKeyCredential", () => {
      const orig = (globalThis as any).window.PublicKeyCredential;
      try {
        (globalThis as any).window.PublicKeyCredential = class MockPK {};
        expect(passkeysSupported()).toBe(true);

        (globalThis as any).window.PublicKeyCredential = undefined;
        expect(passkeysSupported()).toBe(false);
      } finally {
        (globalThis as any).window.PublicKeyCredential = orig;
      }
    });
  });

  describe("assertDocumentSigning", () => {
    it("throws when WebAuthn is unsupported in current environment", async () => {
      const orig = (globalThis as any).window.PublicKeyCredential;
      try {
        (globalThis as any).window.PublicKeyCredential = undefined;
        await expect(assertDocumentSigning("Y2hhbGxlbmdlLTEyMw")).rejects.toThrow(
          "Passkeys/WebAuthn is not supported in this browser environment"
        );
      } finally {
        (globalThis as any).window.PublicKeyCredential = orig;
      }
    });

    it("throws when authenticator returns null", async () => {
      const origPK = (globalThis as any).window.PublicKeyCredential;
      try {
        (globalThis as any).window.PublicKeyCredential = class MockPK {};
        setMockCredentials(mock(async () => null));

        await expect(assertDocumentSigning("Y2hhbGxlbmdlLTEyMw")).rejects.toThrow(
          "No passkey credential returned from authenticator"
        );
      } finally {
        (globalThis as any).window.PublicKeyCredential = origPK;
        clearMockCredentials();
      }
    });

    it("successfully creates assertion payload with challenge and allowed credentials", async () => {
      const origPK = (globalThis as any).window.PublicKeyCredential;

      const mockAuthData = new Uint8Array([1, 2, 3, 4]).buffer;
      const mockClientDataJSON = new Uint8Array([5, 6, 7, 8]).buffer;
      const mockSignature = new Uint8Array([9, 10, 11, 12]).buffer;
      const mockUserHandle = new Uint8Array([13, 14, 15, 16]).buffer;

      let capturedOptions: any = null;

      try {
        (globalThis as any).window.PublicKeyCredential = class MockPK {};
        setMockCredentials(mock(async (opts: any) => {
          capturedOptions = opts;
          return {
            id: "cred-test-id",
            rawId: new Uint8Array([100, 101]).buffer,
            type: "public-key",
            response: {
              authenticatorData: mockAuthData,
              clientDataJSON: mockClientDataJSON,
              signature: mockSignature,
              userHandle: mockUserHandle,
            },
          };
        }));

        const challenge = "dGVzdC1jaGFsbGVuZ2UtMTIz"; // "test-challenge-123" in base64url
        const allowedCreds = [
          { id: "YWxsb3dlZC1jcmVkLTE", type: "public-key", transports: ["internal"] },
        ];

        const assertion = await assertDocumentSigning(challenge, allowedCreds);

        expect(capturedOptions).toBeDefined();
        expect(capturedOptions.publicKey).toBeDefined();
        expect(capturedOptions.publicKey.challenge instanceof ArrayBuffer).toBe(true);
        expect(capturedOptions.publicKey.allowCredentials?.length).toBe(1);
        expect(capturedOptions.publicKey.allowCredentials[0].type).toBe("public-key");
        expect(capturedOptions.publicKey.allowCredentials[0].transports).toEqual(["internal"]);

        expect(assertion.credential_id).toBe("cred-test-id");
        expect(assertion.authenticator_data).toBe(bufToBase64url(mockAuthData));
        expect(assertion.client_data_json).toBe(bufToBase64url(mockClientDataJSON));
        expect(assertion.signature).toBe(bufToBase64url(mockSignature));
        expect(assertion.user_handle).toBe(bufToBase64url(mockUserHandle));
      } finally {
        (globalThis as any).window.PublicKeyCredential = origPK;
        clearMockCredentials();
      }
    });

    it("supports allowedCredentials as plain string array", async () => {
      const origPK = (globalThis as any).window.PublicKeyCredential;
      let capturedOptions: any = null;

      try {
        (globalThis as any).window.PublicKeyCredential = class MockPK {};
        setMockCredentials(mock(async (opts: any) => {
          capturedOptions = opts;
          return {
            id: "cred-string-array-id",
            type: "public-key",
            response: {
              authenticatorData: new Uint8Array([1]).buffer,
              clientDataJSON: new Uint8Array([2]).buffer,
              signature: new Uint8Array([3]).buffer,
              userHandle: null,
            },
          };
        }));

        const assertion = await assertDocumentSigning("Y2hhbGxlbmdlLWFiYw", [
          "c3RyaW5nLWNyZWQtMQ",
          "c3RyaW5nLWNyZWQtMg",
        ]);
        expect(capturedOptions.publicKey.allowCredentials?.length).toBe(2);
        expect(assertion.credential_id).toBe("cred-string-array-id");
        expect(assertion.user_handle).toBeUndefined();
      } finally {
        (globalThis as any).window.PublicKeyCredential = origPK;
        clearMockCredentials();
      }
    });
  });
});
