import axios from "axios";
import EventBus from "../common/EventBus";
import { isTokenValid } from "../common/jwt";

const API_URL = import.meta.env.REACT_APP_BACKEND_URL + '/api/auth/';
export const SIGNIN_URL = API_URL + "signin";
export const REFRESH_URL = API_URL + "refresh";

// Copies of server data that older code saved in the browser. They hold customer names, phone
// numbers and emails, nothing reads them back, and they must not outlive the session.
const CACHED_DATA_KEYS = [
  "AllBooking", "EnquiryData", "NewEnquiry", "cityData", "priceData", "fromCityPrice",
  "getPrice", "getfromcity", "gettocity", "addfromcity", "updatefromcity", "addtocity", "updatetocity",
];

class AuthService {
  login(username, password) {
    return axios
      .post(SIGNIN_URL, {
        username,
        password
      })
      .then(response => {
        if (response.data.jwt) {
          localStorage.setItem("user", JSON.stringify(response.data));
          EventBus.dispatch("login", response.data);
        }

        return response.data;
      });
  }

  // Renew the login: trades the current, still-valid token for a fresh one and stores it.
  // Resolves to the stored user; rejects when the server refuses (expired, session cap reached,
  // account inactive). The caller decides what to do then: this does not log out by itself.
  refresh() {
    const user = this.getCurrentUser();
    if (!user?.jwt) return Promise.reject(new Error("Not logged in"));
    return axios
      .post(REFRESH_URL, null, { headers: { Authorization: `Bearer ${user.jwt}` } })
      .then((response) => {
        const data = response.data;
        if (!data?.jwt) throw new Error("No token in the refresh response");
        // Another tab may have logged out or in as someone else meanwhile: don't overwrite that.
        const current = this.getCurrentUser();
        if (!current || current.username !== user.username) throw new Error("Session changed in another tab");
        const next = { ...current, ...data };
        localStorage.setItem("user", JSON.stringify(next));
        EventBus.dispatch("login", next);
        return next;
      });
  }

  // Forget the login and every cached copy of server data.
  logout() {
    localStorage.removeItem("user");
    CACHED_DATA_KEYS.forEach((key) => localStorage.removeItem(key));
  }

  register(username, email, password,firstname,lastname,mobilenum) {
    return axios.post(API_URL + "signup", {
      username,
      email,
      password,
      firstname,
      lastname,
      mobilenum
    });
  }

  getCurrentUser() {
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch (e) {
      return null;
    }
  }

  // The stored user, only while their token is still valid.
  getValidUser() {
    const user = this.getCurrentUser();
    return user && user.jwt && isTokenValid(user.jwt) ? user : null;
  }
}

export default new AuthService();
