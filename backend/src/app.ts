
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import mariadb from 'mariadb';
import authRoutes from './routes/auth';
import surveyRoutes from './routes/survey';
import { setupSocketHandlers } from './sockets/surveySocket';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
    cors: {
        origin: 'http://localhost:8080',
        methods: ['GET', 'POST']
    }
});

(global as any).io = io;


export const pool = mariadb.createPool({
    host: "localhost",
    port: 3307,
    user: "root",
    password: "12345678",
    database: "survey_platform",
    bigIntAsNumber: true
});


app.use(cors());
app.use(express.json());


app.use('/api/auth', authRoutes);
app.use('/api/surveys', surveyRoutes);


setupSocketHandlers(io);

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});