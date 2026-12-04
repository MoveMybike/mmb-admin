import axios from 'axios';
import authHeader from './auth-header';

const API_URL = process.env.REACT_APP_BACKEND_URL+'/v1/admin/';
const API_CUS_URL = process.env.REACT_APP_BACKEND_URL+'/v1/cus/';

// Every admin call sends authHeader(), which reads the signed-in user's token at call time
// (a copy taken when this file loaded would go stale after logging out and in again).
// Responses are not copied into localStorage: they contain customer details and nothing reads
// them back (AuthService.logout also clears the keys older versions wrote).
const get = (path, params) =>
  axios.get(API_URL + path, { headers: authHeader(), params }).then((r) => r.data);
const post = (path, body, params) =>
  axios.post(API_URL + path, body, { headers: authHeader(), params }).then((r) => r.data);
const put = (path, body, params) =>
  axios.put(API_URL + path, body, { headers: authHeader(), params }).then((r) => r.data);

class UserService {
  // ---- Cities ----------------------------------------------------------------
  getFromCities() {
    return get('getfromcity');
  }
  getToCities() {
    return get('gettocity');
  }
  addFromCities(data) {
    return post('addfromcity', data);
  }
  updateFromCities(data) {
    return put('updatefromcity', data);
  }
  updateToCities(data) {
    return put('updatetocity', data);
  }
  addToCities(data) {
    return post('addtocity', data);
  }

  getUserBoard() {
    return axios.get(API_URL + 'user', { headers: authHeader() });
  }

  getModeratorBoard() {
    return axios.get(API_URL + 'mod', { headers: authHeader() });
  }

  getAdminBoard() {
    return axios.get(API_URL + 'admin', { headers: authHeader() });
  }

  // ---- Bookings and enquiries --------------------------------------------------
  // direction: "FROM" (bookings originating in the city) | "TO" (bookings destined for it).
  // Ignored by the backend for city-scoped roles' city, which is locked to their own.
  getAllBookings(page = 0, size = 50, direction = "FROM"){
    return get('getAllBooking', { page, size, direction });
  }
  getPartialBookings(page = 0, size = 50){
    return get('getEnq', { page, size });
  }

  getAllPrices(){
    return get('getPrice');
  }

  approveBookings(bookingId,trackingStatus,approveStatus,postponedDate,comments){
    const params = {
      bookingID: bookingId,
      trackingStatus: trackingStatus,
      approveStatus: approveStatus,
    };
    if (postponedDate) {
      params.postponedDate = postponedDate;
    }
    if (comments) {
      params.comments = comments;
    }
    return post('approvebooking', null, params);
  }

  approveEnqiry(enqId, enqStatus){
    return post('apporvenquiry', null, { approveStatus: enqStatus, enquiryID: enqId });
  }

  // Public customer endpoints (no login needed).
  getFromAndToCities() {
    return axios.get(API_CUS_URL + 'home').then((r) => r.data);
  }

  getPricesByFromCity(fromCityId) {
    return get('fromcityprice', { fromcityid: fromCityId });
  }

  updatePrice(priceData) {
    return put('updatepice', priceData);
  }

  // Public customer endpoint. Resolves to undefined when the lookup fails (callers treat that as
  // "no listed price").
  getFromAndToCitiesPrice = async (fromCityId, toCityId) => {
    try {
      const response = await axios.get(API_CUS_URL + 'fromtoprice', {
        params: { tocityId: toCityId, fromcityid: fromCityId },
      });
      return response.data;
    } catch (error) {
      console.error("Error fetching price details", error);
      return undefined;
    }
  };

  addBooking(formData){
    return post('addbooking', formData);
  }

  updateBooking(bookingData){
    return put('editBooking', bookingData);
  }

  getDashboardCounts(){
    return get('dashboardStats');
  }

  // page (0-based) and size are sent for server-side paging; a backend that does not page yet
  // ignores them and returns the full list.
  getBookingsByStatus(bookingStatus, page, size){
    const params = { bookingStatus };
    if (page !== undefined) params.page = page;
    if (size !== undefined) params.size = size;
    return get('getBookingByStatus', params);
  }

  convertBooking(formData,enqId){
    return post('bookingconvert', formData, { enquiryID: enqId });
  }

  // Admin endpoint POST /v1/admin/addeq (the public /v1/cus/createeq is for the customer site).
  // Sent with the signed-in admin's token, so the backend records them as Created By / Updated By.
  addEnquiry(formData){
    return post('addeq', formData);
  }

  // ---------------------------------------------------------------------------
  // User management
  // TODO(endpoints): confirm the real paths / payload shapes with the backend.
  // Current assumptions (all under API_URL = `${BACKEND}/v1/admin/`):
  //   GET  listusers?page=&size=&status=    -> { content: [{ id, username,
  //                                              firstname, lastname, email,
  //                                              mobilenum, fromCityId,
  //                                              fromLocation,
  //                                              roles: ["ROLE_ADMIN", ...],
  //                                              status: "Y" | "N" }],
  //                                              totalCount }
  //        status: "Y" (active) | "N" (inactive) | omitted (all)
  //   POST addUser            body: user object (see AddUserPopup)
  //   PUT  updateuser         body: user object with id, WITHOUT username/password
  //   PUT  updateUserStatus?userID=<id>&status=<"Y"|"N">
  // ---------------------------------------------------------------------------
  getUsers(page = 0, size = 50, status){
    const params = { page, size };
    if (status) {
      params.status = status;
    }
    return get('listusers', params);
  }

  addUser(userData){
    return post('addUser', userData);
  }

  // Username and password are immutable on edit and are not part of userData.
  updateUser(userData){
    return put('updateuser', userData);
  }

  updateUserStatus(userId, status){
    return put('updateUserStatus', null, { userID: userId, status });
  }
}

const userService = new UserService();
export default userService;
