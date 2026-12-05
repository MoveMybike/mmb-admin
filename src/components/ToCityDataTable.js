import React from "react";
import userService from "../services/user.service";
import CityDataTable from "./CityDataTable";

// To City page: the shared city page with the To city list and fields.
const TO_CITY_CONFIG = {
  label: 'To',
  title: 'To Cities',
  nameKey: 'toLocation',
  codeKey: 'toCityShortCode',
  prefKey: 'toCityHiddenColumns',
  load: () => userService.getToCities(),
  add: (payload) => userService.addToCities(payload),
  update: (payload) => userService.updateToCities(payload),
};

function ToCityDataTable() {
  return <CityDataTable config={TO_CITY_CONFIG} />;
}

export default ToCityDataTable;
