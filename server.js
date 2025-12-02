const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const session = require('express-session');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const config = require('./config.json');
const { setupRoutes, checkAuth } = require('./auth-router');
const { setupOrgRoutes } = require('./org-routes');
const { setupHexRoutes } = require('./hex-routes');
const { setupItemRoutes } = require('./item-routes');
const dbItemsHandler = require('./services/dbItemsService');
const dbUsersHandler = require('./services/dbUsersService');
const signalingHandler = require('./handlers/signalingHandler');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = 3000;

// ================= Middleware =================
// Body parsing
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.json({ limit: '50mb' }));

// Security headers
app.use(
    helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                scriptSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", "data:", "blob:"],
                connectSrc: ["'self'", "ws:", "wss:"]
            }
        }
    })
);

// Rate limiting
app.use(
    '/login',
    rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 5,
        message: 'Too many login attempts, please try again after 15 minutes'
    })
);

app.use(
    '/register',
    rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 3,
        message: 'Too many registration attempts, please try again later'
    })
);

// Session
app.use(
    session({
        secret: config.session.secret,
        resave: false,
        saveUninitialized: false,
        cookie: {
            maxAge: config.session.maxAge,
            httpOnly: true,
            secure: false,
            sameSite: 'strict'
        }
    })
);

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Serve JS files from js directory
app.use('/js', express.static(path.join(__dirname, 'js')));

// Serve CSS files from css directory  
app.use('/css', express.static(path.join(__dirname, 'css')));

// ================= Setup Auth Routes First =================
setupRoutes(app);

// ================= Setup Feature Routes =================
setupOrgRoutes(app);
setupHexRoutes(app);
if (typeof setupItemRoutes === 'function') {
    setupItemRoutes(app);
}

// ================= Protected Dashboard Route =================
app.get('/dashboard', checkAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'protected-pages', 'dashboard.html'));
});

// ================= API Endpoints =================
app.get('/api/user', checkAuth, (req, res) => {
    res.json(req.session.user);
});

// ================= Socket.IO =================
io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    dbItemsHandler(socket, io);
    dbUsersHandler(socket, io);
    signalingHandler(socket, io);

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

// ================= Root & 404 =================
app.get('/', (req, res) => {
    if (req.session.user) {
        res.redirect('/dashboard');
    } else {
        res.redirect('/login.html');
    }
});

// Error handling
app.use((err, req, res, next) => {
    console.error('Server error:', err);
    res.status(500).send('Internal Server Error');
});

// 404
app.use((req, res) => {
    res.status(404).send('Page not found');
});

// ================= Start Server =================
server.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully');
    server.close(() => console.log('Process terminated'));
});