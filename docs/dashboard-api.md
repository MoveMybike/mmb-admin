# Dashboard API: what the admin dashboard needs from the backend

The admin dashboard (`src/components/home.component.js`) already reads every field below.
Each part shows up on the dashboard as soon as the backend returns it; until then that part
is hidden (or, for status counts, falls back to the current field names). All changes are
**additions**: nothing existing has to be removed or renamed.

All counts must respect the caller's role, exactly like the booking lists do (a City Manager
gets counts for their own city only).

---

## 1. `GET /v1/admin/dashboardStats`: counts by status code

Add a `byStatus` object: one count per booking status code.

```json
{
  "byStatus": {
    "OP": 12, "MC": 3, "CC": 5, "BC": 30,
    "RP": 8, "SH": 4, "IT": 6, "DH": 2, "OD": 3,
    "DL": 140, "CL": 410,
    "PP": 7, "NR": 2, "OH": 1, "CN": 25
  }
}
```

- Keys are the status codes stored in `booking.status` (see `src/constants/bookingStatus.js`).
- A code missing from `byStatus` is shown as **0**, so the object should list every status the
  caller may see (sending zeros is fine).
- Once `byStatus` is present, the dashboard stops reading the old fields
  (`activeShipment`, `readyForPickup`, `atSourceHub`, …). They can be kept or removed.

## 2. `dashboardStats`: "Needs attention" counts

```json
{
  "attention": {
    "bookingDatePassed": 4,
    "postponedDue": 2,
    "enquiryFollowUp": 7
  }
}
```

| Field | Count of |
|---|---|
| `bookingDatePassed` | bookings with `bookingDate` **before today** and status in `OP, MC, CC, BC, RP` (not picked up yet) |
| `postponedDue` | bookings with status `PP` and `postponedDate` **today or earlier** |
| `enquiryFollowUp` | enquiries with status `OP` created **3 or more days ago** |

"Today" = the business's local date (Asia/Kolkata), not UTC.

The booking list should also return `postponedDate` on each booking (ISO `YYYY-MM-DD`): the
All Bookings page uses it to flag postponed bookings that are due.

## 3. `dashboardStats`: today's work

```json
{
  "today": {
    "pickups": 5,
    "deliveries": 3
  }
}
```

| Field | Count of |
|---|---|
| `pickups` | bookings with `bookingDate` = today and status in `BC, RP` |
| `deliveries` | bookings with status `DH` or `OD` that are due for delivery today (use the backend's delivery date if it has one) |

## 4. `GET /v1/admin/getBookingByStatus`: paging

Accept `page` (0-based) and `size`, as `getAllBooking` does, and return:

```json
{ "content": [ /* bookings */ ], "totalCount": 312 }
```

The status pages already send `page` and `size`. If the response is a plain array (today's
behaviour), they page in the browser; if it is `{ content, totalCount }`, they page on the
server. Newest bookings first, please.

## 5. `dashboardStats`: this month (admins only)

Return only to `ROLE_ADMIN` callers.

```json
{
  "month": {
    "bookings": 120,
    "revenue": 452000,
    "prevBookings": 100,
    "prevRevenue": 381500
  }
}
```

| Field | Meaning |
|---|---|
| `bookings` | bookings created this calendar month (excluding Cancelled) |
| `revenue` | sum of `priceDetails.totalCharges` (incl. GST) for those bookings |
| `prevBookings`, `prevRevenue` | the same for last calendar month, for the "+12% vs last month" line |

---

## Full example response

```json
{
  "byStatus": { "OP": 12, "BC": 30, "RP": 8, "IT": 6, "OD": 3, "DL": 140, "PP": 7, "CN": 25 },
  "attention": { "bookingDatePassed": 4, "postponedDue": 2, "enquiryFollowUp": 7 },
  "today": { "pickups": 5, "deliveries": 3 },
  "month": { "bookings": 120, "revenue": 452000, "prevBookings": 100, "prevRevenue": 381500 }
}
```
