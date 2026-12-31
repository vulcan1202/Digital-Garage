import { fuelPriceService } from '../fuelPriceService';
import { requestApi } from '../apiClient';

jest.mock('../apiClient', () => ({
  requestApi: jest.fn(),
}));

describe('fuelPriceService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('getFuelPrices 呼叫 GET /fuel-prices?date=YYYY-MM-DD', async () => {
    const mockResponse = {
      date: '2026-12-31',
      source: 'cpc',
      stale: false,
      fetched_at: '2026-12-31T04:10:00.000Z',
      prices: [
        { fuel_type: 'gasoline_95', price_per_unit: 32.7, effective_date: '2026-12-28' },
      ],
    };
    (requestApi as jest.Mock).mockResolvedValue(mockResponse);

    const result = await fuelPriceService.getFuelPrices('2026-12-31');

    expect(requestApi).toHaveBeenCalledWith('/fuel-prices?date=2026-12-31');
    expect(result).toEqual(mockResponse);
  });

  it('getFuelPrices 將 requestApi 錯誤往上拋出', async () => {
    (requestApi as jest.Mock).mockRejectedValue(new Error('boom'));

    await expect(fuelPriceService.getFuelPrices('2026-12-31')).rejects.toThrow('boom');
  });
});
