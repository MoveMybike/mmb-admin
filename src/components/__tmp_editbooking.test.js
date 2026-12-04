import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import EditBooking from './EditBooking';

jest.mock('../services/user.service', () => ({
  __esModule: true,
  default: { updateBooking: jest.fn(), getFromAndToCitiesPrice: jest.fn(() => Promise.resolve(2000)) },
}));
jest.mock('../services/setup-interceptors', () => ({ getFriendlyErrorMessage: (e, m) => m }));

const row = {
  id: 1, trackId: 'T1', status: 'BC', senderName: 'A', bookingDate: '2030-01-01',
  fromLocation: 'Bangalore', toLocation: 'Chennai', pickupType: 201, deliveryType: 209,
  totalCharges: 3422,
  priceDetails: { frieghtCharges: 2900, pickupCharge: 0, deliveryCharge: 0, doordelCharge: 0,
    damageCharge: 0, discountAmount: 0, taxamt: 522, totalCharges: 3422 },
};

const pick = (labelText, optionText) => {
  const label = screen.getByText(labelText, { selector: 'label' });
  const button = label.parentElement.querySelector('[role="button"], [role="combobox"]');
  fireEvent.mouseDown(button);
  fireEvent.click(within(screen.getByRole('listbox')).getByText(optionText));
};

test('pickup to door updates pickup charge and total', () => {
  render(<EditBooking row={row} onUpdated={() => {}} />);
  fireEvent.click(screen.getByText('Edit'));
  pick('Pickup Type', 'Door');
  fireEvent.click(screen.getByText(/Price Details/));
  const pickup = screen.getByLabelText('Pickup Charge');
  console.log('pickupCharge =', pickup.value, 'disabled =', pickup.disabled);
  console.log(document.body.textContent.match(/Total.{0,80}/g));
  expect(pickup.value).toBe('600');
});
