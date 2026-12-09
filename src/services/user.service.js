import axios from 'axios';
import authHeader from './auth-header';
import { logError } from "../utils/logError";

const API_URL = import.meta.env.REACT_APP_BACKEND_URL + '/v1/admin/';
const API_CUS_URL = import.meta.env.REACT_APP_BACKEND_URL + '/v1/cus/';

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

  // The signed-in user's profile: { username, firstname, lastname, email, mobilenum, fromLocation,
  // roles, status, bookingAgentId, bookingAgentCode, bookingAgentName }.
  getMyProfile() {
    return get('me');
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
  // dateParams: { fromDate, toDate, dateField } from DateRangeFilter's dateFilterParams(), or {}.
  // paymentStatus: optional 'UN' (pending, incl. no status) or 'PD' (paid); filtered on the server.
  // statuses: optional booking status codes to narrow the list to, e.g. ['DL', 'CL'].
  // sort: optional { sortBy: 'bookingDate'|'createDate', sortDir: 'asc'|'desc' }; done on the server.
  // agent: optional Agent / Channel filter - a booking agent id, 'ON' (Online, no agent) or
  // 'OF' (Offline, no agent); filtered on the server.
  getAllBookings(page = 0, size = 50, direction = "FROM", dateParams = {}, paymentStatus, statuses, sort = {}, agent){
    const params = { page, size, direction, ...dateParams, ...sort };
    if (paymentStatus) params.paymentStatus = paymentStatus;
    if (statuses?.length) params.status = statuses.join(',');
    if (agent) params.agent = agent;
    return get('getAllBooking', params);
  }
  // view: 'open' (default) asks the server to leave out converted enquiries (status CV);
  // 'converted' asks for only those. The server filters before paging, so page counts are right;
  // the page also filters on screen as a safety net.
  // sort: optional { sortBy, sortDir } as for getAllBookings.
  getPartialBookings(page = 0, size = 50, view = 'open', dateParams = {}, sort = {}){
    const params = { page, size, ...dateParams, ...sort };
    if (view === 'converted') params.onlyConverted = true;
    else params.excludeConverted = true;
    return get('getEnq', params);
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

  // ---- Payment ----------------------------------------------------------------
  // PUT payment/{bookingId}?paymentStatus=PD&paymentMode=ON|CA  (mark paid)
  // PUT payment/{bookingId}?paymentStatus=UN                    (mark unpaid; mode is cleared)
  // An online payment may carry an optional &transactionId=… (cleared for cash / unpaid).
  // Admin / Operator / Booking Agent only. Resolves to the updated booking.
  updatePayment(bookingId, paymentStatus, paymentMode, transactionId){
    const params = { paymentStatus };
    if (paymentStatus === 'PD' && paymentMode) {
      params.paymentMode = paymentMode;
    }
    if (paymentStatus === 'PD' && paymentMode === 'ON') {
      params.transactionId = String(transactionId ?? '').trim();
    }
    return put(`payment/${encodeURIComponent(bookingId)}`, null, params);
  }

  // GET payment/codes -> { paymentModes: [{code, label}], paymentStatuses: [{code, label}] }
  getPaymentCodes(){
    return get('payment/codes');
  }

  approveEnqiry(enqId, enqStatus){
    return post('apporvenquiry', null, { approveStatus: enqStatus, enquiryID: enqId });
  }

  // Public customer endpoints (no login needed).
  getFromAndToCities() {
    return axios.get(API_CUS_URL + 'home').then((r) => r.data);
  }

  // status: '1' (active) | '0' (inactive) | undefined (all). Sent for servers that filter; the
  // Price page also filters on screen, so it works either way.
  getPricesByFromCity(fromCityId, status) {
    const params = { fromcityid: fromCityId };
    if (status !== undefined) params.status = status;
    return get('fromcityprice', params);
  }

  // PUT updatepice  body: { priceId, priceValue, status: '1' | '0' }
  updatePrice(priceData) {
    return put('updatepice', priceData);
  }

  // POST addprice  body: { fromCityId, toCityId, priceValue, status: '1' | '0' }
  // (endpoint name to be confirmed with the backend; the Price page explains a 404 clearly).
  addPrice(priceData) {
    return post('addprice', priceData);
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
      logError("Error fetching price details", error);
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

  // ---- Login activity (admin only) -------------------------------------------
  // dates: { fromDate, toDate } as YYYY-MM-DD, either optional.
  // -> { totalLogins, totalFailed, activeUsers, users: [...], daily: [{ date, logins, failed }] }
  getLoginActivitySummary(dates = {}){
    return get('loginActivity/summary', dates);
  }
  // Individual sign-in attempts, newest first. filters: { username, success } (both optional).
  getLoginHistory(page = 0, size = 50, dates = {}, filters = {}){
    const params = { page, size, ...dates };
    if (filters.username) params.username = filters.username;
    if (filters.success === true || filters.success === false) params.success = filters.success;
    return get('loginActivity/history', params);
  }

  // page (0-based) and size are sent for server-side paging; a backend that does not page yet
  // ignores them and returns the full list.
  getBookingsByStatus(bookingStatus, page, size, dateParams = {}, agent){
    const params = { bookingStatus, ...dateParams };
    if (page !== undefined) params.page = page;
    if (size !== undefined) params.size = size;
    if (agent) params.agent = agent;
    return get('getBookingByStatus', params);
  }

  // ---- Booking agents (vendors) and commission --------------------------------------
  // GET agents -> [{ id, shortCode, name, status, cityId, ... }] (contact, commissionAmount and
  // counts only for Admin / Operator).
  getAgents(){
    return get('agents');
  }
  // body: { shortCode, name, cityId, contactPerson, mobile, email, gstin, commissionAmount, status }
  addAgent(data){
    return post('agents', data);
  }
  updateAgent(id, data){
    return put(`agents/${encodeURIComponent(id)}`, data);
  }
  // filters: { agentId, status: 'PE'|'ER'|'NA'|'PD', fromDate, toDate, dateField }
  // -> { page: { content: [...], totalCount, ... }, totals: { PE: {count, amount}, ER: ..., NA: ..., PD: ... } }
  getCommissions(filters = {}, page = 0, size = 100){
    const params = { page, size };
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') params[k] = v;
    });
    return get('commissions', params);
  }
  // body: { bookingIds: [..], paidOn: 'YYYY-MM-DD', reference } -> { paidCount }
  payCommissions(data){
    return post('commissions/pay', data);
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

  // ---- Passwords (see docs/user-password-api.md) --------------------------------
  // Passwords always go in the request body, never in the URL (URLs end up in server logs).

  // Admin sets a new password for another user.  PUT updateUserPassword  { userId, newPassword }
  resetUserPassword(userId, newPassword){
    return put('updateUserPassword', { userId, newPassword });
  }

  // The signed-in user changes their own password.  PUT changePassword  { currentPassword, newPassword }
  changeOwnPassword(currentPassword, newPassword){
    return put('changePassword', { currentPassword, newPassword });
  }
}

const userService = new UserService();
export default userService;
