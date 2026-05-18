// Model Brand Profiles and Diagnostics Configuration
const MODEL_PROFILES = {
    ringg: {
        name: "Ringg AI",
        latency: "~350ms (Ultra-Low)",
        latencyClass: "ultra-low",
        usecase: "Ultra-low latency conversational pipelines",
        feature: "Flash Engine with single-pass direct audio processing",
        styleClass: "ringg-style",
        glowColor: "#22d3ee"
    },
    autocalls: {
        name: "Autocalls.ai",
        latency: "~450ms (Very Low)",
        latencyClass: "ultra-low",
        usecase: "Outbound sales, automated cold calls & lead intake",
        feature: "Dualplex architecture integrating premium high-fidelity ElevenLabs voices",
        styleClass: "autocalls-style",
        glowColor: "#f472b6"
    },
    anvevoice: {
        name: "AnveVoice",
        latency: "~600ms (Low)",
        latencyClass: "low",
        usecase: "Website embed voice widget & agentic DOM actions",
        feature: "Edge-TTS + Model Context Protocol (MCP) server support",
        styleClass: "anvevoice-style",
        glowColor: "#c084fc"
    },
    powerin: {
        name: "Powerin AI",
        latency: "~900ms (Medium)",
        latencyClass: "medium",
        usecase: "LinkedIn automation, formal CRM lead qualification",
        feature: "Enterprise voice dialer with automated CRM contact logging",
        styleClass: "powerin-style",
        glowColor: "#34d399"
    },
    edesy: {
        name: "EdesyAI",
        latency: "~1000ms (Medium)",
        latencyClass: "medium",
        usecase: "Conversational educational tutor & language practice",
        feature: "Structured tutoring guides and interactive student quiz checking",
        styleClass: "edesy-style",
        glowColor: "#fbbf24"
    },
    seamless: {
        name: "Meta SeamlessM4T v2",
        latency: "~5000ms (High on CPU)",
        latencyClass: "high",
        usecase: "Local PyTorch Speech-to-Speech translation",
        feature: "Multilingual translation between 100+ languages",
        styleClass: "seamless-style",
        glowColor: "#6366f1"
    }
};

// Core Variables
let mediaRecorder;
let audioChunks = [];
let audioContext;
let analyser;
let micStream;
let isAgentActive = false;
let isSpeaking = false;
let silenceStart = 0;
let recognition = null;
let currentUtterance = null;

const SILENCE_THRESHOLD = 0.015; // Slightly higher to avoid background noise
const SILENCE_DURATION = 1500; // 1.5 seconds for VAD cutoff

// DOM Elements
const orb = document.getElementById('ai-orb');
const agentToggleBtn = document.getElementById('agent-toggle-btn');
const agentStatus = document.getElementById('agent-status');
const subStatus = document.getElementById('sub-status');
const srcLangSelect = document.getElementById('src-lang');

const modelSelect = document.getElementById('agent-model');
const executionEngineSelect = document.getElementById('execution-engine');
const systemVoiceSelect = document.getElementById('system-voice');
const rateSlider = document.getElementById('voice-rate');
const rateVal = document.getElementById('rate-val');
const pitchSlider = document.getElementById('voice-pitch');
const pitchVal = document.getElementById('pitch-val');
const transcriptContainer = document.getElementById('chat-transcript');

// Diagnostics elements
const profileName = document.getElementById('profile-name');
const profileLatency = document.getElementById('profile-latency');
const profileUsecase = document.getElementById('profile-usecase');
const profileFeature = document.getElementById('profile-feature');
const orbRingOuter = document.querySelector('.orb-ring-outer');

// Initialize Web Speech APIs & UI listeners
window.addEventListener('DOMContentLoaded', () => {
    populateVoices();
    if (window.speechSynthesis && window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = populateVoices;
    }
    
    // Slider calibration displays
    rateSlider.addEventListener('input', (e) => {
        rateVal.innerText = `${e.target.value}x`;
    });
    pitchSlider.addEventListener('input', (e) => {
        pitchVal.innerText = e.target.value;
    });

    // Model Selector Change Handler
    modelSelect.addEventListener('change', updateModelProfileCard);
    
    // Initial profile card sync
    updateModelProfileCard();
    
    // Setup recognition
    recognition = initializeSpeechRecognition();
});

// Populate system TTS voices
function populateVoices() {
    if (!window.speechSynthesis) return;
    const voices = window.speechSynthesis.getVoices();
    
    // Sort and filter voices to make it clean
    systemVoiceSelect.innerHTML = `
        <option value="default" selected>Default System Voice (Auto)</option>
        ${voices.map((v, i) => `<option value="${i}">${v.name} (${v.lang})</option>`).join('')}
    `;
}

// Update UI Diagnostics Card and AI Orb styling dynamically
function updateModelProfileCard() {
    const selectedModel = modelSelect.value;
    const profile = MODEL_PROFILES[selectedModel];
    
    if (!profile) return;
    
    // Update texts
    profileName.innerText = profile.name;
    profileLatency.innerText = profile.latency;
    profileLatency.className = `profile-val latency-badge ${profile.latencyClass}`;
    profileUsecase.innerText = profile.usecase;
    profileFeature.innerText = profile.feature;
    
    // Update Orb Styling and animations
    orb.className = `orb ${isAgentActive ? (isSpeaking ? 'responding' : 'listening') : 'idle'} ${profile.styleClass}`;
    
    // Rotating outer ring is unique to AnveVoice
    if (selectedModel === 'anvevoice' && isAgentActive) {
        orbRingOuter.style.display = 'block';
    } else {
        orbRingOuter.style.display = 'none';
    }
}

// Initialize client-side Speech Recognition
function initializeSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        console.warn('SpeechRecognition not supported in this browser.');
        return null;
    }
    
    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = false;
    
    rec.onstart = () => {
        console.log('Web Speech Recognition Listening...');
        if (isAgentActive && !isSpeaking) {
            updateAgentState('listening');
        }
    };
    
    rec.onresult = async (event) => {
        const resultText = event.results[0][0].transcript;
        console.log('Transcript heard:', resultText);
        
        appendChatMessage('User', resultText);
        updateAgentState('thinking');
        
        // Fetch customized text response from server
        try {
            const formData = new FormData();
            formData.append('text', resultText);
            formData.append('model_id', modelSelect.value);
            formData.append('src_lang', srcLangSelect.value);
            
            const response = await fetch('/api/agent-chat', {
                method: 'POST',
                body: formData
            });
            const data = await response.json();
            
            if (data.error) throw new Error(data.error);
            
            appendChatMessage('Agent', data.agent_reply);
            speakBrowserResponse(data.agent_reply);
        } catch (err) {
            console.error('Agent chat fetch error:', err);
            if (isAgentActive && !isSpeaking) {
                try { rec.start(); } catch(e) {}
            }
        }
    };
    
    rec.onerror = (event) => {
        if (event.error !== 'no-speech') {
            console.warn('SpeechRecognition error:', event.error);
        }
    };
    
    rec.onend = () => {
        // Auto-restart recognition in a loop if the agent is listening
        if (isAgentActive && !isSpeaking) {
            try {
                rec.start();
            } catch (e) {
                // Loop guard
            }
        }
    };
    
    return rec;
}

// Speak response in browser via speechSynthesis
function speakBrowserResponse(text) {
    if (!window.speechSynthesis) return;
    
    window.speechSynthesis.cancel(); // Flush active speech
    
    isSpeaking = true;
    updateAgentState('responding');
    
    const utterance = new SpeechSynthesisUtterance(text);
    currentUtterance = utterance;
    
    // Calibration parameters
    utterance.rate = parseFloat(rateSlider.value);
    utterance.pitch = parseFloat(pitchSlider.value);
    
    // Choose custom voice
    const selectedIdx = systemVoiceSelect.value;
    const voices = window.speechSynthesis.getVoices();
    if (selectedIdx !== 'default' && voices[selectedIdx]) {
        utterance.voice = voices[selectedIdx];
    } else {
        // Auto-detect optimal voice for language selected
        const langMap = { ben: 'bn', hin: 'hi', eng: 'en' };
        const targetLang = langMap[srcLangSelect.value] || 'en';
        const bestVoice = voices.find(v => v.lang.startsWith(targetLang));
        if (bestVoice) utterance.voice = bestVoice;
    }
    
    utterance.onend = () => {
        isSpeaking = false;
        currentUtterance = null;
        if (isAgentActive) {
            updateAgentState('listening');
            try { recognition.start(); } catch(e) {}
        }
    };
    
    utterance.onerror = (e) => {
        console.error('SpeechSynthesis error:', e);
        isSpeaking = false;
        currentUtterance = null;
        if (isAgentActive) {
            updateAgentState('listening');
            try { recognition.start(); } catch(e) {}
        }
    };
    
    window.speechSynthesis.speak(utterance);
}

// Append Chat Message bubble to scroll container
function appendChatMessage(sender, text) {
    const emptyMsg = transcriptContainer.querySelector('.empty-transcript-message');
    if (emptyMsg) emptyMsg.remove();
    
    const msgEl = document.createElement('div');
    msgEl.className = `chat-msg ${sender.toLowerCase()}`;
    
    const activeId = modelSelect.value;
    const senderName = sender === 'User' ? 'You' : MODEL_PROFILES[activeId].name;
    
    msgEl.innerHTML = `
        <div class="msg-header">${senderName}</div>
        <div class="msg-body">${text}</div>
    `;
    
    transcriptContainer.appendChild(msgEl);
    transcriptContainer.scrollTop = transcriptContainer.scrollHeight;
}

// Toggle Button Handler
agentToggleBtn.addEventListener('click', async () => {
    if (!isAgentActive) {
        await startAgent();
    } else {
        stopAgent();
    }
});

// Activate the Speech-to-Speech system
async function startAgent() {
    try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioContext = new AudioContext();
        analyser = audioContext.createAnalyser();
        const source = audioContext.createMediaStreamSource(micStream);
        source.connect(analyser);
        analyser.fftSize = 256;
        
        isAgentActive = true;
        agentToggleBtn.innerText = 'Deactivate Agent';
        agentToggleBtn.classList.replace('primary', 'danger');
        
        updateAgentState('listening');
        
        const engine = executionEngineSelect.value;
        if (engine === 'browser') {
            // Web Speech Loop
            if (recognition) {
                try { recognition.start(); } catch(e) {}
            } else {
                alert("Speech recognition is not fully supported in this browser. Falling back to Server Engine.");
                executionEngineSelect.value = 'server';
                monitorAudio();
            }
        } else {
            // Local Server VAD Loop
            monitorAudio();
        }
    } catch (err) {
        console.error('Microphone activation failed:', err);
        alert('Please allow microphone permissions to use the Voice Hub.');
    }
}

// Deactivate system
function stopAgent() {
    isAgentActive = false;
    
    // Stop tracks
    if (micStream) micStream.getTracks().forEach(t => t.stop());
    if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
    
    // Stop client speech
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (recognition) {
        try { recognition.stop(); } catch(e) {}
    }
    
    isSpeaking = false;
    currentUtterance = null;
    
    agentToggleBtn.innerText = 'Activate Agent';
    agentToggleBtn.classList.replace('danger', 'primary');
    
    updateAgentState('idle');
}

// Update State styling
function updateAgentState(state) {
    const profile = MODEL_PROFILES[modelSelect.value];
    const brandStyle = profile ? profile.styleClass : 'ringg-style';
    
    orb.className = `orb ${state} ${brandStyle}`;
    
    if (state === 'listening' && modelSelect.value === 'anvevoice') {
        orbRingOuter.style.display = 'block';
    } else {
        orbRingOuter.style.display = 'none';
    }
    
    switch(state) {
        case 'idle':
            agentStatus.innerText = 'Agent Offline';
            subStatus.innerText = 'Click Activate to begin conversational voice testing';
            break;
        case 'listening':
            agentStatus.innerText = 'Listening...';
            subStatus.innerText = `Speak naturally. Selected engine: ${profile.name}`;
            break;
        case 'thinking':
            agentStatus.innerText = 'Thinking...';
            subStatus.innerText = `Calibrating persona and formulating speech output...`;
            break;
        case 'responding':
            agentStatus.innerText = 'Responding...';
            subStatus.innerText = `Streaming audio back in real-time.`;
            break;
    }
}

// Client-side VAD Monitor loop (for local server execution)
function monitorAudio() {
    if (!isAgentActive || executionEngineSelect.value !== 'server') return;

    const dataArray = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(dataArray);
    
    let sumSquares = 0.0;
    for (const amplitude of dataArray) { sumSquares += amplitude * amplitude; }
    const volume = Math.sqrt(sumSquares / dataArray.length);

    if (volume > SILENCE_THRESHOLD) {
        if (!isSpeaking && !isUserSpeaking) {
            startRecording();
            isUserSpeaking = true;
        }
        silenceStart = 0;
    } else if (isUserSpeaking) {
        if (silenceStart === 0) silenceStart = Date.now();
        if (Date.now() - silenceStart > SILENCE_DURATION) {
            stopRecordingAndProcess();
            isUserSpeaking = false;
            silenceStart = 0;
        }
    }

    requestAnimationFrame(monitorAudio);
}

function startRecording() {
    audioChunks = [];
    mediaRecorder = new MediaRecorder(micStream);
    mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
    mediaRecorder.start();
    console.log('VAD: Recording user audio chunk...');
}

function stopRecordingAndProcess() {
    if (!mediaRecorder || mediaRecorder.state === 'inactive') return;
    
    mediaRecorder.onstop = async () => {
        const blob = new Blob(audioChunks, { type: 'audio/wav' });
        await processSpeechOnServer(blob);
    };
    mediaRecorder.stop();
    updateAgentState('thinking');
}

// Process mic audio on local FastAPI server
async function processSpeechOnServer(blob) {
    const selectedModel = modelSelect.value;
    const isSeamlessMode = selectedModel === 'seamless';
    
    const formData = new FormData();
    formData.append('src_lang', srcLangSelect.value);

    let targetUrl = '/api/voice-chat';
    if (isSeamlessMode) {
        formData.append('audio', blob, 'recording.wav');
        targetUrl = '/translate';
    } else {
        // If web speech recognition is available, pass browser text alongside audio for ultra-accurate CPU processing
        formData.append('audio', blob, 'recording.wav');
        formData.append('model_id', selectedModel);
        
        // Try a quick client recognition dump if we had one
        formData.append('text', '');
    }

    try {
        const response = await fetch(targetUrl, {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || 'Server processing error');
        }

        // Retrieve transcripts from headers
        const userHeard = response.headers.get('x-user-input');
        const agentReplied = response.headers.get('x-agent-reply');
        
        if (userHeard && agentReplied) {
            appendChatMessage('User', userHeard);
            appendChatMessage('Agent', agentReplied);
        }

        const resultBlob = await response.blob();
        playResponseAudioStream(resultBlob);
    } catch (err) {
        console.error('Server execution error:', err);
        updateAgentState('listening');
    }
}

// Play streamed WAV/MPEG response audio
function playResponseAudioStream(blob) {
    updateAgentState('responding');
    isSpeaking = true;
    
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.play();
    
    audio.onended = () => {
        isSpeaking = false;
        updateAgentState('listening');
    };
    audio.onerror = () => {
        isSpeaking = false;
        updateAgentState('listening');
    };
}

// Visualizer animation drawing canvas
const canvas = document.getElementById('visualizer');
const ctx = canvas.getContext('2d');

function drawVisualizer() {
    requestAnimationFrame(drawVisualizer);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    if (isAgentActive && analyser) {
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        analyser.getByteFrequencyData(dataArray);

        ctx.lineWidth = 3;
        
        // Dynamically style wave color based on current model's brand glow color!
        const profile = MODEL_PROFILES[modelSelect.value];
        ctx.strokeStyle = profile ? profile.glowColor : '#6366f1';
        
        ctx.beginPath();
        const sliceWidth = canvas.width * 1.0 / bufferLength;
        let x = 0;
        
        for (let i = 0; i < bufferLength; i++) {
            const v = dataArray[i] / 128.0;
            const y = (v * canvas.height / 2) * (isSpeaking ? 1.0 : (isUserSpeaking ? 0.8 : 0.15));
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            x += sliceWidth;
        }
        ctx.stroke();
    }
}
drawVisualizer();
