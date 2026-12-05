import React from "react";
import userService from "../services/user.service";
import CityDataTable from "./CityDataTable";

// From City page: the shared city page with the From city list and fields.
const FROM_CITY_CONFIG = {
  label: 'From',
  title: 'From Cities',
  nameKey: 'fromLocation',
  codeKey: 'fromCityShortCode',
  prefKey: 'fromCityHiddenColumns',
  load: () => userService.getFromCities(),
  add: (payload) => userService.addFromCities(payload),
  update: (payload) => userService.updateFromCities(payload),
};

function FromCityDataTable() {
  return <CityDataTable config={FROM_CITY_CONFIG} />;
}

export default FromCityDataTable;
