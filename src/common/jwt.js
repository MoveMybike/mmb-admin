// JWT helpers. A JWT's payload is base64url (uses - and _ and drops the = padding), which
// plain atob() rejects: convert it to standard base64 first.
export const parseJwt = (token) => {
  try {
    const part = String(token).split('.')[1];
    if (!part) return null;
    let b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    // Decode as UTF-8 so non-English names in the token survive.
    const json = decodeURIComponent(
      atob(b64).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')
    );
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
};

// Expiry time of the token in milliseconds since epoch, or null when it has none / can't be read.
export const tokenExpiryMs = (token) => {
  const payload = parseJwt(token);
  return payload && typeof payload.exp === 'number' ? payload.exp * 1000 : null;
};

// Issue time of the token in milliseconds since epoch, or null.
export const tokenIssuedMs = (token) => {
  const payload = parseJwt(token);
  return payload && typeof payload.iat === 'number' ? payload.iat * 1000 : null;
};

// True when the token can be read and has not expired. A token without an exp claim is treated
// as invalid, matching the previous behaviour.
export const isTokenValid = (token) => {
  const exp = tokenExpiryMs(token);
  return exp !== null && exp > Date.now();
};
