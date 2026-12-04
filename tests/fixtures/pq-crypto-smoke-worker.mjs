const equalBytes = (left, right) => {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
};

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  }
});

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/self-test") {
      return new Response("Not Found", { status: 404 });
    }

    try {
      if (
        typeof SubtleCrypto?.supports !== "function" ||
        !SubtleCrypto.supports("encapsulateBits", "ML-KEM-768") ||
        !SubtleCrypto.supports("sign", "ML-DSA-44")
      ) {
        return json({ ok: false, error: "REQUIRED_PQ_PRIMITIVES_UNAVAILABLE" }, 503);
      }

      const kemKeys = await crypto.subtle.generateKey("ML-KEM-768", false, [
        "encapsulateBits",
        "decapsulateBits"
      ]);
      if (!kemKeys?.publicKey || !kemKeys?.privateKey) {
        throw new Error("ML-KEM keypair generation failed");
      }

      const encapsulated = await crypto.subtle.encapsulateBits(
        "ML-KEM-768",
        kemKeys.publicKey
      );
      const recoveredSecret = await crypto.subtle.decapsulateBits(
        "ML-KEM-768",
        kemKeys.privateKey,
        encapsulated.ciphertext
      );
      const kemRoundTrip = equalBytes(
        new Uint8Array(encapsulated.sharedKey),
        new Uint8Array(recoveredSecret)
      );

      const signatureKeys = await crypto.subtle.generateKey("ML-DSA-44", false, [
        "sign",
        "verify"
      ]);
      const message = new TextEncoder().encode("BELYBUZ isolated PQ primitive smoke test");
      const signature = await crypto.subtle.sign(
        "ML-DSA-44",
        signatureKeys.privateKey,
        message
      );
      const signatureValid = await crypto.subtle.verify(
        "ML-DSA-44",
        signatureKeys.publicKey,
        signature,
        message
      );

      const alteredMessage = message.slice();
      alteredMessage[0] ^= 1;
      const alteredSignatureAccepted = await crypto.subtle.verify(
        "ML-DSA-44",
        signatureKeys.publicKey,
        signature,
        alteredMessage
      );

      const result = {
        ok: kemRoundTrip && signatureValid && !alteredSignatureAccepted,
        algorithms: ["ML-KEM-768", "ML-DSA-44"],
        kemRoundTrip,
        signatureValid,
        alteredMessageRejected: !alteredSignatureAccepted
      };
      return json(result, result.ok ? 200 : 500);
    } catch {
      // Never return key material, ciphertext, signatures, or runtime internals.
      return json({ ok: false, error: "PQ_PRIMITIVE_SMOKE_FAILED" }, 500);
    }
  }
};
