
import PDFDocument from 'pdfkit';
import { pool } from '../app';

export async function generateSurveyPDF(surveyId: number): Promise<Buffer> {
    const conn = await pool.getConnection();
    
    try {
        
        const [survey] = await conn.query(
            'SELECT * FROM surveys WHERE id = ?',
            [surveyId]
        );
        
        if (!survey) {
            throw new Error('Опрос не найден');
        }
        
        
        const [totalResponses] = await conn.query(
            'SELECT COUNT(*) as count FROM responses WHERE survey_id = ?',
            [surveyId]
        );
        
        
        const questions = await conn.query(
            'SELECT * FROM questions WHERE survey_id = ? ORDER BY order_index',
            [surveyId]
        );
        
        
        const questionsStats = [];
        
        for (const question of questions) {
            if (question.type === 'text') {
                const answers = await conn.query(
                    `SELECT rd.text_answer, COUNT(*) as count 
                     FROM response_details rd 
                     INNER JOIN responses r ON r.id = rd.response_id
                     WHERE rd.question_id = ? AND r.survey_id = ?
                     GROUP BY rd.text_answer 
                     ORDER BY count DESC
                     LIMIT 20`,
                    [question.id, surveyId]
                );
                
                questionsStats.push({
                    question: question,
                    type: 'text',
                    data: answers.map((a: any) => ({
                        text: a.text_answer,
                        count: Number(a.count)
                    }))
                });
            } else {
                const options = await conn.query(
                    'SELECT * FROM question_options WHERE question_id = ? ORDER BY order_index',
                    [question.id]
                );
                
                const stats = [];
                for (const option of options) {
                    const [countResult] = await conn.query(
                        `SELECT COUNT(rd.id) as count 
                         FROM response_details rd 
                         INNER JOIN responses r ON r.id = rd.response_id
                         WHERE rd.question_id = ? AND rd.option_id = ? AND r.survey_id = ?`,
                        [question.id, option.id, surveyId]
                    );
                    
                    stats.push({
                        text: option.text,
                        count: Number(countResult.count)
                    });
                }
                
                questionsStats.push({
                    question: question,
                    type: question.type,
                    data: stats
                });
            }
        }
        
        
        return await createPDFDocument(survey, questionsStats, Number(totalResponses.count));
        
    } finally {
        conn.release();
    }
}

function createPDFDocument(
    survey: any, 
    questionsStats: any[], 
    totalResponses: number
): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const chunks: Buffer[] = [];
            const doc = new PDFDocument({
                size: 'A4',
                margin: 50,
                bufferPages: true,
                info: {
                    Title: `Результаты опроса: ${survey.title}`,
                    Author: 'Survey Platform',
                    Subject: 'Survey Results'
                }
            });
            
            
            doc.on('data', (chunk: Buffer) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);
            
            
            
            
            doc.rect(0, 0, doc.page.width, 150)
               .fill('#667eea');
            
            
            doc.fontSize(28)
               .fillColor('white')
               .font('Helvetica-Bold')
               .text('РЕЗУЛЬТАТЫ ОПРОСА', 50, 40, {
                   align: 'center',
                   width: doc.page.width - 100
               });
            
            
            doc.fontSize(20)
               .fillColor('white')
               .font('Helvetica')
               .text(survey.title, 50, 80, {
                   align: 'center',
                   width: doc.page.width - 100
               });
            
            
            const infoY = 200;
            doc.fontSize(12)
               .fillColor('#333')
               .font('Helvetica');
            
            doc.text(`Описание: ${survey.description || 'Не указано'}`, 70, infoY);
            doc.text(`Дата создания: ${formatDate(survey.created_at)}`, 70, infoY + 25);
            doc.text(`Статус: ${getStatusText(survey.status)}`, 70, infoY + 50);
            doc.text(`Тип опроса: ${survey.is_anonymous ? 'Анонимный' : 'Открытый'}`, 70, infoY + 75);
            
            
            const metricsY = 350;
            doc.fontSize(36)
               .fillColor('#667eea')
               .font('Helvetica-Bold')
               .text(totalResponses.toString(), 70, metricsY);
            
            doc.fontSize(14)
               .fillColor('#666')
               .font('Helvetica')
               .text('Всего ответов', 70, metricsY + 45);
            
            
            doc.fontSize(10)
               .fillColor('#999')
               .text(`Отчет создан: ${formatDate(new Date().toISOString())}`, 50, doc.page.height - 50, {
                   align: 'center',
                   width: doc.page.width - 100
               });
            
            
            
            for (let i = 0; i < questionsStats.length; i++) {
                const qStat = questionsStats[i];
                doc.addPage();
                
                
                doc.fontSize(16)
                   .fillColor('#333')
                   .font('Helvetica-Bold')
                   .text(`Вопрос ${i + 1}: ${qStat.question.title}`, 50, 50, {
                       width: doc.page.width - 100
                   });
                
                doc.moveDown(0.5);
                
                
                doc.fontSize(10)
                   .fillColor('#999')
                   .font('Helvetica')
                   .text(`Тип: ${getQuestionTypeText(qStat.type)}`, 50, doc.y);
                
                doc.moveDown(1.5);
                
                if (qStat.type === 'text') {
                    
                    doc.fontSize(12)
                       .fillColor('#333')
                       .font('Helvetica-Bold')
                       .text('Ответы респондентов:');
                    
                    doc.moveDown(0.5);
                    
                    const startY = doc.y;
                    let yPos = startY;
                    
                    qStat.data.forEach((item: any, idx: number) => {
                        
                        if (yPos > doc.page.height - 80) {
                            doc.addPage();
                            yPos = 50;
                        }
                        
                        doc.fontSize(11)
                           .fillColor('#555')
                           .font('Helvetica')
                           .text(`${idx + 1}. ${item.text}`, 70, yPos, {
                               width: doc.page.width - 140
                           });
                        
                        if (item.count > 1) {
                            doc.fontSize(9)
                               .fillColor('#999')
                               .text(`(упомянуто ${item.count} раз)`, 70, yPos + 15);
                            yPos += 30;
                        } else {
                            yPos += 20;
                        }
                    });
                } else {
                    
                    
                    
                    const tableTop = doc.y;
                    const col1X = 70;
                    const col2X = 350;
                    const col3X = 430;
                    
                    doc.fontSize(11)
                       .fillColor('white')
                       .font('Helvetica-Bold');
                    
                    
                    doc.rect(col1X, tableTop, 350, 25)
                       .fill('#667eea');
                    
                    doc.fillColor('white')
                       .text('Вариант ответа', col1X + 10, tableTop + 6)
                       .text('Кол-во', col2X, tableTop + 6)
                       .text('%', col3X, tableTop + 6);
                    
                    
                    const total = qStat.data.reduce((sum: number, d: any) => sum + d.count, 0);
                    let rowY = tableTop + 30;
                    
                    qStat.data.forEach((item: any, idx: number) => {
                        
                        if (idx % 2 === 0) {
                            doc.rect(col1X, rowY, 350, 22)
                               .fill('#f8f9fa');
                        }
                        
                        const pct = total > 0 ? ((item.count / total) * 100).toFixed(1) : '0';
                        
                        doc.fontSize(10)
                           .fillColor('#333')
                           .font('Helvetica')
                           .text(item.text, col1X + 10, rowY + 4, {
                               width: 260
                           })
                           .text(item.count.toString(), col2X, rowY + 4)
                           .text(`${pct}%`, col3X, rowY + 4);
                        
                        
                        const barWidth = Math.min((parseFloat(pct) / 100) * 200, 200);
                        doc.rect(col3X + 40, rowY + 6, barWidth, 10)
                           .fill('#667eea');
                        
                        rowY += 25;
                    });
                    
                    
                    doc.fontSize(11)
                       .fillColor('#333')
                       .font('Helvetica-Bold')
                       .text('Всего ответов:', col1X, rowY + 10)
                       .text(total.toString(), col2X, rowY + 10);
                }
            }
            
            
            
            const pages = doc.bufferedPageRange();
            for (let i = 0; i < pages.count; i++) {
                doc.switchToPage(i);
                
                doc.fontSize(8)
                   .fillColor('#ccc')
                   .text(
                       `Страница ${i + 1} из ${pages.count}`,
                       50,
                       doc.page.height - 30,
                       { align: 'center', width: doc.page.width - 100 }
                   );
            }
            
            
            doc.addPage();
            doc.fontSize(16)
               .fillColor('#333')
               .font('Helvetica-Bold')
               .text('Спасибо за использование Survey Platform!', 50, 200, {
                   align: 'center',
                   width: doc.page.width - 100
               });
            
            doc.fontSize(12)
               .fillColor('#666')
               .font('Helvetica')
               .text('Отчет создан автоматически', 50, 250, {
                   align: 'center',
                   width: doc.page.width - 100
               });
            
            
            doc.end();
            
        } catch (error) {
            reject(error);
        }
    });
}

function formatDate(dateString: string): string {
    if (!dateString) return 'Не указана';
    const date = new Date(dateString);
    return date.toLocaleDateString('ru-RU', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function getStatusText(status: string): string {
    const statusMap: Record<string, string> = {
        'draft': 'Черновик',
        'active': 'Активен',
        'closed': 'Закрыт'
    };
    return statusMap[status] || status;
}

function getQuestionTypeText(type: string): string {
    const typeMap: Record<string, string> = {
        'single_choice': 'Одиночный выбор',
        'multiple_choice': 'Множественный выбор',
        'text': 'Текстовый ответ',
        'likert_scale': 'Шкала Лайкерта',
        'ab_test': 'A/B тест'
    };
    return typeMap[type] || type;
}