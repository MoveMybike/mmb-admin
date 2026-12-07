import React from "react";
import { FormControl, InputLabel, MenuItem, Select } from "@mui/material";

// Sort order for the server-paged lists (bookings, enquiries). The server sorts before paging,
// so the order holds across pages. The default matches the server's own: newest created first.
export const DEFAULT_SORT = "createDate,desc";

export const SORT_OPTIONS = [
  { value: "createDate,desc", label: "Created date: newest first" },
  { value: "createDate,asc", label: "Created date: oldest first" },
  { value: "bookingDate,desc", label: "Booking date: latest first" },
  { value: "bookingDate,asc", label: "Booking date: earliest first" },
];

// Request params for a sort value: { sortBy, sortDir }; none for the default order.
export const sortParams = (value) => {
  if (!value || value === DEFAULT_SORT) return {};
  const [sortBy, sortDir] = value.split(",");
  return { sortBy, sortDir };
};

export default function SortSelect({ value, onChange, id = "list-sort" }) {
  return (
    <FormControl size="small" variant="standard" sx={{ minWidth: 230 }}>
      <InputLabel id={`${id}-label`}>Sort by</InputLabel>
      <Select labelId={`${id}-label`} value={value || DEFAULT_SORT}
        onChange={(e) => onChange(e.target.value)}>
        {SORT_OPTIONS.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
      </Select>
    </FormControl>
  );
}
