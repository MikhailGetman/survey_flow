const queryMock = jest.fn();
const releaseMock = jest.fn();
const getConnectionMock = jest.fn();

jest.mock('../../app', () => ({
  pool: { getConnection: (...args: any[]) => getConnectionMock(...args) },
}));

import { convertToSPSS } from '../spssExportService';

describe('convertToSPSS', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getConnectionMock.mockImplementation(() =>
      Promise.resolve({ query: queryMock, release: releaseMock })
    );
  });

  it('запрашивает опрос, вопросы и ответы и освобождает соединение', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1, title: 'S' }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);

    const buf = await convertToSPSS(1);

    expect(queryMock).toHaveBeenNthCalledWith(1, 'SELECT * FROM surveys WHERE id = ?', [1]);
    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      'SELECT * FROM questions WHERE survey_id = ? ORDER BY order_index',
      [1]
    );
    expect(queryMock.mock.calls[2][0]).toContain('FROM responses r');
    expect(queryMock.mock.calls[2][1]).toEqual([1]);
    expect(releaseMock).toHaveBeenCalledTimes(1);
    expect(Buffer.isBuffer(buf)).toBe(true);
  });

  it('создаёт заголовок $FL2 и корректное число переменных и строк', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);

    const buf = await convertToSPSS(1);

    expect(buf.slice(0, 4).toString()).toBe('$FL2');
    expect(buf.toString('utf8', 4, 8)).toBe('@(#)');
    expect(buf.readInt32LE(128)).toBe(2);
    expect(buf.readInt32LE(132)).toBe(0);
  });

  it('текстовый вопрос даёт строковую переменную с обрезкой метки до 120', async () => {
    const longTitle = 'X'.repeat(130);
    queryMock
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([[{ id: 10, type: 'text', title: longTitle }]])
      .mockResolvedValueOnce([[]]);

    const buf = await convertToSPSS(1);

    expect(buf.readInt32LE(128)).toBe(3);
    expect(buf.toString('utf8')).toContain('XXX...');
  });

  it('выборный вопрос получает числовой тип и метки значений', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([[{ id: 11, type: 'single_choice', title: 'Q' }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ id: 100, text: 'Yes' }, { id: 101, text: 'No' }]]);

    const buf = await convertToSPSS(1);

    const asText = buf.toString('utf8');
    expect(asText).toContain('Yes');
    expect(asText).toContain('No');
    expect(releaseMock).toHaveBeenCalled();
  });

  it('длинные метки значений обрезаются до 60 символов', async () => {
    const longOpt = 'Y'.repeat(80);
    queryMock
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([[{ id: 11, type: 'single_choice', title: 'Q' }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ id: 100, text: longOpt }]]);

    const buf = await convertToSPSS(1);
    const asText = buf.toString('utf8');

    expect(asText).toContain('YYY...');
    expect(asText).not.toContain('Y'.repeat(80));
  });

  it('ответы респондентов попадают в матрицу: текстовые — строкой, выборные — номером опции', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([
        [
          { id: 10, type: 'text', title: 'Free' },
          { id: 11, type: 'single_choice', title: 'Pick' },
        ],
      ])
      .mockResolvedValueOnce([
        [
          { response_id: 1, question_id: 10, text_answer: 'hello', option_id: null, completed_at: '2024-01-01T00:00:00Z' },
          { response_id: 1, question_id: 11, text_answer: null, option_id: 101, completed_at: '2024-01-01T00:00:00Z' },
        ],
      ]);

    const buf = await convertToSPSS(1);

    const asText = buf.toString('utf8');
    expect(asText).toContain('hello');
    expect(buf.readInt32LE(132)).toBe(1);
  });

  it('анонимный респондент не ломает конвертацию (respondent_id = null)', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([[{ id: 10, type: 'text', title: 'Q' }]])
      .mockResolvedValueOnce([
        [
          { response_id: 1, respondent_id: null, question_id: 10, text_answer: 'anon', option_id: null, completed_at: null },
        ],
      ]);

    const buf = await convertToSPSS(1);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.toString('utf8')).toContain('anon');
  });

  it('пропуск числового ответа кодируется системным missing (очень маленькое число)', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([[{ id: 11, type: 'single_choice', title: 'Q' }]])
      .mockResolvedValueOnce([
        [
          { response_id: 1, question_id: 11, text_answer: null, option_id: null, completed_at: '2024-01-01' },
        ],
      ])
      .mockResolvedValueOnce([[{ id: 100, text: 'A' }]]);

    const buf = await convertToSPSS(1);

    const missing = -1.7976931348623157e308;
    let found = false;
    for (let i = 0; i + 8 <= buf.length; i++) {
      if (buf.readDoubleLE(i) === missing) {
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
  });
});