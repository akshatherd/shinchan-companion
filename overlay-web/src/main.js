import * as THREE from 'three';
import { ShinchanRigController } from './ShinchanRigController.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0.05, 4.1);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.style.margin = '0';
document.body.style.overflow = 'hidden';
document.body.style.background = 'transparent';
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 1.4));
const dirLight = new THREE.DirectionalLight(0xfff7e6, 1.7);
dirLight.position.set(2.5, 4, 5);
scene.add(dirLight);

const shinchan = new ShinchanRigController(scene, camera);
window.shinchan = shinchan;
shinchan.loadModel('./models/shinchan.glb');

const bubble = document.createElement('section');
bubble.id = 'shinchan-thought';
bubble.setAttribute('role', 'status');
bubble.setAttribute('aria-live', 'polite');
bubble.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%) translateY(-5px);width:max-content;max-width:min(86vw,420px);background:rgba(15,23,42,.94);color:#fff;padding:9px 14px;border-radius:16px;font-family:system-ui,sans-serif;border:2px solid #facc15;box-shadow:0 6px 20px rgba(0,0,0,.3);pointer-events:none;text-align:left;z-index:9999;opacity:0;transition:opacity .2s,transform .2s;';
bubble.innerHTML = '<div id="shinchan-thought-label" style="font-size:11px;letter-spacing:.04em;color:#fde68a;font-weight:700;margin-bottom:3px"></div><div id="shinchan-thought-text" style="font-size:14px;line-height:1.3;font-weight:600;overflow-wrap:anywhere"></div>';
document.body.appendChild(bubble);

let nativeBrainUrl = '';
try { nativeBrainUrl = window.AndroidBridge?.getBrainServerUrl?.() || ''; } catch { nativeBrainUrl = ''; }
let wsUrl = nativeBrainUrl || localStorage.getItem('BRAIN_WS_URL') || 'ws://127.0.0.1:8000/ws/companion';
let httpBase = wsUrl.replace(/^ws/, 'http').replace(/\/ws\/companion.*$/, '');
let currentAudio = null;
let bubbleTimeout = null;
let speechFallbackStarted = false;
let pendingVoiceTimeout = null;
let pendingVoiceText = '';

function showThought(label, text, duration = 6000) {
  bubble.querySelector('#shinchan-thought-label').textContent = String(label || 'Shinchan');
  bubble.querySelector('#shinchan-thought-text').textContent = String(text || '').slice(0, 240);
  bubble.style.opacity = '1';
  bubble.style.transform = 'translateX(-50%) translateY(0)';
  clearTimeout(bubbleTimeout);
  bubbleTimeout = setTimeout(() => {
    bubble.style.opacity = '0';
    bubble.style.transform = 'translateX(-50%) translateY(-5px)';
  }, duration);
}

function fallbackSpeech(text) {
  if (speechFallbackStarted) return;
  speechFallbackStarted = true;
  currentAudio = null;
  if (window.AndroidBridge?.speak) {
    const accepted = window.AndroidBridge.speak(text);
    if (accepted === true) return;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = 1.35;
    utterance.rate = 1.02;
    utterance.onstart = () => { shinchan.voiceLevel = 0.95; };
    utterance.onend = () => { shinchan.voiceLevel = 0; };
    utterance.onerror = () => { shinchan.voiceLevel = 0; };
    window.speechSynthesis.speak(utterance);
  }
}

function say(text, speakTts = true) {
  text = String(text || '').trim();
  if (!text) return;
  showThought('Shinchan says', text);

  shinchan.voiceLevel = speakTts ? 0.2 : 0;
  if (!speakTts) return;

  speechFallbackStarted = false;
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }

  const ttsUrl = `${httpBase}/api/tts?text=${encodeURIComponent(text)}`;
  try {
    const audio = new Audio(ttsUrl);
    currentAudio = audio;
    audio.onplay = () => { window.AndroidBridge?.beginWebSpeech?.(); shinchan.voiceLevel = 0.95; };
    audio.onended = () => {
      if (currentAudio === audio) currentAudio = null;
      shinchan.voiceLevel = 0;
      window.AndroidBridge?.finishWebSpeech?.();
    };
    audio.onerror = () => {
      if (currentAudio === audio) fallbackSpeech(text);
    };
    audio.play().catch(() => fallbackSpeech(text));
  } catch { fallbackSpeech(text); }
}
window.shinchanSay = say;

let ws = null;
function connectBrain(url) {
  if (url) {
    wsUrl = url;
    httpBase = wsUrl.replace(/^ws/, 'http').replace(/\/ws\/companion.*$/, '');
    localStorage.setItem('BRAIN_WS_URL', wsUrl);
  }
  try {
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      say('Buri Buri! Shinchan AI Ready!', false);
      if (pendingVoiceText) transmitVoiceCommand(pendingVoiceText);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        handleBrainMessage(msg);
      } catch (e) {}
    };
    ws.onclose = () => {
      if (pendingVoiceTimeout) {
        clearTimeout(pendingVoiceTimeout);
        pendingVoiceTimeout = null;
        const unheard = pendingVoiceText;
        pendingVoiceText = '';
        if (unheard) say(`I couldn't reach my brain. I heard: ${unheard.slice(0, 80)}`);
      }
      setTimeout(() => connectBrain(), 5000);
    };
  } catch (e) {}
}
connectBrain();

function handleBrainMessage(msg) {
  if (pendingVoiceTimeout) { clearTimeout(pendingVoiceTimeout); pendingVoiceTimeout = null; }
  pendingVoiceText = '';
  if (msg.type === 'EXECUTE_PLAN' || msg.type === 'PROPOSE_SKILL' || msg.ask_permission) {
    showThought('Action request', 'I heard that request. App actions are not enabled yet, so nothing was tapped or sent.');
    shinchan.setState('THINKING');
    return;
  }
  if (msg.reply) say(msg.reply, true);
  if (msg.emotion) shinchan.setState(msg.emotion);
}

window.reportAndroidTrace = (pkg, label, x, y) => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'UI_TRACE', pkg, label, action: 'TAP', x, y }));
  }
};

// Local + Online Voice Command Router
window.onVoiceTranscript = (rawText) => {
  const text = (rawText || '').trim();
  if (!text) return;
  showThought('Heard', text);
  shinchan.setState('THINKING');

  const requestsPhoneAction = /\b(open|launch|tap|click|press|send|message|post|navigate)\b/i.test(text);
  if (!requestsPhoneAction && window.AndroidBridge?.requestAIReply) {
    try {
      if (window.AndroidBridge.requestAIReply(text) === true) {
        showThought('Thinking...', 'One moment, I am thinking of a reply.');
        return;
      }
    } catch (error) {
      console.warn('On-device AI request could not start:', error);
    }
  }

  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    showThought('Thinking...', 'One moment, I am figuring out what to say.');
    pendingVoiceText = text;
    if (ws.readyState === WebSocket.OPEN) transmitVoiceCommand(text);
    else {
      if (pendingVoiceTimeout) clearTimeout(pendingVoiceTimeout);
      pendingVoiceTimeout = setTimeout(() => {
        pendingVoiceTimeout = null;
        pendingVoiceText = '';
        say(`I haven't received a reply yet. I heard: ${text.slice(0, 70)}`);
      }, 10000);
    }
    return;
  }

  // Offline On-Device LAM Parser (Works even when laptop server is off!)
  const lower = text.toLowerCase();
  if (['gpay', 'google pay', 'phonepe', 'paytm', 'bhim', 'upi', 'bank', 'wallet', 'payment', 'send money', 'transfer money'].some((term) => lower.includes(term))) {
    say('Arey nahi bro! Payment apps are locked for your safety!');
    shinchan.setState('CONFUSED');
    return;
  }

  if (lower.includes('whatsapp') || lower.includes('text ') || lower.includes('message ') || lower.startsWith('open ')) {
    say('I heard your app request. I am still in voice-only mode, so I did not open or tap anything.');
    return;
  }

  if (lower.includes('dance') || lower.includes('buri')) {
    say('Buri Buri!! Watch my wiggle dance!');
    shinchan.setState('PROUD');
    return;
  }

  say('Haan bro! Heard: "' + text + '"!');
  shinchan.setState('PROUD');
};

function transmitVoiceCommand(text) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (pendingVoiceTimeout) clearTimeout(pendingVoiceTimeout);
  pendingVoiceText = text;
  ws.send(JSON.stringify({ type: 'VOICE_COMMAND', text }));
  pendingVoiceTimeout = setTimeout(() => {
    pendingVoiceTimeout = null;
    pendingVoiceText = '';
    say(`I haven't received a reply yet. I heard: ${text.slice(0, 70)}`);
  }, 10000);
}

window.onSystemEvent = (eventType, payload = {}) => {
  if (eventType === 'WAKE_WORD') {
    shinchan.setState('LISTENING');
    showThought('Listening...', payload.heard ? `Heard: ${payload.heard}` : 'Go ahead, I am listening.', 6500);
  }
};

window.addEventListener('message', (event) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.type === 'VOICE_STATE') {
    const state = String(message.state || 'IDLE');
    if (state === 'LISTENING') { showThought('Listening...', 'Go ahead, I am listening.', 6500); shinchan.setState('LISTENING'); }
    else if (state === 'THINKING') { showThought('Thinking...', 'One moment, I am figuring out what to say.'); shinchan.setState('THINKING'); }
    else if (state === 'SPEAKING') shinchan.setState('TALKING');
  }
  if (message.type === 'VOICE_WAKE_WORD') window.onSystemEvent('WAKE_WORD', message);
  if (message.type === 'VOICE_TRANSCRIPT') window.onVoiceTranscript(message.text || '');
  if (message.type === 'VOICE_REPLY') showThought('Shinchan says', message.text || '');
  if (message.type === 'VOICE_WAKE_STATUS') {
    showThought(message.enabled ? 'Hands-free voice is on' : 'Hands-free voice is off', message.enabled ? 'Say “Shinchan” followed by your question.' : 'Tap Shinchan whenever you want to talk.', 5000);
  }
  if (message.type === 'VOICE_ERROR') { showThought('Voice', message.text || 'I could not hear that. Tap me to try again.'); shinchan.voiceLevel = 0; }
  if (message.type === 'VOICE_INTERRUPTED') {
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    shinchan.voiceLevel = 0;
  }
  if (message.type === 'VOICE_PROGRESS') {
    if (message.event === 'onTtsStart') { shinchan.setState('TALKING'); shinchan.voiceLevel = 0.9; }
    if (message.event === 'onTtsDone' || message.event === 'onTtsError') shinchan.voiceLevel = 0;
  }
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

window.addEventListener('pointerdown', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  if (shinchan.state === 'ASK_PERMISSION') {
    const hits = raycaster.intersectObjects([shinchan.approveCard, shinchan.rejectCard]);
    if (hits.length > 0) {
      if (hits[0].object.name === 'CARD_APPROVE') {
        say('👍 Approved! Tapping Send right now!');
        const pt = shinchan.PendingTap || { x: window.innerWidth * 0.9, y: window.innerHeight * 0.9 };
        shinchan.walkAndPoke(pt.x, pt.y);
      } else {
        say('👎 Cancelled! Main nahi bhej raha.');
        shinchan.setState('CONFUSED');
        if (window.AndroidBridge && window.AndroidBridge.setInteractive) {
          window.AndroidBridge.setInteractive(false);
        }
      }
      return;
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  shinchan.update(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
