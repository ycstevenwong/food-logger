import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import About from '../../src/app/about';

const TERMS = 'https://file.go.gov.sg/termsofuse-hpbsgfoodid.pdf';

it('attributes SG FoodID and states the HPB and Anthropic disclosures', async () => {
  await render(<About />);
  expect(screen.getByText(/Nutrition data for local dishes from SG FoodID, Health Promotion Board/)).toBeTruthy();
  expect(screen.getByText(/does not endorse this app/i)).toBeTruthy();
  expect(screen.getByText(/meal photos are sent to Anthropic for analysis/i)).toBeTruthy();
});

it('opens the SG FoodID terms link', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  await render(<About />);
  await fireEvent.press(screen.getByRole('link', { name: /terms of use/i }));
  expect(open).toHaveBeenCalledWith(TERMS);
});
