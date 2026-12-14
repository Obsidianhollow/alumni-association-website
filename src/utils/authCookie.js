const DAY_MS = 24 * 60 * 60 * 1000;

// Localhost is same-site, so Lax works over HTTP.
// A deployed site on another host is cross-site. Browsers drop a Lax
// cookie on that request, which sends the user straight back to login.
export const authCookieOptions = (req, { maxAge = false } = {}) => {
  const secure =
    process.env.NODE_ENV === "production" || req.secure === true;

  const options = {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/",
  };

  if (secure) {
    options.partitioned = true;
  }

  if (maxAge) {
    options.maxAge = DAY_MS;
  }

  return options;
};
