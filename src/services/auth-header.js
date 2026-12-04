// Authorization header for the signed-in user, read from storage at call time; {} when signed out.
export default function authHeader() {
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem('user'));
  } catch (e) {
    user = null;
  }

  if (user && user.jwt) {
    return { Authorization: 'Bearer ' + user.jwt }; // for Spring Boot back-end
  }
  return {};
}
