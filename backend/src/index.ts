import express from 'express';
import http from 'http';
import cors from 'cors';
import { WebSocketController } from './controllers/WebSocketController';

const app = express();
const port = process.env.PORT || 8080;

app.use(cors());
app.use(express.json());

const server = http.createServer(app);

// Initialize WebSocket multiplexer
const wsController = new WebSocketController(server);

// Start server
server.listen(port, async () => {
  console.log(`Sandbox backend listening on port ${port}`);
  
  // Reconcile any orphaned containers from previous crashes/runs
  await wsController.startupCleanup();
});
