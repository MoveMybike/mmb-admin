// The signed-in admin user, as saved by AuthService.login (localStorage "user").
// Read fresh on each call: a module-level copy would go stale after logging in as someone else.
export const getLoggedInUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user')) || null;
  } catch (e) {
    return null;
  }
};

// The name recorded in "Created By" / "Updated By": the login username (the same name the
// navbar shows), falling back to email, then id. Null when nobody is signed in.
export const getLoggedInUserName = () => {
  const user = getLoggedInUser();
  const name = user?.username || user?.email || (user?.id !== undefined && user?.id !== null ? String(user.id) : '');
  return name ? String(name).trim() || null : null;
};
