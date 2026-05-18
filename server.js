const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { PollyClient, StartSpeechSynthesisStreamCommand } = require('@aws-sdk/client-polly');
const { EventEmitter } = require('events');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;
const REGION = process.env.AWS_REGION || 'us-west-2';

const pollyClient = new PollyClient({ region: REGION });

app.use(express.static('public'));

wss.on('connection', (ws) => {
    console.log('Client connected');

    const textEmitter = new EventEmitter();
    let isStreamClosed = false;

    // Create an async generator to stream text to Polly
    async function* createTextStream() {
        while (!isStreamClosed) {
            const text = await new Promise((resolve) => {
                textEmitter.once('text', resolve);
                textEmitter.once('close', () => resolve(null));
            });

            if (text === null) break;

            yield {
                TextEvent: {
                    Text: text,
                    // FlushStreamConfiguration: { Force: true } // Optional: force synthesis
                }
            };
        }
        // Signal the end of the stream
        yield { CloseStreamEvent: {} };
    }

    async function startPollyStream(voiceId, engine) {
        const command = new StartSpeechSynthesisStreamCommand({
            VoiceId: voiceId || 'Joanna', 
            Engine: engine || 'generative', 
            OutputFormat: 'pcm',
            SampleRate: '16000',
            InputStream: createTextStream()
        });

        try {
            const response = await pollyClient.send(command);
            console.log('Polly stream started');

            for await (const event of response.AudioStream) {
                if (event.AudioEvent) {
                    const audioChunk = event.AudioEvent.AudioChunk;
                    if (audioChunk) {
                        // Send raw PCM bytes to client
                        ws.send(Buffer.from(audioChunk));
                    }
                } else if (event.StreamClosedEvent) {
                    console.log('Polly stream closed');
                    ws.send(JSON.stringify({ type: 'status', message: 'Stream Closed' }));
                }
            }
        } catch (err) {
            console.error('Error in Polly stream:', err);
            ws.send(JSON.stringify({ type: 'error', message: err.message }));
        }
    }

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'start') {
                startPollyStream(data.voiceId, data.engine);
            } else if (data.type === 'text') {
                textEmitter.emit('text', data.text);
            } else if (data.type === 'close') {
                isStreamClosed = true;
                textEmitter.emit('close');
            }
        } catch (e) {
            console.log('Received binary/invalid message');
        }
    });

    ws.on('close', () => {
        console.log('Client disconnected');
        isStreamClosed = true;
        textEmitter.emit('close');
    });
});

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
