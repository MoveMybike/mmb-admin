import axios from "axios";
import EventBus from "../common/EventBus";
import { isTokenValid } from "../common/jwt";

const API_URL = import.meta.env.REACT_APP_BACKEND_URL + '/api/auth/';
export const SIGNIN_URL = API_URL + "signin";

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
