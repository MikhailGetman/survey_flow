
import { pool } from '../app';

interface SPSSVariable {
    name: string;
    type: number;
    label: string;
    valueLabels?: Record<number, string>;
    missing?: number;
    columns?: number;
    align?: number;
    measure?: number;
    width?: number;
    decimals?: number;
}

export async function convertToSPSS(surveyId: number): Promise<Buffer> {
    const conn = await pool.getConnection();
    
    
    const [survey] = await conn.query(
        'SELECT * FROM surveys WHERE id = ?',
        [surveyId]
    );
    
    
    const questions = await conn.query(
        'SELECT * FROM questions WHERE survey_id = ? ORDER BY order_index',
        [surveyId]
    );
    
    
    const responses = await conn.query(
        `SELECT r.id as response_id, r.respondent_id, r.started_at, r.completed_at,
                rd.question_id, rd.option_id, rd.text_answer,
                qo.text as option_text, qo.order_index as option_order
         FROM responses r
         LEFT JOIN response_details rd ON rd.response_id = r.id
         LEFT JOIN question_options qo ON qo.id = rd.option_id
         WHERE r.survey_id = ?
         ORDER BY r.id, rd.question_id`,
        [surveyId]
    );
    
    conn.release();
    
    
    const variables: SPSSVariable[] = [
        {
            name: 'ID',
            type: 0, 
            label: 'ID респондента',
            width: 8,
            decimals: 0,
            columns: 8,
            align: 1, 
            measure: 3 
        },
        {
            name: 'DATE',
            type: 20, 
            label: 'Дата заполнения',
            width: 20,
            columns: 20,
            align: 1,
            measure: 3
        }
    ];
    
    
    const questionVariables: SPSSVariable[] = [];
    
    for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const varName = `Q${(i + 1).toString().padStart(2, '0')}`;
        
        if (q.type === 'text') {
            
            questionVariables.push({
                name: varName,
                type: 20, 
                label: q.title.length > 120 ? q.title.substring(0, 117) + '...' : q.title,
                width: 255,
                columns: 50,
                align: 1,
                measure: 1 
            });
        } else {
            
            const options = await getQuestionOptions(q.id);
            
            const valueLabels: Record<number, string> = {};
            options.forEach((opt: any, idx: number) => {
                valueLabels[idx + 1] = opt.text.length > 60 ? 
                    opt.text.substring(0, 57) + '...' : opt.text;
            });
            
            questionVariables.push({
                name: varName,
                type: 0, 
                label: q.title.length > 120 ? q.title.substring(0, 117) + '...' : q.title,
                valueLabels,
                width: 8,
                decimals: 0,
                columns: 8,
                align: 1,
                measure: q.type === 'likert_scale' ? 3 : 2 
            });
        }
    }
    
    variables.push(...questionVariables);
    
    
    const responseMap = new Map<number, any>();
    
    responses.forEach((row: any) => {
        if (!responseMap.has(row.response_id)) {
            responseMap.set(row.response_id, {
                id: row.response_id,
                respondentId: row.respondent_id || 'anonymous',
                completedAt: row.completed_at,
                answers: new Array(questions.length).fill(null)
            });
        }
        
        const response = responseMap.get(row.response_id);
        const questionIndex = questions.findIndex((q: any) => q.id === row.question_id);
        
        if (questionIndex !== -1) {
            if (questions[questionIndex].type === 'text') {
                response.answers[questionIndex] = row.text_answer || '';
            } else {
                
                const options = questions[questionIndex].options;
                if (options) {
                    const optionIndex = options.findIndex((opt: any) => opt.id === row.option_id);
                    response.answers[questionIndex] = optionIndex !== -1 ? optionIndex + 1 : null;
                }
            }
        }
    });
    
    
    const dataMatrix: any[][] = [];
    
    responseMap.forEach((response) => {
        const row: any[] = [
            response.id,
            response.completedAt ? new Date(response.completedAt).toISOString().split('T')[0] : ''
        ];
        
        
        response.answers.forEach((answer: any) => {
            row.push(answer);
        });
        
        dataMatrix.push(row);
    });
    
    
    return createSAVFile(variables, dataMatrix);
}

async function getQuestionOptions(questionId: number): Promise<any[]> {
    const conn = await pool.getConnection();
    const options = await conn.query(
        'SELECT id, text FROM question_options WHERE question_id = ? ORDER BY order_index',
        [questionId]
    );
    conn.release();
    return options;
}

function createSAVFile(variables: SPSSVariable[], data: any[][]): Buffer {
    
    
    const buffers: Buffer[] = [];
    
    
    const header = Buffer.alloc(176);
    header.write('$FL2', 0); 
    header.write('@(#) SPSS DATA FILE', 4);
    header.write('Created by Survey Platform', 36);
    
    
    const numVars = variables.length;
    header.writeInt32LE(numVars, 128);
    
    
    header.writeInt32LE(data.length, 132);
    
    
    header.writeInt32LE(0, 136); 
    
    
    header.writeInt32LE(0, 148); 
    
    buffers.push(header);
    
    
    for (let i = 0; i < variables.length; i++) {
        const variable = variables[i];
        
        const varRecord = Buffer.alloc(8);
        
        
        varRecord.writeInt32LE(variable.type === 0 ? 0 : variable.width || 8, 0);
        
        
        varRecord.writeInt32LE(variable.label ? 1 : 0, 4);
        
        buffers.push(varRecord);
        
        
        if (variable.label) {
            const labelBuf = Buffer.from(variable.label, 'utf8');
            const labelLen = Buffer.alloc(4);
            labelLen.writeInt32LE(labelBuf.length, 0);
            buffers.push(labelLen);
            buffers.push(labelBuf);
            
            
            const padding = (4 - (labelBuf.length % 4)) % 4;
            if (padding > 0) {
                buffers.push(Buffer.alloc(padding));
            }
        }
        
        
        if (variable.valueLabels) {
            const valueLabelEntries = Object.entries(variable.valueLabels);
            
            
            const labelsHeader = Buffer.alloc(8);
            labelsHeader.writeInt32LE(3, 0); 
            labelsHeader.writeInt32LE(valueLabelEntries.length, 4);
            buffers.push(labelsHeader);
            
            
            for (const [value, label] of valueLabelEntries) {
                const numValue = parseInt(value);
                
                const valueBuf = Buffer.alloc(8);
                valueBuf.writeDoubleLE(numValue, 0);
                buffers.push(valueBuf);
                
                const labelBuf = Buffer.from(label, 'utf8');
                const labelLen = Buffer.alloc(1);
                labelLen.writeUInt8(Math.min(labelBuf.length, 255), 0);
                buffers.push(labelLen);
                buffers.push(labelBuf.slice(0, 255));
                
                
                const padding = (8 - ((1 + Math.min(labelBuf.length, 255)) % 8)) % 8;
                if (padding > 0) {
                    buffers.push(Buffer.alloc(padding));
                }
            }
        }
    }
    
    
    for (const row of data) {
        for (let i = 0; i < variables.length; i++) {
            const variable = variables[i];
            const value = row[i];
            
            if (variable.type === 0) {
                
                const numBuf = Buffer.alloc(8);
                if (value === null || value === undefined || value === '') {
                    
                    numBuf.writeDoubleLE(-1.7976931348623157e+308, 0); 
                } else {
                    numBuf.writeDoubleLE(Number(value), 0);
                }
                buffers.push(numBuf);
            } else {
                
                const strValue = value ? String(value) : '';
                const strBuf = Buffer.alloc(variable.width || 8);
                strBuf.write(strValue, 0, variable.width || 8, 'utf8');
                buffers.push(strBuf);
            }
        }
    }
    
    return Buffer.concat(buffers);
}