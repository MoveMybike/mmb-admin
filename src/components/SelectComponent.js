import React, { useContext } from "react";
import { UserContext, UserDispatchContext } from "../Context/MyContext";
import { FormControl, FormHelperText, InputLabel, MenuItem, Select } from "@mui/material";

// City dropdown bound to the shared booking context.
// fieldtype: the id key (fromCityId / toCityId); value1: the name key (fromLocation / toLocation);
// sh: the short-code key.
const CustomSelect = ({ options, fieldtype, value1, sh, error, onPicked }) => {
  const userDetails = useContext(UserContext);
  const setUserDetails = useContext(UserDispatchContext);
  const cities = options || [];
  const isFrom = value1 === 'fromLocation';
  const labelId = `${fieldtype}-label`;

  // Match on the city id first: for "Other", the location holds the typed city name.
  // Show the stored city only when it is one of the options (MUI warns on unknown values).
  const id = userDetails[fieldtype];
  const byId = id !== undefined && id !== null ? cities.find((c) => c.id === id) : null;
  const byName = cities.find((c) => c.location === userDetails[value1]);
  const value = (byId || byName)?.location ?? '';

  const update = (e) => {
    const city = cities.find((c) => c.location === e.target.value);
    if (!city) return;
    setUserDetails((prev) => ({
      ...prev,
      [fieldtype]: city.id,
      [value1]: city.location,
      [sh]: city.shortcode,
    }));
    if (onPicked) onPicked();
  };

  return (
    <FormControl fullWidth variant="standard" margin="normal" error={!!error}>
      <InputLabel id={labelId}>{isFrom ? "From" : "To"} City</InputLabel>
      <Select labelId={labelId} value={value} onChange={update}>
        {cities.length > 0 ? (
          cities.map((city) => (
            <MenuItem key={city.id} value={city.location}>
              {city.location}
            </MenuItem>
          ))
        ) : (
          <MenuItem disabled value="">No Cities Available</MenuItem>
        )}
      </Select>
      {error ? <FormHelperText>{error}</FormHelperText> : null}
    </FormControl>
  );
};
export default CustomSelect;
