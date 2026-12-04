

import { Server, Socket } from 'socket.io';
import { pool } from '../app';


const statsCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL = 3000; 

async function getSurveyStats(conn: any, surveyId: number): Promise<any> {
    
    const [totalResponses] = await conn.query(
        'SELECT COUNT(*) as count FROM responses WHERE survey_id = ?',
        [surveyId]
    );
    
    const [completedResponses] = await conn.query(
        'SELECT COUNT(*) as count FROM responses WHERE survey_id = ? AND completed_at IS NOT NULL',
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
                 LIMIT 50`,
                [question.id, surveyId]
            );
            
            questionsStats.push({
                questionId: Number(question.id),
                questionTitle: question.title,
                type: question.type,
                data: answers.map((a: any) => ({
                    text_answer: a.text_answer,
                    count: Number(a.count)
                }))
            });
        } else {
            const options = await conn.query(
                'SELECT * FROM question_options WHERE question_id = ? ORDER BY order_index',
                [question.id]
            );
            
            const data = [];
            for (const option of options) {
                let count = 0;
                
                if (question.type === 'multiple_choice') {
                    
                    const [countResult] = await conn.query(
                        `SELECT COUNT(rd.id) as count 
                         FROM response_details rd 
                         INNER JOIN responses r ON r.id = rd.response_id
                         WHERE rd.question_id = ? 
                         AND r.survey_id = ?
                         AND (rd.option_id = ? OR rd.text_answer LIKE ?)`,
                        [question.id, surveyId, option.id, `%${option.text}%`]
                    );
                    count = Number(countResult.count);
                } else {
                    const [countResult] = await conn.query(
                        `SELECT COUNT(rd.id) as count 
                         FROM response_details rd 
                         INNER JOIN responses r ON r.id = rd.response_id
                         WHERE rd.question_id = ? AND rd.option_id = ? AND r.survey_id = ?`,
                        [question.id, option.id, surveyId]
                    );
                    count = Number(countResult.count);
                }
                
                data.push({
                    id: Number(option.id),
                    text: option.text,
                    count: count
                });
            }
            
            questionsStats.push({
                questionId: Number(question.id),
                questionTitle: question.title,
                type: question.type,
                data: data
            });
        }
    }
    
    
    const dailyStats = await conn.query(
        `SELECT DATE(completed_at) as date, COUNT(*) as count
         FROM responses 
         WHERE survey_id = ? AND completed_at IS NOT NULL
         GROUP BY DATE(completed_at)
         ORDER BY date`,
        [surveyId]
    );
    
    const [timeStats] = await conn.query(
        `SELECT AVG(TIMESTAMPDIFF(SECOND, started_at, completed_at)) as avg_seconds
         FROM responses 
         WHERE survey_id = ? AND completed_at IS NOT NULL`,
        [surveyId]
    );
    
    const avgSeconds = timeStats?.avg_seconds || 0;
    const minutes = Math.floor(avgSeconds / 60);
    const seconds = Math.floor(avgSeconds % 60);
    
    return {
        totalResponses: Number(totalResponses.count),
        completedResponses: Number(completedResponses.count),
        completionRate: totalResponses.count > 0 ? 
            Math.round((Number(completedResponses.count) / Number(totalResponses.count)) * 100) : 0,
        avgTime: `${minutes} мин ${seconds} сек`,
        questions: questionsStats,
        dailyStats: dailyStats.map((d: any) => ({
            date: d.date,
            count: Number(d.count)
        }))
    };
}

export function setupSocketHandlers(io: Server) {
    io.on('connection', (socket: Socket) => {
        console.log('Client connected:', socket.id);
        
        
        socket.on('join-survey', async (surveyId: string) => {
            const roomName = `survey-${surveyId}`;
            
            
            socket.rooms.forEach(room => {
                if (room.startsWith('survey-') && room !== roomName) {
                    socket.leave(room);
                }
            });
            
            socket.join(roomName);
            console.log(`Socket ${socket.id} joined room ${roomName}`);
            
            
            try {
                const conn = await pool.getConnection();
                const results = await getSurveyStats(conn, parseInt(surveyId));
                conn.release();
                
                socket.emit('survey-results', results);
                console.log(`Sent initial results to ${socket.id} for survey ${surveyId}`);
            } catch (error) {
                console.error('Error sending initial results:', error);
            }
        });
        
        
        socket.on('leave-survey', (surveyId: string) => {
            socket.leave(`survey-${surveyId}`);
            console.log(`Socket ${socket.id} left room survey-${surveyId}`);
        });
        
        socket.on('disconnect', () => {
            console.log('Client disconnected:', socket.id);
        });
    });
}


export async function broadcastSurveyUpdate(surveyId: number) {
    try {
        const io = (global as any).io;
        if (!io) {
            console.warn('Socket.IO not initialized');
            return;
        }
        
        
        const cacheKey = `stats-${surveyId}`;
        const cached = statsCache.get(cacheKey);
        const now = Date.now();
        
        if (cached && (now - cached.timestamp) < CACHE_TTL) {
            io.to(`survey-${surveyId}`).emit('survey-results', cached.data);
            return;
        }
        
        const conn = await pool.getConnection();
        const results = await getSurveyStats(conn, surveyId);
        conn.release();
        
        
        statsCache.set(cacheKey, { data: results, timestamp: now });
        
        io.to(`survey-${surveyId}`).emit('survey-results', results);
        console.log(`Broadcasted update to survey-${surveyId}, recipients: ${io.sockets.adapter.rooms.get(`survey-${surveyId}`)?.size || 0}`);
        
    } catch (error) {
        console.error('Error broadcasting survey update:', error);
    }
}