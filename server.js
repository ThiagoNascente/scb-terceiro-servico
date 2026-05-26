const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public')); 

const rooms = {};
const DEG_TO_RAD = Math.PI / 180;

const getPlayerColor = (playerIndex) => {
    const colors = ['#00ff00', '#0000ff', '#ffff00', '#ff00ff'];
    return colors[playerIndex % 4];
};

io.on('connection', (socket) => {
    console.log(`Jogador conectado: ${socket.id}`);

    socket.on('createRoom', (roomName) => {
        if (rooms[roomName]) {
            socket.emit('errorMsg', 'Já existe uma sala com este nome.');
            return;
        }
        rooms[roomName] = {
            players: {}, 
            enemies: [], 
            playerBullets: [], 
            enemyBullets: [],  
            isGameRunning: false,
            playerCount: 0,
            waveManager: { time: 0, bossSpawned: false }
        };
        socket.emit('roomCreated', roomName);
        io.emit('updateRoomList', Object.keys(rooms)); 
    });

    socket.on('joinRoom', (roomName) => {
        const room = rooms[roomName];
        if (!room) {
            socket.emit('errorMsg', 'Sala não encontrada.');
            return;
        }
        if (room.playerCount >= 4) {
            socket.emit('errorMsg', 'A sala está cheia.');
            return;
        }

        socket.join(roomName);
        socket.roomName = roomName; 

        room.players[socket.id] = {
            x: 400, 
            y: 500,
            color: getPlayerColor(room.playerCount),
            isAlive: true
        };
        room.playerCount++;

        io.to(roomName).emit('roomJoined', {
            roomName: roomName,
            playerCount: room.playerCount
        });
    });

    socket.on('startGame', () => {
        const roomName = socket.roomName;
        const room = rooms[roomName]; 
        
        if (roomName && room && !room.isGameRunning) {
            room.isGameRunning = true;
            io.to(roomName).emit('gameStarted');
            
            // Inicia o Game Loop de 60 FPS
            room.intervalId = setInterval(() => updateGameLogic(roomName), 1000 / 60);
        }
    });

    socket.on('move', (direction) => {
        const roomName = socket.roomName;
        if (roomName && rooms[roomName] && rooms[roomName].players[socket.id]) {
            const player = rooms[roomName].players[socket.id];
            const speed = 5;
            
            // Impede que a nave saia da tela
            if (direction === 'left' && player.x > 15) player.x -= speed;
            if (direction === 'right' && player.x < 785) player.x += speed;
        }
    });

    socket.on('shoot', () => {
        const roomName = socket.roomName;
        if (roomName && rooms[roomName] && rooms[roomName].players[socket.id]) {
            const player = rooms[roomName].players[socket.id];
            if (player.isAlive) {
                rooms[roomName].playerBullets.push({
                    x: player.x,
                    y: player.y - 15,
                    vx: 0,
                    vy: 10,
                    radius: 3
                });
            }
        }
    });

    socket.on('disconnect', () => {
        const roomName = socket.roomName;
        if (roomName && rooms[roomName]) {
            delete rooms[roomName].players[socket.id];
            rooms[roomName].playerCount--;
            
            if (rooms[roomName].playerCount === 0) {
                clearInterval(rooms[roomName].intervalId); 
                delete rooms[roomName]; 
                //io.emit('updateRoomList', Object.keys(rooms));
            } else {
                io.to(roomName).emit('roomJoined', {
                    roomName: roomName,
                    playerCount: rooms[roomName].playerCount
                });
            }
        }
        console.log(`Jogador desconectado: ${socket.id}`);
    });
});

// --- LÓGICA DO SERVIDOR ---
function updateGameLogic(roomName) {
    const room = rooms[roomName];
    if (!room || !room.isGameRunning) return;

    room.waveManager.time++;

    // 1. Atualiza projéteis
    for (let i = room.playerBullets.length - 1; i >= 0; i--) {
        let bullet = room.playerBullets[i];
        bullet.y -= bullet.vy; 
        if (bullet.y < 0) room.playerBullets.splice(i, 1);
    }

    for (let i = room.enemyBullets.length - 1; i >= 0; i--) {
        let bullet = room.enemyBullets[i];
        bullet.x += bullet.vx;
        bullet.y += bullet.vy; 
        if (bullet.y > 600 || bullet.x < 0 || bullet.x > 800) {
            room.enemyBullets.splice(i, 1);
        }
    }

    // 2. Invoca inimigos
    spawnEnemies(room);

    // 3. Atualiza inimigos
    for (let i = room.enemies.length - 1; i >= 0; i--) {
        let enemy = room.enemies[i];

        switch(enemy.type) {
            case 'batalha': 
                enemy.y += 2;
                if (Math.random() < 0.01) { 
                    room.enemyBullets.push({ x: enemy.x, y: enemy.y, vx: 0, vy: 5, radius: 3 });
                }
                break;
                
            case 'formacao': 
                enemy.y += 3;
                enemy.x += Math.sin(room.waveManager.time * 0.05) * 4;
                break;
                
            case 'tanque': 
                enemy.y += 1;
                enemy.timer++;
                if (enemy.timer % 120 === 0) { 
                    const speed = 4;
                    room.enemyBullets.push({ x: enemy.x, y: enemy.y, vx: 0, vy: speed, radius: 4 });
                    room.enemyBullets.push({ 
                        x: enemy.x, y: enemy.y, 
                        vx: speed * Math.sin(30 * DEG_TO_RAD), 
                        vy: speed * Math.cos(30 * DEG_TO_RAD), 
                        radius: 4 
                    });
                    room.enemyBullets.push({ 
                        x: enemy.x, y: enemy.y, 
                        vx: speed * Math.sin(-30 * DEG_TO_RAD), 
                        vy: speed * Math.cos(-30 * DEG_TO_RAD), 
                        radius: 4 
                    });
                }
                break;
                
            case 'mae': 
                enemy.x = 400 + Math.sin(room.waveManager.time * 0.02) * 300;
                if (enemy.timer++ % 30 === 0) {
                    room.enemyBullets.push({ x: enemy.x, y: enemy.y + 50, vx: (Math.random() - 0.5) * 4, vy: 5, radius: 6 });
                }
                break;
        }

        if (enemy.y > 650 && enemy.type !== 'mae') {
            room.enemies.splice(i, 1);
        }
    }

    // 4. Checa colisões
    checkCollisions(room, roomName);

    // 5. Transmite o novo estado
    io.to(roomName).emit('gameState', {
        players: room.players,
        enemies: room.enemies,
        playerBullets: room.playerBullets,
        enemyBullets: room.enemyBullets
    });
}

function checkCollisions(room, roomName) {
    for (let i = room.playerBullets.length - 1; i >= 0; i--) {
        let pBullet = room.playerBullets[i];
        for (let j = room.enemies.length - 1; j >= 0; j--) {
            let enemy = room.enemies[j];
            
            let enemyRadius = enemy.type === 'mae' ? 50 : (enemy.type === 'tanque' ? 20 : 15);
            
            let dx = pBullet.x - enemy.x;
            let dy = pBullet.y - enemy.y;
            let distance = Math.sqrt(dx * dx + dy * dy);

            if (distance < pBullet.radius + enemyRadius) {
                room.playerBullets.splice(i, 1); 
                enemy.hp--; 
                
                if (enemy.hp <= 0) {
                    if (enemy.type === 'mae') {
                        io.to(roomName).emit('gameOver', { won: true });
                        clearInterval(room.intervalId); 
                        room.isGameRunning = false;
                    }
                    room.enemies.splice(j, 1); 
                }
                break; 
            }
        }
    }

    for (let i = room.enemyBullets.length - 1; i >= 0; i--) {
        let eBullet = room.enemyBullets[i];
        
        Object.values(room.players).forEach(player => {
            if (!player.isAlive) return; 
            
            const playerRadius = 15; 
            let dx = eBullet.x - player.x;
            let dy = eBullet.y - player.y;
            let distance = Math.sqrt(dx * dx + dy * dy);

            if (distance < eBullet.radius + playerRadius) {
                room.enemyBullets.splice(i, 1); 
                player.isAlive = false; 
            }
        });
    }

    const allPlayersDead = Object.values(room.players).every(p => p.isAlive === false);
    if (allPlayersDead && Object.keys(room.players).length > 0) {
        io.to(roomName).emit('gameOver', { won: false });
        clearInterval(room.intervalId); 
        room.isGameRunning = false;
    }
}

function spawnEnemies(room) {
    if (room.waveManager.time % 120 === 0 && !room.waveManager.bossSpawned) {
        room.enemies.push({ id: Date.now(), type: 'batalha', x: Math.random() * 700 + 50, y: -20, hp: 1, timer: 0 });
    }
    
    if (room.waveManager.time % 480 === 0 && !room.waveManager.bossSpawned) {
        room.enemies.push({ id: Date.now(), type: 'tanque', x: Math.random() * 600 + 100, y: -20, hp: 5, timer: 0 });
    }

    if (room.waveManager.time > 3600 && !room.waveManager.bossSpawned) {
        room.waveManager.bossSpawned = true;
        room.enemies = []; 
        room.enemies.push({ id: 'boss', type: 'mae', x: 400, y: 100, hp: 100, timer: 0 });
    }
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor rodando. Para outros jogarem, acesse o IP da máquina na porta ${PORT}`);
});