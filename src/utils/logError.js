// Log a failed request without leaking anything sensitive.
//
// A raw axios error carries the request headers (the login token) and the request body
// (customer details, and passwords on user / password forms). Logging it with console.error puts
// all of that in the browser console, where extensions, screenshots and error-monitoring tools
// can pick it up. This logs only what is needed to diagnose the failure.
export const logError = (context, error) => {
  const config = error?.config || {};
  let path = '';
  try {
    // Path only: query strings can carry ids or personal data.
    path = config.url ? new URL(config.url, window.location.origin).pathname : '';
  } catch (e) {
    path = '';
  }
  console.error(context, {
    method: config.method ? String(config.method).toUpperCase() : undefined,
    path: path || undefined,
    status: error?.response?.status,
    code: error?.code,
    message: error?.message,
  });
};

export default logError;
