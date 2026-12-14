import { Server as SocketIOServer } from 'socket.io';
import { Server as HTTPServer } from 'http';
import { setupSocketHandlers } from '../sockets/surveySocket';

export function configureSocketIO(httpServer: HTTPServer): SocketIOServer {
    const io = new SocketIOServer(httpServer, {
        cors: {
            origin: process.env.FRONTEND_URL || 'http://localhost:5173',
            methods: ['GET', 'POST'],
            credentials: true
        },
        pingTimeout: 60000,
        pingInterval: 25000,
        transports: ['websocket', 'polling'],
        allowEIO3: true
    });

    io.engine.on('connection_error', (err) => {
        console.error('Socket.IO connection error:', err);
    });

    if (process.env.REDIS_URL) {
        const { createAdapter } = require('@socket.io/redis-adapter');
        const { createClient } = require('redis');
        
        const pubClient = createClient({ url: process.env.REDIS_URL });
        const subClient = pubClient.duplicate();
        
        io.adapter(createAdapter(pubClient, subClient));
    }

    io.use(async (socket, next) => {
        const token = socket.handshake.auth.token;
        
        if (token) {
            try {
                const jwt = require('jsonwebtoken');
                const decoded = jwt.verify(token, process.env.JWT_SECRET!);
                (socket as any).userId = decoded.userId;
                (socket as any).userEmail = decoded.email;
            } catch (err) {
                console.error('Socket authentication error:', err);
            }
        }
        
        next();
    });


    setupSocketHandlers(io);

    return io;
}