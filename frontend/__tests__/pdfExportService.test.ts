import PDFDocument from 'pdfkit';

const queryMock = jest.fn();
const releaseMock = jest.fn();
const getConnectionMock = jest.fn();

jest.mock('../../app', () => ({
  pool: { getConnection: (...args: any[]) => getConnectionMock(...args) },
}));

jest.mock('pdfkit', () => {
  return jest.fn().mockImplementation(() => {
    const handlers: Record<string, Function[]> = {};
    const doc: any = {
      page: { width: 595, height: 842 },
      y: 0,
      on: (evt: string, cb: Function) => {
        (handlers[evt] = handlers[evt] || []).push(cb);
        return doc;
      },
      emit: (evt: string, ...args: any[]) => {
        (handlers[evt] || []).forEach((cb) => cb(...args));
      },
      rect: jest.fn().mockReturnThis(),
      fill: jest.fn().mockReturnThis(),
      fontSize: jest.fn().mockReturnThis(),
      fillColor: jest.fn().mockReturnThis(),
      font: jest.fn().mockReturnThis(),
      text: jest.fn().mockReturnThis(),
      moveDown: jest.fn().mockReturnThis(),
      addPage: jest.fn().mockReturnThis(),
      switchToPage: jest.fn().mockReturnThis(),
      bufferedPageRange: jest.fn(() => ({ start: 0, count: 2 })),
      end: jest.fn(function (this: any) {
        doc.emit('data', Buffer.from('PDF-PART-1'));
        doc.emit('data', Buffer.from('PDF-PART-2'));
        doc.emit('end');
      }),
    };
    return doc;
  });
});

import { generateSurveyPDF } from '../pdfExportService';

describe('generateSurveyPDF', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getConnectionMock.mockResolvedValue({
      query: queryMock,
      release: releaseMock,
    });
  });

  it('бросает ошибку и освобождает соединение, если опрос не найден', async () => {
    queryMock.mockResolvedValueOnce([[]]);

    await expect(generateSurveyPDF(1)).rejects.toThrow('Опрос не найден');
    expect(releaseMock).toHaveBeenCalled();
    expect(PDFDocument).not.toHaveBeenCalled();
  });

  it('запрашивает опрос, количество ответов и вопросы в правильном порядке', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1, title: 'S', description: 'D', status: 'active', is_anonymous: 1, created_at: '2024-01-01' }]])
      .mockResolvedValueOnce([[{ count: 0 }]])
      .mockResolvedValueOnce([[]]);

    await generateSurveyPDF(1);

    expect(queryMock).toHaveBeenNthCalledWith(
      1,
      'SELECT * FROM surveys WHERE id = ?',
      [1]
    );
    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      'SELECT COUNT(*) as count FROM responses WHERE survey_id = ?',
      [1]
    );
    expect(queryMock).toHaveBeenNthCalledWith(
      3,
      'SELECT * FROM questions WHERE survey_id = ? ORDER BY order_index',
      [1]
    );
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it('для текстового вопроса группирует ответы и ограничивает топ-20', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1, title: 'S', status: 'draft' }]])
      .mockResolvedValueOnce([[{ count: 3 }]])
      .mockResolvedValueOnce([[{ id: 10, type: 'text', title: 'Q' }]])
      .mockResolvedValueOnce([
        [
          { text_answer: 'A', count: '2' },
          { text_answer: 'B', count: '1' },
        ],
      ]);

    await generateSurveyPDF(1);

    const textQuery = queryMock.mock.calls[3];
    expect(textQuery[0]).toContain('GROUP BY rd.text_answer');
    expect(textQuery[0]).toContain('ORDER BY count DESC');
    expect(textQuery[0]).toContain('LIMIT 20');
    expect(textQuery[1]).toEqual([10, 1]);
  });

  it('для выборного вопроса считает количество по каждому варианту', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1, title: 'S' }]])
      .mockResolvedValueOnce([[{ count: 5 }]])
      .mockResolvedValueOnce([[{ id: 11, type: 'single_choice', title: 'Q' }]])
      .mockResolvedValueOnce([[{ id: 100, text: 'Yes' }, { id: 101, text: 'No' }]])
      .mockResolvedValueOnce([[{ count: '4' }]])
      .mockResolvedValueOnce([[{ count: '1' }]]);

    await generateSurveyPDF(1);

    expect(queryMock.mock.calls[3][0]).toContain(
      'FROM question_options WHERE question_id = ?'
    );
    expect(queryMock.mock.calls[3][1]).toEqual([11]);

    const countCall1 = queryMock.mock.calls[4];
    expect(countCall1[0]).toContain('COUNT(rd.id) as count');
    expect(countCall1[1]).toEqual([11, 100, 1]);

    const countCall2 = queryMock.mock.calls[5];
    expect(countCall2[1]).toEqual([11, 101, 1]);
  });

  it('возвращает Buffer и освобождает соединение при успехе', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1, title: 'S', status: 'active', is_anonymous: 0, created_at: '2024-01-01', description: 'D' }]])
      .mockResolvedValueOnce([[{ count: 2 }]])
      .mockResolvedValueOnce([[]]);

    const buf = await generateSurveyPDF(1);

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.toString()).toBe('PDF-PART-1PDF-PART-2');
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it('освобождает соединение, если запрос к БД упал', async () => {
    queryMock.mockRejectedValue(new Error('DB down'));

    await expect(generateSurveyPDF(1)).rejects.toThrow('DB down');
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it('создаёт документ с A4 и метаданными опроса', async () => {
    queryMock
      .mockResolvedValueOnce([[{ id: 1, title: 'MySurvey', status: 'active', is_anonymous: 1, created_at: '2024-01-01', description: 'D' }]])
      .mockResolvedValueOnce([[{ count: 1 }]])
      .mockResolvedValueOnce([[]]);

    await generateSurveyPDF(1);

    expect(PDFDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        size: 'A4',
        margin: 50,
        bufferPages: true,
        info: expect.objectContaining({
          Title: 'Результаты опроса: MySurvey',
          Author: 'Survey Platform',
        }),
      })
    );
  });
});