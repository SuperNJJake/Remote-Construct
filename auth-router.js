const bcrypt = require('bcryptjs');
const { db } = require('./services/dbUsersService');
const config = require('./config.json');

// ============================================
// AUTHENTICATION MIDDLEWARE
// ============================================

function checkAuth(req, res, next) {
    if (!req.session.user) {
        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ error: 'Not authenticated' });
        }
        return res.redirect('/login.html');
    }
    next();
}

function checkPermission(req, res, next) {
    if (!req.session.user) {
        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ error: 'Not authenticated' });
        }
        return res.redirect('/login.html');
    }

    const userRole = req.session.user.role;
    const requestedPath = req.path;
    const allowedPaths = config.roles[userRole]?.permissions || [];

    if (!allowedPaths.includes(requestedPath)) {
        if (req.path.startsWith('/api/')) {
            return res.status(403).json({ error: 'Access denied', role: userRole, required: requestedPath });
        }
        
        return res.status(403).send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Access Denied</title>
                <style>
                    body { font-family: Arial, sans-serif; margin: 50px; background: #f4f4f4; }
                    .error-container { max-width: 600px; margin: 0 auto; background: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
                    h1 { color: #e74c3c; }
                    a { color: #3498db; text-decoration: none; }
                    a:hover { text-decoration: underline; }
                </style>
            </head>
            <body>
                <div class="error-container">
                    <h1>🚫 Access Denied</h1>
                    <p>You do not have permission to access this page.</p>
                    <p><strong>Your role:</strong> ${userRole}</p>
                    <p><strong>Required permission:</strong> ${requestedPath}</p>
                    <p><a href="/dashboard">← Back to Dashboard</a></p>
                </div>
            </body>
            </html>
        `);
    }

    next();
}

// ============================================
// ROUTE HANDLERS
// ============================================

function handleRegister(req, res) {
    const { username, password, confirmPassword } = req.body;

    if (!username || !password || !confirmPassword) {
        return res.status(400).json({ success: false, error: 'All fields are required' });
    }

    if (password !== confirmPassword) {
        return res.status(400).json({ success: false, error: 'Passwords do not match' });
    }

    if (password.length < 6) {
        return res.status(400).json({ success: false, error: 'Password must be at least 6 characters' });
    }

    if (username.length < 3) {
        return res.status(400).json({ success: false, error: 'Username must be at least 3 characters' });
    }

    bcrypt.hash(password, 10, (err, hash) => {
        if (err) {
            console.error('Hashing error:', err);
            return res.status(500).json({ success: false, error: 'Registration failed' });
        }

        db.run('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
            [username, hash, 'user'],
            function(err) {
                if (err) {
                    if (err.code === 'SQLITE_CONSTRAINT') {
                        return res.status(409).json({ success: false, error: 'Username already exists' });
                    }
                    console.error('Database error:', err);
                    return res.status(500).json({ success: false, error: 'Registration failed' });
                }

                res.json({ success: true, message: 'Account created successfully! Please log in.' });
            }
        );
    });
}

function handleLogin(req, res) {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ success: false, error: 'Username and password are required' });
    }

    db.get('SELECT user_id, username, password_hash, role FROM users WHERE username = ?', [username], (err, user) => {
        if (err) {
            console.error('Database error:', err);
            return res.status(500).json({ success: false, error: 'Database error' });
        }

        if (!user || !bcrypt.compareSync(password, user.password_hash)) {
            return res.status(401).json({ success: false, error: 'Invalid username or password' });
        }

        req.session.user = {
            id: user.user_id,
            username: user.username,
            role: user.role
        };

        req.session.save((err) => {
            if (err) {
                console.error('Session save error:', err);
                return res.status(500).json({ success: false, error: 'Session error' });
            }
            
            res.json({ 
                success: true, 
                message: 'Login successful',
                user: {
                    id: user.user_id,
                    username: user.username,
                    role: user.role
                }
            });
        });
    });
}

function handleLogout(req, res) {
    req.session.destroy((err) => {
        if (err) {
            console.error('Error destroying session:', err);
            return res.status(500).json({ error: 'Logout failed' });
        }
        
        res.redirect('/login.html');
    });
}

function handleUserInfo(req, res) {
    if (!req.session.user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    res.json(req.session.user);
}

function handleUserPermissions(req, res) {
    if (!req.session.user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    
    const userRole = req.session.user.role;
    const permissions = config.roles[userRole]?.permissions || [];
    res.json({ permissions });
}

function handleHealthCheck(req, res) {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
}

// ============================================
// HANDLER MAP
// ============================================

const handlerMap = {
    handleRegister,
    handleLogin,
    handleLogout,
    handleUserInfo,
    handleUserPermissions,
    handleHealthCheck
};

// ============================================
// ROUTE SETUP FROM CONFIG
// ============================================

function setupRoutes(app) {
    for (const [routePath, routeConfig] of Object.entries(config.routes)) {
        const method = (routeConfig.method || 'GET').toLowerCase();
        
        if (routeConfig.public) {
            if (routeConfig.redirect) {
                app[method](routePath, (req, res) => res.redirect(routeConfig.redirect));
            } else if (routeConfig.handler) {
                const handler = handlerMap[routeConfig.handler];
                if (handler) {
                    app[method](routePath, handler);
                } else {
                    console.error(`❌ Handler not found: ${routeConfig.handler}`);
                }
            } else if (routeConfig.file) {
                app[method](routePath, (req, res) => res.sendFile(__dirname + '/' + routeConfig.file));
            }
        } else if (routeConfig.requireAuth) {
            const handler = handlerMap[routeConfig.handler];
            if (handler) {
                app[method](routePath, checkAuth, handler);
            } else {
                console.error(`❌ Handler not found: ${routeConfig.handler}`);
            }
        } else if (routeConfig.protected) {
            if (routeConfig.handler) {
                const handler = handlerMap[routeConfig.handler];
                if (handler) {
                    app[method](routePath, checkAuth, checkPermission, handler);
                } else {
                    console.error(`❌ Handler not found: ${routeConfig.handler}`);
                }
            } else if (routeConfig.file) {
                app[method](routePath, checkAuth, checkPermission, (req, res) => {
                    res.sendFile(__dirname + '/' + routeConfig.file);
                });
            }
        }
    }

    console.log('✅ All auth routes configured');
}

module.exports = {
    setupRoutes,
    checkAuth,
    checkPermission,
    handleRegister,
    handleLogin,
    handleLogout,
    handleUserInfo,
    handleUserPermissions,
    handleHealthCheck
};